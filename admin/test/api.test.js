import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  api,
  clearSession,
  getStoredUser,
  loginAdmin,
  logout,
  setSession,
} from '../src/api.js';

function installLocalStorage() {
  const store = new Map();
  const mock = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };
  vi.stubGlobal('localStorage', mock);
  return mock;
}

function response(status, body) {
  return {
    status,
    ok: status >= 200 && status < 300,
    text: async () => {
      if (body === undefined || body === null) return '';
      return typeof body === 'string' ? body : JSON.stringify(body);
    },
  };
}

describe('api client admin', () => {
  beforeEach(() => {
    installLocalStorage();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('gère la session dans le stockage local', () => {
    expect(getStoredUser()).toBeNull();
    setSession({
      accessToken: 'access',
      refreshToken: 'refresh',
      user: { id: 'u1', fullName: 'Admin', phone: '+261320000001', role: 'admin' },
    });
    expect(localStorage.getItem('sm_admin_access')).toBe('access');
    expect(localStorage.getItem('sm_admin_refresh')).toBe('refresh');
    expect(getStoredUser()).toEqual({
      id: 'u1',
      fullName: 'Admin',
      phone: '+261320000001',
      role: 'admin',
    });
    clearSession();
    expect(getStoredUser()).toBeNull();
    expect(localStorage.getItem('sm_admin_access')).toBeNull();
  });

  it('connecte un administrateur et enregistre la session', async () => {
    const fetchMock = vi.fn(async (url, options) => {
      expect(url).toBe('/api/auth/login');
      expect(options.method).toBe('POST');
      expect(JSON.parse(options.body)).toEqual({
        phone: '+261320000001',
        pin: '123456',
        deviceId: 'admin-web',
      });
      return response(200, {
        accessToken: 'a1',
        refreshToken: 'r1',
        user: { id: 'u1', phone: '+261320000001', fullName: 'Admin', role: 'admin' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const data = await loginAdmin('+261320000001', '123456');
    expect(data.accessToken).toBe('a1');
    expect(localStorage.getItem('sm_admin_access')).toBe('a1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refuse la connexion d’un compte non administrateur', async () => {
    const fetchMock = vi.fn(async (url, options) => {
      if (url === '/api/auth/login') {
        return response(200, {
          accessToken: 'a1',
          refreshToken: 'r1',
          user: { id: 'u2', phone: '+261340000001', fullName: 'Client', role: 'client' },
        });
      }
      if (url === '/api/auth/logout') {
        expect(JSON.parse(options.body)).toEqual({ refreshToken: 'r1' });
        return response(204);
      }
      throw new Error(`URL inattendue: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(loginAdmin('+261340000001', '123456')).rejects.toThrow(
      'Ce compte n’a pas le rôle administrateur',
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(getStoredUser()).toBeNull();
  });

  it('ajoute le jeton et analyse les réponses JSON', async () => {
    setSession({ accessToken: 'token-1', refreshToken: 'refresh-1', user: { role: 'admin' } });
    const fetchMock = vi.fn(async (url, options) => {
      expect(url).toBe('/api/admin/dashboard');
      expect(options.headers.Authorization).toBe('Bearer token-1');
      return response(200, { stats: { usersTotal: 3 } });
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await api('/api/admin/dashboard');
    expect(result).toEqual({ stats: { usersTotal: 3 } });
  });

  it('retourne null pour une réponse 204', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(204)));
    await expect(api('/api/admin/test', { method: 'DELETE' })).resolves.toBeNull();
  });

  it('lève une erreur structurée pour une réponse HTTP en échec', async () => {
    setSession({ accessToken: 'token-1', refreshToken: '', user: { role: 'admin' } });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        response(400, {
          error: { code: 'INVALID_INPUT', message: 'Requête invalide', details: [{ path: 'amount' }] },
        }),
      ),
    );

    await expect(api('/api/admin/limits', { method: 'PUT', body: {} })).rejects.toMatchObject({
      message: 'Requête invalide',
      status: 400,
      code: 'INVALID_INPUT',
      details: [{ path: 'amount' }],
    });
  });

  it('rafraîchit le jeton puis rejoue la requête après un 401', async () => {
    setSession({ accessToken: 'expired', refreshToken: 'refresh-1', user: { role: 'admin' } });
    const calls = [];
    const fetchMock = vi.fn(async (url, options) => {
      calls.push({ url, options });
      if (url === '/api/admin/users' && calls.length === 1) {
        return response(401, { error: { message: 'Jeton expiré' } });
      }
      if (url === '/api/auth/refresh') {
        expect(JSON.parse(options.body)).toEqual({ refreshToken: 'refresh-1' });
        return response(200, {
          accessToken: 'fresh',
          refreshToken: 'refresh-2',
          user: { role: 'admin' },
        });
      }
      if (url === '/api/admin/users' && calls.length === 3) {
        expect(options.headers.Authorization).toBe('Bearer fresh');
        return response(200, { items: [] });
      }
      throw new Error(`Appel inattendu: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(api('/api/admin/users')).resolves.toEqual({ items: [] });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(localStorage.getItem('sm_admin_access')).toBe('fresh');
  });

  it('efface la session si le rafraîchissement échoue', async () => {
    setSession({ accessToken: 'expired', refreshToken: 'refresh-1', user: { role: 'admin' } });
    const fetchMock = vi.fn(async (url) => {
      if (url === '/api/auth/refresh') return response(401, { error: { message: 'Session expirée' } });
      return response(401, { error: { message: 'Non autorisé' } });
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(api('/api/admin/users')).rejects.toMatchObject({ message: 'Non autorisé', status: 401 });
    expect(getStoredUser()).toBeNull();
  });

  it('déconnecte et nettoie la session', async () => {
    setSession({ accessToken: 'a', refreshToken: 'r', user: { role: 'admin' } });
    const fetchMock = vi.fn(async (url) => {
      expect(url).toBe('/api/auth/logout');
      return response(204);
    });
    vi.stubGlobal('fetch', fetchMock);

    await logout();
    expect(getStoredUser()).toBeNull();
    expect(localStorage.getItem('sm_admin_refresh')).toBeNull();
  });
});
