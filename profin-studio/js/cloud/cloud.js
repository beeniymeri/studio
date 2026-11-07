// PROFIN cloud client: the API of the cloud service (../../cloud/server.mjs) for the studio.
// The server address comes from localStorage 'profin-cloud-url' (Cloud ▸ Sign in lets you set it), else
// BRAND.cloudUrl (js/config.js), else http://localhost:5190 when the studio itself runs on localhost.
// The session token is kept in localStorage 'profin-cloud-session'.

import { BRAND } from '../config.js';

const KEY = { url: 'profin-cloud-url', session: 'profin-cloud-session', user: 'profin-cloud-user' };
const ls = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
};

export class CloudError extends Error {
  constructor(status, body) { super(body?.error || `Cloud error ${status}`); this.status = status; this.body = body; }
}

export class Cloud {
  get base() {
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) ? 'http://localhost:5190' : '';
    return (ls.get(KEY.url) || BRAND.cloudUrl || local).replace(/\/+$/, '');
  }
  set base(v) { ls.set(KEY.url, v ? String(v).trim() : null); }
  get token() { return ls.get(KEY.session); }
  set token(v) { ls.set(KEY.session, v); }
  get user() { try { return JSON.parse(ls.get(KEY.user) || 'null'); } catch { return null; } }
  set user(v) { ls.set(KEY.user, v ? JSON.stringify(v) : null); }
  get signedIn() { return !!(this.token && this.user); }

  /** JSON call; throws CloudError (status, body) on an HTTP error and a TypeError when the server is unreachable. */
  async api(method, path, body, { raw, type } = {}) {
    if (!this.base) throw new CloudError(0, { error: 'No cloud server is set' });
    const headers = {};
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (raw) headers['Content-Type'] = type || 'application/octet-stream';
    else if (body !== undefined) headers['Content-Type'] = 'application/json';
    const r = await fetch(this.base + path, { method, headers, body: raw || (body !== undefined ? JSON.stringify(body) : undefined) });
    if (method === 'HEAD') { if (!r.ok) throw new CloudError(r.status, {}); return true; }
    const isJSON = (r.headers.get('content-type') || '').includes('json');
    const data = isJSON ? await r.json().catch(() => null) : await r.arrayBuffer();
    if (!r.ok) throw new CloudError(r.status, data);
    return data;
  }

  // ---------------------------------------------------------------- sign-in
  requestLink(email) { return this.api('POST', '/api/auth/request', { email }); }
  async verify(token) {
    const r = await this.api('POST', '/api/auth/verify', { token });
    this.token = r.session;
    this.user = { ...r.user, companies: r.companies };
    return this.user;
  }
  async refresh() {
    const r = await this.api('GET', '/api/me');
    this.user = { ...r.user, companies: r.companies };
    return this.user;
  }
  async signOut() { try { await this.api('POST', '/api/auth/logout'); } catch { /* offline: forget locally anyway */ } this.token = null; this.user = null; }

  // ---------------------------------------------------------------- projects
  list(company) { return this.api('GET', `/api/projects?company=${encodeURIComponent(company)}`); }
  create(company, name, data) { return this.api('POST', '/api/projects', { company, name, data }); }
  open(id) { return this.api('GET', `/api/projects/${encodeURIComponent(id)}`); }
  save(id, baseVersion, data, name) { return this.api('PUT', `/api/projects/${encodeURIComponent(id)}`, { baseVersion, data, name }); }
  remove(id) { return this.api('DELETE', `/api/projects/${encodeURIComponent(id)}`); }
  versions(id) { return this.api('GET', `/api/projects/${encodeURIComponent(id)}/versions`); }
  version(id, v) { return this.api('GET', `/api/projects/${encodeURIComponent(id)}/versions/${v}`); }

  // ---------------------------------------------------------------- assets (large data, stored once per company)
  async hasAsset(company, id) { try { await this.api('HEAD', `/api/assets/${encodeURIComponent(id)}?company=${encodeURIComponent(company)}`); return true; } catch (e) { if (e instanceof CloudError && e.status === 404) return false; throw e; } }
  putAsset(company, id, obj) { return this.api('PUT', `/api/assets/${encodeURIComponent(id)}?company=${encodeURIComponent(company)}`, undefined, { raw: JSON.stringify(obj), type: 'application/json' }); }
  getAsset(company, id) { return this.api('GET', `/api/assets/${encodeURIComponent(id)}?company=${encodeURIComponent(company)}`); }
}
