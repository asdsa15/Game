import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api, setToken, tryRefresh, ApiError, type User } from '../api';

export const useSession = defineStore('session', () => {
  const user = ref<User | null>(null);
  const ready = ref(false);
  const busy = ref(false);
  const error = ref('');
  let pendingOperations = 0;
  let latestOperation = 0;
  let bootstrapping: Promise<void> | null = null;

  /** 打开页面先静默续期：刷新令牌还在，就不必让玩家重登 */
  function bootstrap(): Promise<void> {
    if (bootstrapping) return bootstrapping;
    bootstrapping = (async () => {
      try {
        if (await tryRefresh()) {
          user.value = (await api.me()).user;
        }
      } catch {
        user.value = null;
      } finally {
        ready.value = true;
      }
    })().finally(() => {
      bootstrapping = null;
    });
    return bootstrapping;
  }

  async function run<T>(fn: () => Promise<T>): Promise<T | null> {
    const operation = ++latestOperation;
    pendingOperations += 1;
    busy.value = true;
    error.value = '';
    try {
      return await fn();
    } catch (e) {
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
    if (!out) return false;
    setToken(out.accessToken);
    user.value = out.user;
    return true;
  }

  async function register(email: string, password: string, nickname: string): Promise<boolean> {
    const out = await run(() => api.register({ email, password, nickname }));
    if (!out) return false;
    setToken(out.accessToken);
    user.value = out.user;
    return true;
  }

  async function logout(): Promise<void> {
    await run(() => api.logout());
    setToken('');
    user.value = null;
  }

  return { user, ready, busy, error, bootstrap, login, register, logout };
});
