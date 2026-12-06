import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api, setToken, tryRefresh, ApiError, type User } from '../api';

/* ---------------------------------------------------------------- 离线道籍
 * 本地单文件 / 桌面端没有 API（api.ts 在 file: 协议直接抛 OFFLINE），
 * 此前注册必然失败。这里给一层「本机道籍」兜底：账号只存 localStorage，
 * 口令加盐 SHA-256（仅本机凭证，不上云、不等同服务端 scrypt 强度）。
 * 云存档 / 榜在离线道籍下不可用，UI 由 localOnly 标记提示。 */
const LOCAL_ACCOUNTS_KEY = 'wendao-local-accounts';
const LOCAL_SESSION_KEY = 'wendao-local-session';

interface LocalAccount {
  email: string;
  nickname: string;
  salt: string;
  hash: string;
  createdAt: string;
}

function readAccounts(): Record<string, LocalAccount> {
  try {
    const raw = globalThis.localStorage?.getItem(LOCAL_ACCOUNTS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, LocalAccount>) : {};
  } catch {
    return {};
  }
}

function writeAccounts(accounts: Record<string, LocalAccount>): void {
  globalThis.localStorage?.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
}

async function digest(salt: string, password: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const buf = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function localUser(acc: LocalAccount): User {
  return {
    id: `local:${acc.email}`,
    email: acc.email,
    nickname: acc.nickname,
    role: 'player',
    createdAt: acc.createdAt,
  };
}

/** 离线判定：file: 协议的 OFFLINE，或 fetch 网络错误（API 未启动）。 */
function isOffline(e: unknown): boolean {
  return (e instanceof ApiError && e.status === 0) || e instanceof TypeError;
}

export const useSession = defineStore('session', () => {
  const user = ref<User | null>(null);
  const ready = ref(false);
  const busy = ref(false);
  const error = ref('');
  /** 当前登录态来自本机道籍（无服务端会话），云功能不可用。 */
  const localOnly = ref(false);
  let pendingOperations = 0;
  let latestOperation = 0;
  let lastFailure: unknown = null;
  let bootstrapping: Promise<void> | null = null;

  /** 打开页面先静默续期：刷新令牌还在，就不必让玩家重登 */
  function bootstrap(): Promise<void> {
    if (bootstrapping) return bootstrapping;
    bootstrapping = (async () => {
      try {
        if (await tryRefresh()) {
          user.value = (await api.me()).user;
          localOnly.value = false;
        } else {
          restoreLocalSession();
        }
      } catch {
        user.value = null;
        restoreLocalSession();
      } finally {
        ready.value = true;
      }
    })().finally(() => {
      bootstrapping = null;
    });
    return bootstrapping;
  }

  function restoreLocalSession(): void {
    const email = globalThis.localStorage?.getItem(LOCAL_SESSION_KEY) ?? '';
    const acc = email ? readAccounts()[email] : undefined;
    if (acc) {
      user.value = localUser(acc);
      localOnly.value = true;
    }
  }

  async function run<T>(fn: () => Promise<T>): Promise<T | null> {
    const operation = ++latestOperation;
    pendingOperations += 1;
    busy.value = true;
    error.value = '';
    lastFailure = null;
    try {
      return await fn();
    } catch (e) {
      lastFailure = e;
      if (operation === latestOperation) {
        error.value =
          e instanceof ApiError ? e.message : e instanceof Error ? e.message : '请求失败';
      }
      return null;
    } finally {
      pendingOperations -= 1;
      busy.value = pendingOperations > 0;
    }
  }

  async function login(email: string, password: string): Promise<boolean> {
    const out = await run(() => api.login({ email, password }));
    if (out) {
      setToken(out.accessToken);
      user.value = out.user;
      localOnly.value = false;
      return true;
    }
    if (isOffline(lastFailure)) return localLogin(email, password);
    return false;
  }

  async function register(email: string, password: string, nickname: string): Promise<boolean> {
    const out = await run(() => api.register({ email, password, nickname }));
    if (out) {
      setToken(out.accessToken);
      user.value = out.user;
      localOnly.value = false;
      return true;
    }
    if (isOffline(lastFailure)) return localRegister(email, password, nickname);
    return false;
  }

  async function localRegister(
    email: string,
    password: string,
    nickname: string,
  ): Promise<boolean> {
    const mail = email.trim().toLowerCase();
    const name = nickname.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) {
      error.value = '邮箱格式不对，写下即可但需像个邮箱。';
      return false;
    }
    if (name.length < 1 || name.length > 24) {
      error.value = '道号需一到二十四字。';
      return false;
    }
    if (password.length < 8) {
      error.value = '口令至少八位。';
      return false;
    }
    const accounts = readAccounts();
    if (accounts[mail]) {
      error.value = '这个邮箱已经在本机立册过了，直接归来即可。';
      return false;
    }
    const salt = globalThis.crypto.randomUUID();
    const acc: LocalAccount = {
      email: mail,
      nickname: name,
      salt,
      hash: await digest(salt, password),
      createdAt: new Date().toISOString(),
    };
    accounts[mail] = acc;
    writeAccounts(accounts);
    globalThis.localStorage?.setItem(LOCAL_SESSION_KEY, mail);
    user.value = localUser(acc);
    localOnly.value = true;
    error.value = '';
    return true;
  }

  async function localLogin(email: string, password: string): Promise<boolean> {
    const mail = email.trim().toLowerCase();
    const acc = readAccounts()[mail];
    if (!acc) {
      error.value = '本机无此道籍。离线时请先立册，或启动本地服务后归来。';
      return false;
    }
    if ((await digest(acc.salt, password)) !== acc.hash) {
      error.value = '口令不对。';
      return false;
    }
    globalThis.localStorage?.setItem(LOCAL_SESSION_KEY, mail);
    user.value = localUser(acc);
    localOnly.value = true;
    error.value = '';
    return true;
  }

  async function logout(): Promise<void> {
    if (localOnly.value) {
      globalThis.localStorage?.removeItem(LOCAL_SESSION_KEY);
      user.value = null;
      localOnly.value = false;
      return;
    }
    await run(() => api.logout());
    setToken('');
    user.value = null;
  }

  return { user, ready, busy, error, localOnly, bootstrap, login, register, logout };
});
