const API_BASE = import.meta.env.VITE_API_URL ?? '';

const ACCESS_KEY = 'sm_admin_access';
const REFRESH_KEY = 'sm_admin_refresh';
const USER_KEY = 'sm_admin_user';

export function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || 'null');
  } catch {
    return null;
  }
}

export function setSession({ accessToken, refreshToken, user }) {
  if (accessToken) localStorage.setItem(ACCESS_KEY, accessToken);
  if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken);
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
}

function accessToken() {
  return localStorage.getItem(ACCESS_KEY) || '';
}

function refreshTokenValue() {
  return localStorage.getItem(REFRESH_KEY) || '';
}

async function rawRequest(path, { method = 'GET', body, headers = {}, auth = true } = {}) {
  const finalHeaders = { ...headers };
  if (body !== undefined) finalHeaders['Content-Type'] = 'application/json';
  if (auth && accessToken()) finalHeaders.Authorization = `Bearer ${accessToken()}`;
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: finalHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Erreur HTTP ${res.status}`);
    err.status = res.status;
    err.code = data?.error?.code;
    err.details = data?.error?.details;
    throw err;
  }
  return data;
}

export async function api(path, options = {}) {
  try {
    return await rawRequest(path, options);
  } catch (err) {
    const canRefresh = err.status === 401 && options.auth !== false && !options._retried && refreshTokenValue();
    if (!canRefresh) throw err;
    try {
      const refreshed = await rawRequest('/api/auth/refresh', {
        method: 'POST',
        auth: false,
        body: { refreshToken: refreshTokenValue() },
      });
      setSession(refreshed);
      return await rawRequest(path, { ...options, _retried: true });
    } catch {
      clearSession();
      throw err;
    }
  }
}

export async function loginAdmin(phone, pin) {
  const data = await rawRequest('/api/auth/login', {
    method: 'POST',
    auth: false,
    body: { phone, pin, deviceId: 'admin-web' },
  });
  if (data.user?.role !== 'admin') {
    await rawRequest('/api/auth/logout', { method: 'POST', auth: false, body: { refreshToken: data.refreshToken } }).catch(() => {});
    throw new Error('Ce compte n’a pas le rôle administrateur');
  }
  setSession(data);
  return data;
}

export async function logout() {
  const rt = refreshTokenValue();
  if (rt) {
    await rawRequest('/api/auth/logout', { method: 'POST', auth: false, body: { refreshToken: rt } }).catch(() => {});
  }
  clearSession();
}
