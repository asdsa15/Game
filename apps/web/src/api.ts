import type { SaveEnvelopeV2 } from '@wendao/contracts';

/**
 * 接口客户端。
 * - access token 只放内存（不写 localStorage：XSS 也拿不走长期凭证）
 * - 刷新令牌在 httpOnly cookie 里，靠同源代理自动带上
 * - 401 时静默续期一次再重试，前端各页面不必各写一套
 */
export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, body: ApiErrorBody['error']) {
    super(body.message);
    this.name = 'ApiError';
    this.status = status;
    this.code = body.code;
    this.details = body.details;
  }
}

let accessToken = '';
let refreshInFlight: Promise<boolean> | null = null;
/** 兜底请求上限：任何未显式传 signal 的请求都不会无限挂起。 */
const DEFAULT_REQUEST_TIMEOUT_MS = 60_000;
export const setToken = (t: string): void => {
  accessToken = t;
};
export const hasToken = (): boolean => !!accessToken;

function clientId(): string {
  try {
    const key = 'wendao-content-client';
    const old = globalThis.localStorage?.getItem(key);
    if (old) return old;
    const value = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
    globalThis.localStorage?.setItem(key, value);
    return value;
  } catch {
    return 'guest';
  }
}

async function send(path: string, init: RequestInit = {}): Promise<Response> {
  if (globalThis.location?.protocol === 'file:') {
    throw new ApiError(0, { code: 'OFFLINE', message: '离线亦可修行。联网后自动合卷。' });
  }
  const headers = new Headers(init.headers);
  headers.set('x-wendao-client', clientId());
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  if (accessToken) headers.set('authorization', `Bearer ${accessToken}`);
  const signal =
    init.signal ??
    (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(DEFAULT_REQUEST_TIMEOUT_MS)
      : undefined);
  return fetch(path, { ...init, headers, signal, credentials: 'same-origin' });
}

async function toError(res: Response): Promise<ApiError> {
  let body: ApiErrorBody['error'] = {
    code: 'HTTP_' + res.status,
    message: res.statusText || '请求失败',
  };
  try {
    const parsed = (await res.json()) as ApiErrorBody;
    if (parsed?.error?.code) body = parsed.error;
  } catch {
    /* 非 JSON 响应，用状态码兜底 */
  }
  return new ApiError(res.status, body);
}

const AUTH_PATHS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout'];

async function request<T>(path: string, init: RequestInit = {}, retried = false): Promise<T> {
  const res = await send(path, init);
  if (res.status === 401 && !retried && !AUTH_PATHS.includes(path)) {
    if (await tryRefresh()) return request<T>(path, init, true);
  }
  if (!res.ok) throw await toError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function tryRefresh(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await send('/auth/refresh', { method: 'POST' });
        if (!res.ok) {
          accessToken = '';
          return false;
        }
        const body = (await res.json()) as { accessToken?: unknown };
        if (typeof body.accessToken !== 'string' || !body.accessToken) {
          accessToken = '';
          return false;
        }
        accessToken = body.accessToken;
        return true;
      } catch {
        // 并发 401 共用同一次续期；只有续期失败时才统一清理令牌。
        accessToken = '';
        return false;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

/* ---------------------------------------------------------------- 类型 */
export interface User {
  id: string;
  email: string;
  nickname: string;
  role: 'player' | 'editor' | 'admin';
  createdAt: string;
}

export interface SaveSummary {
  slot: number;
  version: number;
  contentVersion: string;
  seed: string;
  meta: Record<string, unknown>;
  updatedAt: string;
}

export interface SaveDetail extends SaveSummary {
  state: Record<string, unknown>;
}

export type { SaveEnvelopeV2 } from '@wendao/contracts';

export interface SaveWriteResult {
  slot: number;
  version: number;
  updatedAt: string;
  created: boolean;
}

export type CreationOrigin = 'random' | 'codec' | 'admin' | 'legacy' | 'codec-unverified';

export type LeaderboardTrack = 'fair' | 'granted' | 'all';

export interface RunRecord {
  id: string;
  seed: string;
  ending: string;
  realm: number;
  age: number;
  score: number;
  verified: boolean;
  creationOrigin?: CreationOrigin;
  endedAt: string;
}

export interface BoardEntry {
  rank: number;
  nickname: string;
  ending: string;
  realm: number;
  age: number;
  score: number;
  creationOrigin?: CreationOrigin;
  endedAt: string;
}

export interface VerifiedGrantResult {
  nonce: string;
  origin: 'codec' | 'admin';
  grants: { root?: string | null; body?: string | null; gongfa?: string | null };
  exp: number;
  tokenHash: string;
  grantToken: string;
  verified: true;
}

export type Board = 'score' | 'realm' | 'age';

export interface ContentVersion {
  version: string;
  tables: number;
  digest: string;
}

export interface ContentReleaseSummary {
  id: string;
  version: string;
  note: string | null;
  publishedAt: string;
  authorId: string;
  authorNickname: string;
  rolloutPercent: number;
  digest: string;
}

export interface ContentReleaseDetail extends ContentReleaseSummary {
  payload: Record<string, unknown>;
}

export interface ContentSnapshot {
  version: string;
  digest: string;
  tables: Record<string, unknown>;
}

export interface CreateContentReleaseBody {
  version: string;
  note?: string;
  payload: Record<string, unknown>;
  rolloutPercent?: number;
}

export interface AdminStats {
  users: number;
  active30d: number;
  runs: number;
  verifiedRuns: number;
  starts: number;
  funnel: { step: string; count: number }[];
  endings: { ending: string; count: number }[];
  note: string;
}

export interface AuditRecord {
  id: string;
  action: string;
  target: string;
  detail: Record<string, unknown>;
  createdAt: string;
  actorId: string;
  actorNickname: string;
}

/* ---------------------------------------------------------------- 接口 */
export const api = {
  health: () => request<{ ok: boolean; version: string; env: string }>('/healthz'),

  register: (body: { email: string; password: string; nickname: string }) =>
    request<{ user: User; accessToken: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  login: (body: { email: string; password: string }) =>
    request<{ user: User; accessToken: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  logout: () => request<null>('/auth/logout', { method: 'POST' }),

  me: () => request<{ user: User }>('/me'),

  listSaves: () => request<{ saves: SaveSummary[] }>('/saves'),

  getSave: (slot: number, signal?: AbortSignal) =>
    request<SaveDetail>(`/saves/${slot}`, signal ? { signal } : {}),

  /** 乐观锁写入；expectedVersion 不传只允许新建，已有槽位必须带版本，否则 409。 */
  putSave: (slot: number, save: SaveEnvelopeV2, expectedVersion?: number, signal?: AbortSignal) =>
    request<SaveWriteResult>(`/saves/${slot}`, {
      method: 'PUT',
      headers: expectedVersion === undefined ? {} : { 'if-match': `"${expectedVersion}"` },
      body: JSON.stringify(save),
      ...(signal ? { signal } : {}),
    }),

  deleteSave: (slot: number) => request<null>(`/saves/${slot}`, { method: 'DELETE' }),

  importSave: (slot: number, raw: unknown) =>
    request<{ slot: number; version: number; migratedFrom: string; meta: Record<string, unknown> }>(
      `/saves/${slot}/import`,
      { method: 'POST', body: JSON.stringify(raw) },
    ),

  submitRun: (body: {
    seed: string;
    ending: string;
    realm: number;
    age: number;
    commands: { name: string; args?: unknown }[];
    contentVersion?: string;
  }) => request<RunRecord>('/runs', { method: 'POST', body: JSON.stringify(body) }),

  myRuns: () => request<{ total: number; runs: RunRecord[] }>('/runs/mine'),

  leaderboard: (board: Board, size = 20, track: LeaderboardTrack = 'fair') =>
    request<{ board: Board; track: LeaderboardTrack; entries: BoardEntry[] }>(
      `/leaderboard?board=${board}&track=${track}&size=${size}`,
    ),

  redeemVerify: (code: string) =>
    request<VerifiedGrantResult>('/redeem/verify', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),

  issueGrant: (body: {
    root?: string | null;
    body?: string | null;
    gongfa?: string | null;
    origin?: 'codec' | 'admin';
    ttlHours?: number;
  }) =>
    request<{
      code: string;
      nonce: string;
      origin: 'codec' | 'admin';
      grants: { root: string | null; body: string | null; gongfa: string | null };
      exp: number;
      tokenHash: string;
    }>('/admin/grants', { method: 'POST', body: JSON.stringify(body) }),

  listGrants: () =>
    request<{
      grants: {
        nonce: string;
        origin: 'codec' | 'admin';
        grants: { root: string | null; body: string | null; gongfa: string | null };
        exp: number;
        tokenHash: string;
        usedAt: string | null;
        createdAt: string;
      }[];
    }>('/admin/grants'),

  getContentVersion: (init?: RequestInit) => request<ContentVersion>('/content/version', init),

  getContentSnapshot: (init?: RequestInit) => request<ContentSnapshot>('/content/snapshot', init),

  listContentReleases: () =>
    request<{ releases: ContentReleaseSummary[] }>('/admin/content/releases'),

  getContentRelease: (id: string) =>
    request<ContentReleaseDetail>(`/admin/content/releases/${encodeURIComponent(id)}`),

  createContentRelease: (body: CreateContentReleaseBody) =>
    request<ContentReleaseDetail>('/admin/content/releases', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  setContentRollout: (id: string, rolloutPercent: number) =>
    request<ContentReleaseDetail>(`/admin/content/releases/${encodeURIComponent(id)}/rollout`, {
      method: 'PATCH',
      body: JSON.stringify({ rolloutPercent }),
    }),

  trackEvent: (
    event: 'start' | 'ending' | 'funnel',
    step: 'create' | 'start' | 'break' | 'combat' | 'ruin' | 'over',
  ) => request<void>('/analytics/event', { method: 'POST', body: JSON.stringify({ event, step }) }),

  adminStats: () => request<AdminStats>('/admin/stats'),

  listAudit: () => request<{ audit: AuditRecord[] }>('/admin/audit'),
};
