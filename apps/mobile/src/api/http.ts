import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { Api, ApiError, Bill, BillQuery, LocalFile, NewStaff, User } from './types';

const KEY = 'billcheck.refreshToken';

const store = {
  async get() {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(KEY) ?? null;
    return SecureStore.getItemAsync(KEY);
  },
  async set(v: string | null) {
    if (Platform.OS === 'web') {
      if (v) globalThis.localStorage?.setItem(KEY, v);
      else globalThis.localStorage?.removeItem(KEY);
      return;
    }
    if (v) await SecureStore.setItemAsync(KEY, v);
    else await SecureStore.deleteItemAsync(KEY);
  },
};

export function createHttpApi(baseUrl: string): Api {
  const root = baseUrl.replace(/\/+$/, '');
  const api = `${root}/api/v1`;
  let accessToken: string | null = null;
  let refreshing: Promise<boolean> | null = null;

  async function raw(path: string, init: RequestInit = {}, auth = true) {
    const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
    if (init.body && !(init.body instanceof FormData)) headers['Content-Type'] = 'application/json';
    if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
    try {
      return await fetch(`${api}${path}`, { ...init, headers });
    } catch {
      throw new ApiError(0, 'OFFLINE', 'No internet. Check the connection and try again.');
    }
  }

  async function refresh(): Promise<boolean> {
    refreshing ??= (async () => {
      const token = await store.get();
      if (!token) return false;
      const res = await raw('/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken: token }) }, false);
      if (!res.ok) {
        if (res.status === 401) await store.set(null);
        return false;
      }
      const body = await res.json();
      accessToken = body.accessToken;
      await store.set(body.refreshToken);
      return true;
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    let res = await raw(path, init);
    if (res.status === 401 && (await refresh())) res = await raw(path, init);
    const text = await res.text();
    const body = text ? JSON.parse(text) : {};
    if (!res.ok) {
      throw new ApiError(res.status, body?.error?.code ?? 'ERROR', body?.error?.message ?? 'Something went wrong');
    }
    return body as T;
  }

  const post = <T>(path: string, body?: unknown) =>
    call<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
  const billOf = (r: { bill: Bill }) => r.bill;

  async function filePart(f: LocalFile, name: string, type: string) {
    if (Platform.OS === 'web') return (await fetch(f.uri)).blob();
    return { uri: f.uri, name, type } as unknown as Blob;
  }

  return {
    demo: false,

    async login(empId, password) {
      const res = await raw('/auth/login', { method: 'POST', body: JSON.stringify({ empId, password }) }, false);
      const body = await res.json();
      if (!res.ok) throw new ApiError(res.status, body?.error?.code, body?.error?.message ?? 'Login failed');
      accessToken = body.accessToken;
      await store.set(body.refreshToken);
      return body.user as User;
    },
    async restore() {
      if (!(await refresh())) return null;
      return (await call<{ user: User }>('/auth/me')).user;
    },
    async logout() {
      const token = await store.get();
      if (token) await raw('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken: token }) }, false).catch(() => undefined);
      accessToken = null;
      await store.set(null);
    },
    async changePassword(currentPassword, newPassword) {
      return (await post<{ user: User }>('/auth/change-password', { currentPassword, newPassword })).user;
    },

    listBills(q: BillQuery) {
      const p = new URLSearchParams();
      if (q.status) p.set('status', q.status);
      if (q.active !== undefined) p.set('active', String(q.active));
      if (q.from) p.set('from', q.from);
      if (q.q) p.set('q', q.q);
      p.set('limit', String(q.limit ?? 100));
      return call(`/bills?${p.toString()}`);
    },
    getBill: async (id) => billOf(await call(`/bills/${id}`)),
    billEvents: async (id) => (await call<{ data: never }>(`/bills/${id}/events`)).data,
    assign: async (id, input) => billOf(await post(`/bills/${id}/assign`, input)),
    deliveryLink: (id) => post<{ url: string; expiresAt: string; bill: Bill }>(`/bills/${id}/delivery-link`),
    loaded: async (id) => billOf(await post(`/bills/${id}/loaded`)),
    left: async (id) => billOf(await post(`/bills/${id}/left`)),
    async deliver(id, photo, signature, receivedByName) {
      const form = new FormData();
      form.append('photo', await filePart(photo, 'photo.jpg', 'image/jpeg'), 'photo.jpg');
      form.append('signature', await filePart(signature, 'signature.png', 'image/png'), 'signature.png');
      if (receivedByName) form.append('receivedByName', receivedByName);
      return billOf(await call(`/bills/${id}/deliver`, { method: 'POST', body: form }));
    },
    cancel: async (id, reason) => billOf(await post(`/bills/${id}/cancel`, { reason })),
    closeWithoutProof: async (id, reason) => billOf(await post(`/bills/${id}/close-without-proof`, { reason })),
    proofSource: (url) => ({
      uri: url.startsWith('http') ? url : `${root}${url}`,
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
    }),

    importStatus: () => call('/import/status'),
    drivers: async () => (await call<{ data: never }>('/drivers')).data,
    listUsers: async () => (await call<{ data: never }>('/users')).data,
    createUser: async (u: NewStaff) => (await post<{ user: User }>('/users', u)).user,
    updateUser: async (id, patch) => (await call<{ user: User }>(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(patch) })).user,
    resetPassword: async (id, tempPassword) => (await post<{ user: User }>(`/users/${id}/reset-password`, { tempPassword })).user,
  };
}
