// PROFIN cloud service: accounts (magic-link sign-in), companies with roles, projects with every version kept,
// conflict detection by version number, and assets. No dependencies for development (Node 22 + node:sqlite).
//
//   node --no-warnings=ExperimentalWarning server.mjs           http://localhost:5190
//   PORT, DATA_DIR (default ./data), DATABASE_URL (postgres://… → PostgreSQL), APP_URL (where sign-in links point),
//   DEV_LINKS=1 (the sign-in link comes back in the response instead of an e-mail: development only),
//   MAIL_WEBHOOK (POST { to, subject, text, link } there to send the e-mail), ALLOWED_ORIGINS (comma list; default *).
//
// API (JSON; Authorization: Bearer <session>):
//   POST /api/auth/request {email}           → { sent, devLink? }
//   POST /api/auth/verify {token}            → { session, user, companies }
//   POST /api/auth/logout
//   GET  /api/me                             → { user, companies: [{ id, name, role }] }
//   POST /api/companies {name}               → { id }   (you become its owner)
//   POST /api/companies/:id/members {email, role}        (owner)
//   GET  /api/projects?company=:id           → [{ id, name, version, updated_at, updated_by }]
//   POST /api/projects {company, name, data} → { id, version }                 (designer, owner)
//   GET  /api/projects/:id                   → { id, name, company, version, data }
//   PUT  /api/projects/:id {baseVersion, data, name?} → { version } · 409 { version, updated_by, updated_at } when
//                                              someone saved after baseVersion
//   GET  /api/projects/:id/versions          → [{ version, bytes, created_at, created_by }]
//   GET  /api/projects/:id/versions/:v       → { version, data }
//   DELETE /api/projects/:id                                                     (designer, owner)
//   PUT/GET/HEAD /api/assets/:id?company=:id   raw bytes (content-type kept)
//   POST /api/scans {company}                → { id, key, expires }   a 15-minute slot for one photo from a phone
//   PUT  /api/scans/:id?key=…                (the phone, no account) image bytes
//   GET  /api/scans/:id                      → { waiting } or the image bytes
//   POST /api/shares {company, project?, name, meta} → { token }   a public read-only link (designer)
//   PUT  /api/shares/:token/files/:name      model.glb, pano.jpg, model.usdz (designer)
//   PUT  /api/shares/:token {meta?, name?}   update what the link shows (designer)
//   POST /api/portals {company, project, meta} → { token }   client portal (designer); PUT …/:token, PUT …/files/:name,
//        GET …/:token/admin (with the signature and the timeline), DELETE …/:token
//   GET  /api/portals/:token (public) · /files/:name · POST /choose {option, choice} · /approve {name, signature, accept}
//        · /deposit → Stripe Checkout url (STRIPE_SECRET_KEY) or, with PAYMENTS_DEV=1, marked paid without money
//   POST /api/stripe/webhook (STRIPE_WEBHOOK_SECRET) marks a deposit paid · GET /api/projects/:id/timeline
//   GET  /api/shares/:token · /files/:name   public; DELETE /api/shares/:token revokes it
//   POST /api/projects/:id/orders {name, data} → { id }   send the parts to production (designer)
//   GET  /api/projects/:id/orders → [{ id, name, created_at, progress }] · GET /api/orders/:id · DELETE /api/orders/:id
//   POST /api/stations {company, station, name} → { token }   a shop-floor tablet link (designer); GET ?company=, DELETE
//   GET  /api/station/:token (no account) → open orders · GET …/orders/:id · POST …/scan {barcode} · POST …/done
//        {order, barcode, undo?}   (marks the part done at the station; the project and the portal show the progress)
//   GET  /api/projects/:id/comments → [{ id, target, parent, text, by, at, resolved }] · POST {target, text, parent?}
//        (designer) · PUT /api/comments/:id {resolved} — comments pinned to instance ids, in threads
//   POST /api/renders {company, project?, name, data, settings, scenes} → { id, price, ahead }   cloud render job
//        (designer); GET /api/renders?company= · GET /api/renders/:id · GET …/:id/files/:name · DELETE (cancel)
//   Workers (Authorization: Bearer WORKER_TOKEN): POST /api/worker/claim → { job } · POST /api/worker/jobs/:id/progress
//        {progress, note} → { cancel } · PUT …/files/:name (PNG bytes) · POST …/done {error?}. Prices: renderPrice().
//   Marketplace: GET /api/market?q=&kind=&sort= (public) · GET /api/market/:id (+ reviews) · POST /api/market {company,
//        kind, title, description, tags, licence, price, data, thumb} (designer) · PUT /api/market/:id {data, notes}
//        (new version) · DELETE (withdraw) · POST /api/market/:id/install {company} → { data, version } (free or bought)
//        · POST …/checkout {company} → Stripe Checkout or, with PAYMENTS_DEV, owned at once · POST …/reviews {stars,
//        text} (companies that installed it) · GET /api/market-owned?company= (installed items, newer versions)
//   POST /api/assistant {company, prompt, context} → { summary, actions }   the AI assistant's plan (designer). Claude
//        (ASSISTANT_MODEL, default claude-opus-5-5) with structured outputs; credentials from the environment
//        (ANTHROPIC_API_KEY …, never sent to the browser). The studio shows the plan and runs it after approval.
//   POST /api/telemetry {install, events: [{kind, name, value?, at?}]} (no account; opt-in in the studio) ·
//        GET /api/telemetry/summary?days= (X-Admin-Token: TELEMETRY_ADMIN_TOKEN) → counts per kind and name
//   GET /api/quiz (signed in) → a set of questions without the answers · POST /api/quiz/grade {quiz, answers, name}
//        → score, the right answers with why, and a certificate when passed · GET /api/certificates/:code (public)
//   Security (roadmap item 30): DATA_KEY (32 bytes, hex or base64) seals project versions and every stored file with
//        AES-256-GCM, bound to their id; render files come with signed links that expire (URL_KEY); GET /api/me/export
//        and DELETE /api/me {confirm: email} (GDPR); GET /api/companies/:id/audit (owner) — the hash-chained log of
//        quotes, choices, approvals, payments, orders and purchases, with a check of the chain
//   WebSocket /api/live: live editing (roadmap item 20). The first message is { type: 'hello', session, project };
//        then 'op' { ref, name, patch } (designers) is numbered and relayed to the others in the project's room
//        ('ack' { ref, serial } back), 'presence' { at, sel } is relayed as is, and 'join' / 'leave' / 'comment' come
//        from the server; 'sync-request' / 'sync' {to, state} hand the current state to a newcomer. One process keeps the rooms (run a single instance, or put a pub/sub behind it).

import http from 'http';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { openDB } from './db.mjs';
import fs from 'fs';
import path from 'path';

const DAY = 864e5;
const now = () => Date.now();
const id = (p) => `${p}${crypto.randomBytes(9).toString('base64url')}`;
const id_ = id;
/** Render tiers (cloud render farm): what a view costs by output size and quality — shown before sending, kept with the job. */
export const RENDER_QUALITY = { draft: { label: 'Draft', k: 0.5 }, good: { label: 'Good', k: 1 }, high: { label: 'High', k: 2.5 }, ultra: { label: 'Final', k: 6 } };
export const RENDER_OUTPUT = { preview: { label: '640×360', mp: 0.23 }, hd720: { label: '1280×720', mp: 0.92 }, hd: { label: '1920×1080', mp: 2.07 }, qhd: { label: '2560×1440', mp: 3.69 }, uhd: { label: '3840×2160 (4K)', mp: 8.29 }, square: { label: '2000×2000', mp: 4 }, portrait: { label: '1440×1800', mp: 2.59 } };
/** € per job: per view 0.15 € × megapixels × quality factor (at least 0.10 €), render elements +25 %. */
export function renderPrice(S, views) {
  const one = Math.max(0.1, 0.15 * RENDER_OUTPUT[S.output].mp * RENDER_QUALITY[S.quality].k) * (S.elements ? 1.25 : 1);
  return Math.round(one * views * 100) / 100;
}
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const ROLE_RANK = { viewer: 1, designer: 2, owner: 3 };

export async function createServer(opts = {}) {
  const { q, files: rawFiles } = opts.db || (await openDB(opts));
  // ---------------------------------------------------------------- encryption at rest (roadmap item 30)
  const keyOf = (v) => { if (!v) return null; const b = /^[0-9a-f]{64}$/i.test(v) ? Buffer.from(v, 'hex') : Buffer.from(v, 'base64'); if (b.length !== 32) throw new Error('DATA_KEY must be 32 bytes (64 hex characters or base64)'); return b; };
  const DATA_KEY = keyOf(opts.dataKey ?? process.env.DATA_KEY);
  const MAGIC = Buffer.from('PFE1');
  /** Seal bytes with AES-256-GCM; `aad` binds them to where they belong (a blob can't be swapped for another). */
  const seal = (buf, aad) => { if (!DATA_KEY) return buf; const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', DATA_KEY, iv); c.setAAD(Buffer.from(String(aad))); const ct = Buffer.concat([c.update(buf), c.final()]); return Buffer.concat([MAGIC, iv, c.getAuthTag(), ct]); };
  const unseal = (buf, aad) => {
    if (!buf || buf.length < 32 || !buf.subarray(0, 4).equals(MAGIC)) return buf; // stored before encryption was switched on
    if (!DATA_KEY) throw fail(500, 'Data is encrypted but DATA_KEY is not set');
    const d = crypto.createDecipheriv('aes-256-gcm', DATA_KEY, buf.subarray(4, 16)); d.setAAD(Buffer.from(String(aad))); d.setAuthTag(buf.subarray(16, 32));
    try { return Buffer.concat([d.update(buf.subarray(32)), d.final()]); } catch { throw fail(500, 'Stored data could not be decrypted: check DATA_KEY'); }
  };
  const sealText = (text, aad) => (DATA_KEY ? `enc1:${seal(Buffer.from(text, 'utf8'), aad).toString('base64')}` : text);
  const openText = (text, aad) => (typeof text === 'string' && text.startsWith('enc1:') ? unseal(Buffer.from(text.slice(5), 'base64'), aad).toString('utf8') : text);
  const files = {
    put: (company, id, buf) => rawFiles.put(company, id, seal(Buffer.isBuffer(buf) ? buf : Buffer.from(buf), `${company}/${id}`)),
    get: async (company, id) => { const b = await rawFiles.get(company, id); return b && unseal(b, `${company}/${id}`); },
    del: (company, id) => rawFiles.del?.(company, id),
    delAll: (company) => rawFiles.delAll?.(company),
  };
  // signed links for render files (no session needed; they expire)
  const URL_KEY = opts.urlKey || process.env.URL_KEY || crypto.randomBytes(32).toString('hex');
  const signPath = (p, ttl = 3600e3) => { const exp = Date.now() + ttl, sig = crypto.createHmac('sha256', URL_KEY).update(`${p}|${exp}`).digest('base64url'); return `${p}?exp=${exp}&sig=${sig}`; };
  const signedOk = (p, url) => { const exp = Number(url.searchParams.get('exp')), sig = String(url.searchParams.get('sig') || ''); if (!exp || exp < Date.now() || !sig) return false; const want = crypto.createHmac('sha256', URL_KEY).update(`${p}|${exp}`).digest('base64url'); return sig.length === want.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want)); };
  // the audit log: append-only, hash-chained per company
  async function audit(company, projectId, action, detail, by) {
    const last = await q.get('SELECT n, hash FROM audit WHERE company_id = ? ORDER BY n DESC LIMIT 1', company);
    const n = (last ? Number(last.n) : 0) + 1, prev = last?.hash || '0'.repeat(64), at = Date.now(), d = JSON.stringify(detail ?? {});
    const hash = crypto.createHash('sha256').update(`${prev}|${n}|${at}|${projectId || ''}|${action}|${d}|${by}`).digest('hex');
    await q.run('INSERT INTO audit (company_id, n, at, project_id, action, detail, by_whom, prev, hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', company, n, at, projectId, action, d, String(by).slice(0, 200), prev, hash);
  }
  const devLinks = opts.devLinks ?? process.env.DEV_LINKS === '1';
  const appUrl = opts.appUrl || process.env.APP_URL || 'http://localhost:5178/';
  const origins = (opts.origins || process.env.ALLOWED_ORIGINS || '*').split(',').map((s) => s.trim());
  const lastLink = new Map(); // email → time of the last link (1 per 30 s)

  const send = (res, status, body, headers = {}) => {
    const data = body === undefined ? '' : Buffer.isBuffer(body) ? body : JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': Buffer.isBuffer(body) ? headers['Content-Type'] || 'application/octet-stream' : 'application/json', ...headers });
    res.end(data);
  };
  const fail = (status, error) => Object.assign(new Error(error), { status });
  const readBody = (req, limit = 64 * 1024 * 1024) => new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(fail(413, 'Too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
  const json = async (req) => { const b = await readBody(req); if (!b.length) return {}; try { return JSON.parse(b.toString('utf8')); } catch { throw fail(400, 'Bad JSON'); } };

  // ---------------------------------------------------------------- auth
  async function userOf(req) {
    const m = /^Bearer\s+(\S+)$/.exec(req.headers.authorization || '');
    if (!m) throw fail(401, 'Sign in first');
    return userByToken(m[1]);
  }
  async function userByToken(token) {
    const m = [null, token];
    const s = await q.get('SELECT s.user_id, s.expires_at, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?', sha(m[1]));
    if (!s || s.expires_at < now()) throw fail(401, 'Session expired: sign in again');
    return { id: s.user_id, email: s.email, name: s.name };
  }
  async function roleIn(user, company) {
    const r = await q.get('SELECT role FROM members WHERE company_id = ? AND user_id = ?', company, user.id);
    return r?.role || null;
  }
  async function need(user, company, min) {
    const role = await roleIn(user, company);
    if (!role) throw fail(404, 'Not found');
    if (ROLE_RANK[role] < ROLE_RANK[min]) throw fail(403, `Needs the ${min} role`);
    return role;
  }
  async function companies(user) {
    return q.all('SELECT c.id, c.name, m.role FROM members m JOIN companies c ON c.id = m.company_id WHERE m.user_id = ? ORDER BY c.created_at', user.id);
  }
  async function portal(token) {
    const p = await q.get('SELECT * FROM portals WHERE token = ? AND revoked = 0', token);
    if (!p) throw fail(404, 'This page was closed or never existed');
    return p;
  }
  async function logEvent(company, projectId, portalToken, kind, text, by) {
    await q.run('INSERT INTO events (id, company_id, project_id, portal, at, kind, text, by_whom) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', id('E'), company, projectId, portalToken, now(), kind, String(text).slice(0, 400), by);
  }
  /** Offer total with the client's choices (price differences on top of the quote total): computed here, never taken from the page. */
  const totalOf = (meta, choices) => {
    let t = Number(meta.quote?.total) || 0;
    for (const o of meta.options || []) { const c = o.choices.find((x) => x.id === (choices[o.id] ?? o.default)); if (c) t += Number(c.delta) || 0; }
    return Math.round(t * 100) / 100;
  };
  const depositOf = (meta, choices) => Math.round(totalOf(meta, choices) * (Number(meta.depositPct ?? 30) / 100) * 100) / 100;
  const payMode = () => (process.env.STRIPE_SECRET_KEY ? 'stripe' : process.env.PAYMENTS_DEV === '1' || opts.paymentsDev ? 'dev' : 'none');
  // ---------------------------------------------------------------- production (orders, stations)
  const STATIONS = ['cut', 'edge', 'drill', 'assembly'];
  const STAGE = { cut: ['Cutting', 'cut'], edge: ['Edge banding', 'edged'], drill: ['CNC machining', 'machined'], assembly: ['Assembly', 'assembled'] };
  /** Progress of an order: per station how many of the parts routed through it are done, and the stage it is at. */
  function progressOf(data, marks) {
    const parts = data.parts || [], done = new Set(marks.map((m) => `${m.barcode}|${m.station}`));
    const per = {};
    for (const st of STATIONS) {
      const need = parts.filter((p) => (p.route || []).includes(st));
      per[st] = { done: need.filter((p) => done.has(`${p.barcode}|${st}`)).length, total: need.length };
    }
    const at = STATIONS.find((st) => per[st].total && per[st].done < per[st].total);
    const stage = at || 'ready';
    const text = at ? `${per[at].done} of ${per[at].total} parts ${STAGE[at][1]}` : `All ${parts.length} parts done: ready for delivery`;
    return { stations: per, stage, label: at ? STAGE[at][0] : 'Ready for delivery', text, parts: parts.length };
  }
  async function order(oid) {
    const o = await q.get('SELECT * FROM orders WHERE id = ?', oid);
    if (!o) throw fail(404, 'Not found');
    return o;
  }
  const marksOf = (oid) => q.all('SELECT barcode, station, at, by_whom FROM order_marks WHERE order_id = ? ORDER BY at', oid);
  async function orderView(o) {
    const data = JSON.parse(o.data), marks = await marksOf(o.id);
    return { id: o.id, name: o.name, project: o.project_id, created_at: o.created_at, closed: !!o.closed, data, marks, progress: progressOf(data, marks) };
  }
  async function station(token) {
    const st = await q.get('SELECT * FROM stations WHERE token = ? AND revoked = 0', token);
    if (!st) throw fail(404, 'This station link was closed or never existed');
    return st;
  }
  /** Find a part by its barcode (the copy barcode, or the part ID) in the company's open orders, newest first. */
  async function findPart(company, code) {
    const c = String(code || '').trim().toUpperCase();
    if (!c) throw fail(400, 'Scan or type a barcode');
    for (const o of await q.all('SELECT * FROM orders WHERE company_id = ? AND closed = 0 ORDER BY created_at DESC', company)) {
      const data = JSON.parse(o.data);
      const part = (data.parts || []).find((p) => [p.barcode, p.partId].some((x) => x && String(x).toUpperCase() === c));
      if (part) return { o, data, part };
    }
    throw fail(404, `No open order has the part ${c}`);
  }

  const commentOut = (c) => ({ id: c.id, target: c.target, parent: c.parent || null, text: c.text, by: c.by_whom, at: Number(c.at), resolved: !!c.resolved });

  // ---------------------------------------------------------------- live editing (WebSocket, RFC 6455, no dependency)
  const COLORS = ['#e8590c', '#2f9e44', '#1971c2', '#c2255c', '#6741d9', '#0c8599', '#e67700', '#5c940d'];
  const live = {
    rooms: new Map(), // project id → { serial, clients: Set }
    room(pid) { if (!this.rooms.has(pid)) this.rooms.set(pid, { serial: 0, clients: new Set() }); return this.rooms.get(pid); },
    broadcast(pid, msg, except = null) { const r = this.rooms.get(pid); if (!r) return; const data = JSON.stringify(msg); for (const c of r.clients) if (c !== except) c.send(data); },
  };
  function wsAccept(req, socket) {
    const key = req.headers['sec-websocket-key'];
    if (!key || (req.headers.upgrade || '').toLowerCase() !== 'websocket') { socket.destroy(); return null; }
    const accept = crypto.createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.setNoDelay(true);
    let buf = Buffer.alloc(0), parts = [], closed = false;
    const frame = (op, payload) => {
      const n = payload.length, head = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x80 | op, 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; })()]);
      if (!closed) socket.write(Buffer.concat([head, payload]));
    };
    const ws = {
      send: (text) => frame(1, Buffer.from(text, 'utf8')),
      close: (code = 1000) => { if (closed) return; const b = Buffer.alloc(2); b.writeUInt16BE(code); frame(8, b); closed = true; socket.end(); },
      onmessage: null, onclose: null,
    };
    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      for (;;) {
        if (buf.length < 2) return;
        const fin = buf[0] & 0x80, op = buf[0] & 15, masked = buf[1] & 0x80;
        let len = buf[1] & 127, off = 2;
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; } else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
        if (len > 16 * 1024 * 1024 || !masked) { ws.close(1009); return; } // clients must mask; 16 MB at most
        if (buf.length < off + 4 + len) return;
        const mask = buf.subarray(off, off + 4), data = Buffer.from(buf.subarray(off + 4, off + 4 + len));
        for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
        buf = buf.subarray(off + 4 + len);
        if (op === 8) { ws.close(); return; }
        if (op === 9) { frame(10, data); continue; }
        if (op === 10) continue;
        parts.push(data);
        if (fin) { const text = Buffer.concat(parts).toString('utf8'); parts = []; try { ws.onmessage?.(text); } catch (e) { console.error(e); } }
      }
    });
    const gone = () => { if (ws.gone) return; ws.gone = true; closed = true; ws.onclose?.(); };
    socket.on('close', gone); socket.on('error', gone); socket.on('end', gone);
    return ws;
  }
  async function liveSession(ws) {
    let me = null, room = null;
    ws.onclose = () => { if (room && me) { room.clients.delete(ws); live.broadcast(me.project, { type: 'leave', id: me.id }); if (!room.clients.size) live.rooms.delete(me.project); } };
    ws.onmessage = async (text) => {
      let m; try { m = JSON.parse(text); } catch { return; }
      if (!me) {
        if (m.type !== 'hello') return ws.close(4001);
        try {
          const u = await userByToken(m.session), pr = await project(m.project), role = await need(u, pr.company_id, 'viewer');
          room = live.room(pr.id);
          const n = room.clients.size;
          me = { id: crypto.randomBytes(6).toString('base64url'), user: u.email, name: u.name || u.email.split('@')[0], color: COLORS[(room.serial + n) % COLORS.length], role, project: pr.id, edit: ROLE_RANK[role] >= ROLE_RANK.designer };
          ws.me = me;
          const peers = [...room.clients].map((c) => ({ id: c.me.id, name: c.me.name, color: c.me.color, at: c.at || null, sel: c.sel || [] }));
          room.clients.add(ws);
          ws.send(JSON.stringify({ type: 'welcome', you: { id: me.id, name: me.name, color: me.color, edit: me.edit }, peers, serial: room.serial }));
          live.broadcast(pr.id, { type: 'join', peer: { id: me.id, name: me.name, color: me.color } }, ws);
        } catch (e) { ws.send(JSON.stringify({ type: 'error', error: e.message })); ws.close(4003); }
        return;
      }
      if (m.type === 'op') {
        if (!me.edit) return ws.send(JSON.stringify({ type: 'error', error: 'Viewers can watch but not edit', ref: m.ref }));
        const serial = ++room.serial;
        live.broadcast(me.project, { type: 'op', from: me.id, name: String(m.name || 'Edit').slice(0, 120), patch: m.patch, serial }, ws);
        ws.send(JSON.stringify({ type: 'ack', ref: m.ref, serial }));
      } else if (m.type === 'sync-request') { // a newcomer asks someone already editing for the current state
        const other = [...room.clients].find((c) => c !== ws && c.me);
        if (other) other.send(JSON.stringify({ type: 'sync-request', from: me.id }));
      } else if (m.type === 'sync' && m.to) {
        const to = [...room.clients].find((c) => c.me?.id === m.to);
        to?.send(JSON.stringify({ type: 'sync', from: me.id, state: m.state }));
      } else if (m.type === 'presence') {
        ws.at = Array.isArray(m.at) ? m.at.slice(0, 3).map(Number) : null; ws.sel = Array.isArray(m.sel) ? m.sel.slice(0, 50).map(String) : [];
        live.broadcast(me.project, { type: 'presence', from: me.id, at: ws.at, sel: ws.sel }, ws);
      }
    };
  }

  // ---------------------------------------------------------------- cloud render farm (roadmap item 11)
  const workerToken = opts.workerToken ?? process.env.WORKER_TOKEN ?? '';
  const STALE_MS = 10 * 60e3; // a running job without a heartbeat for this long goes back to the queue
  async function worker(req) {
    const m = /^Bearer\s+(\S+)$/.exec(req.headers.authorization || '');
    if (!workerToken) throw fail(503, 'No render workers are configured (WORKER_TOKEN)');
    const a = Buffer.from(sha(m?.[1] || '')), b = Buffer.from(sha(workerToken));
    if (!m || !crypto.timingSafeEqual(a, b)) throw fail(401, 'Not a render worker');
    return String(req.headers['x-worker'] || 'worker').slice(0, 60);
  }
  async function renderJob(id) { const j = await q.get('SELECT * FROM render_jobs WHERE id = ?', id); if (!j) throw fail(404, 'Not found'); return j; }
  const jobOut = (j) => ({ id: j.id, name: j.name, project: j.project_id, status: j.status, progress: Number(j.progress), note: j.note, files: JSON.parse(j.files || '[]'), links: Object.fromEntries(JSON.parse(j.files || '[]').map((f) => [f, signPath(`/api/renders/${j.id}/files/${encodeURIComponent(f)}`)])), price: Number(j.price), scenes: JSON.parse(j.scenes).length, settings: JSON.parse(j.settings), error: j.error, created_at: Number(j.created_at), started_at: j.started_at && Number(j.started_at), finished_at: j.finished_at && Number(j.finished_at) });

  // ---------------------------------------------------------------- marketplace (roadmap item 22)
  const MARKET_KINDS = ['unit', 'style', 'kitchen'];
  const LICENCES = { free: 'Free to use', attribution: 'Free with attribution', commercial: 'Commercial use, one company', paid: 'Paid: one company' };
  async function marketItem(mid) { const m = await q.get('SELECT * FROM market_items WHERE id = ?', mid); if (!m) throw fail(404, 'Not found'); return m; }
  const marketOut = (m, extra = {}) => ({ id: m.id, kind: m.kind, title: m.title, description: m.description, tags: m.tags ? m.tags.split(',').filter(Boolean) : [], licence: m.licence, licenceText: LICENCES[m.licence], price: Number(m.price), currency: m.currency, version: Number(m.version), notes: m.notes, publisher: m.publisher, installs: Number(m.installs), rating: m.rating_n ? Math.round((m.rating_sum / m.rating_n) * 10) / 10 : null, reviews: Number(m.rating_n), thumb: !!m.thumb, updated_at: Number(m.updated_at), withdrawn: !!m.withdrawn, ...extra });
  const owned = (mid, company) => q.get('SELECT * FROM market_owned WHERE item_id = ? AND company_id = ?', mid, company);

  // ---------------------------------------------------------------- AI assistant (roadmap item 24)
  const NUM = { anyOf: [{ type: 'number' }, { type: 'null' }] }, STR = { anyOf: [{ type: 'string' }, { type: 'null' }] };
  const PLAN_SCHEMA = {
    type: 'object', additionalProperties: false, required: ['summary', 'actions'],
    properties: {
      summary: { type: 'string' },
      actions: { type: 'array', items: { type: 'object', additionalProperties: false,
        required: ['op', 'ids', 'dx', 'dy', 'dz', 'angle', 'width', 'style', 'part', 'material', 'code', 'x', 'y', 'open', 'why'],
        properties: {
          op: { type: 'string', enum: ['move', 'rotate', 'delete', 'set_width', 'set_style', 'set_material', 'set_handle', 'add_unit', 'open'] },
          ids: { type: 'array', items: { type: 'string' } }, dx: NUM, dy: NUM, dz: NUM, angle: NUM, width: NUM, style: STR,
          part: { anyOf: [{ type: 'string', enum: ['front', 'body', 'worktop', 'floor', 'walls'] }, { type: 'null' }] },
          material: STR, code: STR, x: NUM, y: NUM, open: { anyOf: [{ type: 'boolean' }, { type: 'null' }] }, why: { type: 'string' },
        } } },
    },
  };
  const PLAN_SYSTEM = `You plan edits to a kitchen design in PROFIN Studio, a cabinet design app.
The user message has the project (units with ids, sizes in mm, positions; the styles, materials and catalogue codes you may use) and a request.
Answer with a plan: a short summary for the designer and the actions that carry the request out.
- Use only the actions in the schema, and only ids, style ids, material codes, handle codes and catalogue codes that appear in the project. Never invent one.
- Coordinates are mm: x to the right along the back wall, y negative towards the room, z up; angles in degrees. move takes dx/dy/dz (relative); rotate takes angle (relative); set_width takes width; set_material takes part and material (ids empty = every unit); set_handle takes code (ids empty = every unit); add_unit takes code, x, y, angle; open takes open.
- Fill every field; put null in the ones an action doesn't use, and [] for ids it doesn't use.
- Keep the plan as small as the request allows. If something can't be done with these actions, leave it out and say so in the summary.`;
  async function assistantPlan(prompt, context) {
    if (opts.assistant) return opts.assistant(prompt, context, { schema: PLAN_SCHEMA, system: PLAN_SYSTEM }); // tests
    let Anthropic;
    try { ({ default: Anthropic } = await import('@anthropic-ai/sdk')); } catch { throw fail(501, 'The assistant is not set up on this server: npm install @anthropic-ai/sdk and set the credentials'); }
    const client = new Anthropic();
    let res;
    try {
      res = await client.beta.messages.create({
        model: process.env.ASSISTANT_MODEL || 'claude-opus-5-5',
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: PLAN_SCHEMA } },
        system: PLAN_SYSTEM,
        messages: [{ role: 'user', content: [{ type: 'text', text: `The project:\n${JSON.stringify(context)}` }, { type: 'text', text: `Request: ${prompt}` }] }],
      });
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw fail(501, 'The assistant is not set up on this server: no valid credentials');
      if (e instanceof Anthropic.RateLimitError) throw fail(429, 'The assistant is busy: try again in a minute');
      if (e instanceof Anthropic.APIError) throw fail(502, `The assistant failed (${e.status})`);
      if (/authentication|api key|credentials/i.test(String(e?.message))) throw fail(501, 'The assistant is not set up on this server: no credentials');
      throw e;
    }
    if (res.stop_reason === 'refusal') throw fail(422, 'The assistant declined this request');
    if (res.stop_reason === 'max_tokens') throw fail(502, 'The plan was cut short: ask for less at once');
    const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    try { return JSON.parse(text); } catch { throw fail(502, 'The assistant gave no usable plan'); }
  }

  let QUIZ = null;
  const QUIZ_KEY = opts.quizKey || process.env.QUIZ_KEY || crypto.randomBytes(32).toString('hex'); // tickets for a quiz set
  const quiz = () => (QUIZ ||= JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'quiz.json'), 'utf8')));

  async function project(pid) {
    const p = await q.get('SELECT * FROM projects WHERE id = ? AND deleted = 0', pid);
    if (!p) throw fail(404, 'Not found');
    return p;
  }

  const routes = [
    ['POST', /^\/api\/auth\/request$/, async (req) => {
      const { email } = await json(req);
      const e = String(email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw fail(400, 'Type a valid e-mail address');
      if (now() - (lastLink.get(e) || 0) < 30000) throw fail(429, 'A link was just sent: check your mail');
      lastLink.set(e, now());
      const token = crypto.randomBytes(24).toString('base64url');
      await q.run('INSERT INTO login_tokens (token_hash, email, expires_at, used, created_at) VALUES (?, ?, ?, 0, ?)', sha(token), e, now() + 15 * 60000, now());
      const link = `${appUrl}${appUrl.includes('#') ? '&' : '#'}cloud-login=${token}`;
      if (process.env.MAIL_WEBHOOK) await fetch(process.env.MAIL_WEBHOOK, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: e, subject: 'Your PROFIN Studio sign-in link', text: `Open this link within 15 minutes to sign in:\n${link}`, link }) }).catch(() => {});
      return { sent: true, ...(devLinks ? { devLink: link, devToken: token } : {}) };
    }],
    ['POST', /^\/api\/auth\/verify$/, async (req) => {
      const { token } = await json(req);
      const t = await q.get('SELECT * FROM login_tokens WHERE token_hash = ?', sha(String(token || '')));
      if (!t || t.used || t.expires_at < now()) throw fail(400, 'This sign-in link has expired: ask for a new one');
      return q.tx(async (tq) => {
        await tq.run('UPDATE login_tokens SET used = 1 WHERE token_hash = ?', t.token_hash);
        let u = await tq.get('SELECT * FROM users WHERE email = ?', t.email);
        if (!u) {
          u = { id: id('U'), email: t.email, name: t.email.split('@')[0] };
          await tq.run('INSERT INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?)', u.id, u.email, u.name, now());
        }
        // everyone has at least a company of their own
        if (!(await tq.get('SELECT 1 AS x FROM members WHERE user_id = ?', u.id))) {
          const c = id('C');
          await tq.run('INSERT INTO companies (id, name, created_at) VALUES (?, ?, ?)', c, `${u.name}'s company`, now());
          await tq.run('INSERT INTO members (company_id, user_id, role) VALUES (?, ?, ?)', c, u.id, 'owner');
        }
        const session = crypto.randomBytes(32).toString('base64url');
        await tq.run('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)', sha(session), u.id, now() + 30 * DAY, now());
        const cs = await tq.all('SELECT c.id, c.name, m.role FROM members m JOIN companies c ON c.id = m.company_id WHERE m.user_id = ?', u.id);
        return { session, user: { id: u.id, email: u.email, name: u.name }, companies: cs };
      });
    }],
    ['POST', /^\/api\/auth\/logout$/, async (req) => {
      const m = /^Bearer\s+(\S+)$/.exec(req.headers.authorization || '');
      if (m) await q.run('DELETE FROM sessions WHERE token_hash = ?', sha(m[1]));
      return { ok: true };
    }],
    ['GET', /^\/api\/me$/, async (req) => { const u = await userOf(req); return { user: u, companies: await companies(u) }; }],
    ['POST', /^\/api\/companies$/, async (req) => {
      const u = await userOf(req), { name } = await json(req);
      const c = id('C');
      await q.tx(async (tq) => { await tq.run('INSERT INTO companies (id, name, created_at) VALUES (?, ?, ?)', c, String(name || 'Company').slice(0, 120), now()); await tq.run('INSERT INTO members (company_id, user_id, role) VALUES (?, ?, ?)', c, u.id, 'owner'); });
      return { id: c };
    }],
    ['POST', /^\/api\/companies\/([^/]+)\/members$/, async (req, [, c]) => {
      const u = await userOf(req);
      await need(u, c, 'owner');
      const { email, role = 'designer' } = await json(req);
      if (!ROLE_RANK[role]) throw fail(400, 'Role: owner, designer or viewer');
      const e = String(email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw fail(400, 'Type a valid e-mail address');
      let m = await q.get('SELECT id FROM users WHERE email = ?', e);
      if (!m) { m = { id: id('U') }; await q.run('INSERT INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?)', m.id, e, e.split('@')[0], now()); }
      await q.run('DELETE FROM members WHERE company_id = ? AND user_id = ?', c, m.id);
      await q.run('INSERT INTO members (company_id, user_id, role) VALUES (?, ?, ?)', c, m.id, role);
      return { ok: true };
    }],
    ['GET', /^\/api\/projects$/, async (req, m, url) => {
      const u = await userOf(req), c = url.searchParams.get('company');
      if (!c) throw fail(400, 'Which company?');
      await need(u, c, 'viewer');
      return q.all('SELECT id, name, version, updated_at, updated_by FROM projects WHERE company_id = ? AND deleted = 0 ORDER BY updated_at DESC', c);
    }],
    ['POST', /^\/api\/projects$/, async (req) => {
      const u = await userOf(req), { company, name, data } = await json(req);
      await need(u, company, 'designer');
      if (!data || typeof data !== 'object') throw fail(400, 'No project data');
      const pid = id('P'), text = JSON.stringify(data);
      await q.tx(async (tq) => {
        await tq.run('INSERT INTO projects (id, company_id, name, version, updated_at, updated_by, deleted) VALUES (?, ?, ?, 1, ?, ?, 0)', pid, company, String(name || 'Project').slice(0, 200), now(), u.email);
        await tq.run('INSERT INTO project_versions (project_id, version, data, bytes, created_at, created_by) VALUES (?, 1, ?, ?, ?, ?)', pid, sealText(text, `${pid}/1`), text.length, now(), u.email);
      });
      return { id: pid, version: 1 };
    }],
    ['GET', /^\/api\/projects\/([^/]+)$/, async (req, [, pid]) => {
      const u = await userOf(req), p = await project(pid);
      await need(u, p.company_id, 'viewer');
      const v = await q.get('SELECT data FROM project_versions WHERE project_id = ? AND version = ?', pid, p.version);
      return { id: p.id, name: p.name, company: p.company_id, version: p.version, updated_at: p.updated_at, updated_by: p.updated_by, data: JSON.parse(openText(v.data, `${pid}/${p.version}`)) };
    }],
    ['PUT', /^\/api\/projects\/([^/]+)$/, async (req, [, pid]) => {
      const u = await userOf(req), body = await json(req);
      const p = await project(pid);
      await need(u, p.company_id, 'designer');
      if (!body.data || typeof body.data !== 'object') throw fail(400, 'No project data');
      const text = JSON.stringify(body.data);
      // conflict detection: the save must build on the newest version
      return q.tx(async (tq) => {
        const cur = await tq.get('SELECT version, updated_by, updated_at FROM projects WHERE id = ?', pid);
        if (Number(body.baseVersion) !== cur.version) throw Object.assign(fail(409, 'Someone saved a newer version'), { body: { error: 'conflict', version: cur.version, updated_by: cur.updated_by, updated_at: cur.updated_at } });
        const v = cur.version + 1;
        await tq.run('INSERT INTO project_versions (project_id, version, data, bytes, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?)', pid, v, sealText(text, `${pid}/${v}`), text.length, now(), u.email);
        await tq.run('UPDATE projects SET version = ?, updated_at = ?, updated_by = ?, name = ? WHERE id = ?', v, now(), u.email, String(body.name || p.name).slice(0, 200), pid);
        return { version: v };
      });
    }],
    ['DELETE', /^\/api\/projects\/([^/]+)$/, async (req, [, pid]) => {
      const u = await userOf(req), p = await project(pid);
      await need(u, p.company_id, 'designer');
      await q.run('UPDATE projects SET deleted = 1 WHERE id = ?', pid);
      return { ok: true };
    }],
    ['GET', /^\/api\/projects\/([^/]+)\/versions$/, async (req, [, pid]) => {
      const u = await userOf(req), p = await project(pid);
      await need(u, p.company_id, 'viewer');
      return q.all('SELECT version, bytes, created_at, created_by FROM project_versions WHERE project_id = ? ORDER BY version DESC', pid);
    }],
    ['GET', /^\/api\/projects\/([^/]+)\/versions\/(\d+)$/, async (req, [, pid, v]) => {
      const u = await userOf(req), p = await project(pid);
      await need(u, p.company_id, 'viewer');
      const r = await q.get('SELECT version, data FROM project_versions WHERE project_id = ? AND version = ?', pid, Number(v));
      if (!r) throw fail(404, 'Not found');
      return { version: r.version, data: JSON.parse(openText(r.data, `${pid}/${r.version}`)) };
    }],
    // ---- GDPR: what we hold about you, and deleting it
    ['GET', /^\/api\/me\/export$/, async (req) => {
      const u = await userOf(req), cs = await companies(u);
      const user = await q.get('SELECT id, email, name, created_at FROM users WHERE id = ?', u.id);
      const projects = [];
      for (const c of cs.filter((x) => x.role === 'owner')) {
        for (const p of await q.all('SELECT * FROM projects WHERE company_id = ? AND deleted = 0', c.id)) {
          const v = await q.get('SELECT data FROM project_versions WHERE project_id = ? AND version = ?', p.id, p.version);
          projects.push({ id: p.id, company: c.name, name: p.name, version: p.version, updated_at: p.updated_at, data: v ? JSON.parse(openText(v.data, `${p.id}/${p.version}`)) : null });
        }
      }
      return {
        format: 'profin-personal-data-1', exported_at: now(), user, companies: cs,
        authored: {
          versions: await q.all('SELECT project_id, version, created_at FROM project_versions WHERE created_by = ?', u.email),
          comments: await q.all('SELECT project_id, target, text, at FROM comments WHERE by_whom = ? OR by_whom = ?', u.name || u.email, u.email),
          events: await q.all('SELECT project_id, kind, text, at FROM events WHERE by_whom = ?', u.email),
          reviews: await q.all('SELECT item_id, stars, text, at FROM market_reviews WHERE user_id = ?', u.id),
          certificates: await q.all('SELECT code, score, total, at FROM certificates WHERE user_id = ?', u.id),
        },
        projects, note: 'Projects are included for the companies you own. Usage data (if you switched it on) is anonymous and not linked to you.',
      };
    }],
    ['DELETE', /^\/api\/me$/, async (req) => {
      const u = await userOf(req), { confirm } = await json(req);
      if (String(confirm || '').toLowerCase() !== u.email.toLowerCase()) throw fail(400, 'Type your e-mail address to confirm');
      const cs = await companies(u);
      for (const c of cs.filter((x) => x.role === 'owner')) {
        const others = await q.all('SELECT user_id, role FROM members WHERE company_id = ? AND user_id <> ?', c.id, u.id);
        if (others.length && !others.some((m) => m.role === 'owner')) throw fail(409, `Make someone else owner of ${c.name} first`);
      }
      const gone = 'deleted user';
      await q.tx(async (t) => {
        for (const c of cs) {
          const others = await t.get('SELECT COUNT(*) AS n FROM members WHERE company_id = ? AND user_id <> ?', c.id, u.id);
          if (Number(others.n) === 0) { // the company was only you: its data goes too
            for (const p of await t.all('SELECT id FROM projects WHERE company_id = ?', c.id)) { await t.run('DELETE FROM project_versions WHERE project_id = ?', p.id); await t.run('DELETE FROM comments WHERE project_id = ?', p.id); await t.run('DELETE FROM order_marks WHERE order_id IN (SELECT id FROM orders WHERE project_id = ?)', p.id); }
            for (const tb of ['projects', 'portals', 'shares', 'orders', 'stations', 'scans', 'assets', 'render_jobs', 'events', 'audit']) await t.run(`DELETE FROM ${tb} WHERE company_id = ?`, c.id);
            await t.run('DELETE FROM market_owned WHERE company_id = ?', c.id);
            await t.run('UPDATE market_items SET withdrawn = 1 WHERE company_id = ?', c.id); // others who bought keep their copy
            await t.run('DELETE FROM members WHERE company_id = ?', c.id);
            await t.run('DELETE FROM companies WHERE id = ?', c.id);
            await files.delAll(c.id);
          }
        }
        await t.run('DELETE FROM members WHERE user_id = ?', u.id);
        await t.run('DELETE FROM sessions WHERE user_id = ?', u.id);
        await t.run('DELETE FROM login_tokens WHERE email = ?', u.email);
        await t.run('DELETE FROM market_reviews WHERE user_id = ?', u.id);
        await t.run('DELETE FROM certificates WHERE user_id = ?', u.id);
        for (const [tb, col] of [['comments', 'by_whom'], ['events', 'by_whom'], ['project_versions', 'created_by'], ['projects', 'updated_by'], ['portals', 'created_by'], ['shares', 'created_by'], ['orders', 'created_by'], ['render_jobs', 'created_by'], ['stations', 'created_by']]) {
          await t.run(`UPDATE ${tb} SET ${col} = ? WHERE ${col} = ? OR ${col} = ?`, gone, u.email, u.name || u.email);
        }
        await t.run('DELETE FROM users WHERE id = ?', u.id);
      });
      return { deleted: true };
    }],
    ['GET', /^\/api\/companies\/([^/]+)\/audit$/, async (req, [, c]) => {
      const u = await userOf(req);
      await need(u, c, 'owner');
      const rows = await q.all('SELECT * FROM audit WHERE company_id = ? ORDER BY n', c);
      let prev = '0'.repeat(64), intact = true, broken = null;
      for (const r of rows) {
        const h = crypto.createHash('sha256').update(`${r.prev}|${r.n}|${r.at}|${r.project_id || ''}|${r.action}|${r.detail}|${r.by_whom}`).digest('hex');
        if (r.prev !== prev || h !== r.hash) { intact = false; broken ??= Number(r.n); }
        prev = r.hash;
      }
      return { intact, broken, entries: rows.map((r) => ({ n: Number(r.n), at: Number(r.at), project: r.project_id, action: r.action, detail: JSON.parse(r.detail), by: r.by_whom, hash: r.hash })) };
    }],
    // ---- dealer certification: the answers stay on the server
    ['GET', /^\/api\/quiz$/, async (req) => {
      const u = await userOf(req);
      const Q = quiz(), pick = [...Q.questions].sort(() => Math.random() - 0.5).slice(0, Q.ask);
      const ids = pick.map((x) => x.id).join(','), at = now(), ticket = `${at}.${ids}.${crypto.createHmac('sha256', QUIZ_KEY).update(`${u.id}|${ids}|${at}`).digest('hex').slice(0, 32)}`;
      return { id: Q.id, title: Q.title, pass: Q.pass, ticket, questions: pick.map(({ id, q, choices }) => ({ id, q, choices })) };
    }],
    ['POST', /^\/api\/quiz\/grade$/, async (req) => {
      const u = await userOf(req), { answers = {}, name = '', ticket = '' } = await json(req), Q = quiz();
      // only the questions this person was given, within two hours
      const [at, ids, mac] = String(ticket).split('.'), want = crypto.createHmac('sha256', QUIZ_KEY).update(`${u.id}|${ids}|${at}`).digest('hex').slice(0, 32);
      if (!mac || mac.length !== want.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want)) || now() - Number(at) > 2 * 3600e3) throw fail(400, 'Start the quiz again: this set of questions has expired');
      const asked = ids.split(',');
      if (asked.some((k) => !(k in answers))) throw fail(400, `Answer all ${asked.length} questions`);
      const results = asked.map((k) => { const x = Q.questions.find((y) => y.id === k); return { id: k, correct: Number(answers[k]) === x.a, right: x.a, why: x.why }; });
      const score = results.filter((r) => r.correct).length, total = results.length, passed = score / total >= Q.pass;
      let certificate = null;
      if (passed) {
        const who = String(name).trim().slice(0, 80) || u.name || u.email;
        const comp = (await companies(u))[0], code = crypto.randomBytes(6).toString('hex').toUpperCase();
        await q.run('INSERT INTO certificates (code, quiz, name, user_id, company, score, total, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', code, Q.id, who, u.id, comp?.name || '', score, total, now());
        certificate = { code, name: who, company: comp?.name || '', score, total, at: now(), title: Q.title };
      }
      return { score, total, passed, pass: Q.pass, results, certificate };
    }],
    ['GET', /^\/api\/certificates\/([A-Z0-9]{6,20})$/, async (req, [, code]) => {
      const c = await q.get('SELECT * FROM certificates WHERE code = ?', code);
      if (!c) throw fail(404, 'No certificate with this code');
      return { code: c.code, title: quiz().title, name: c.name, company: c.company, score: Number(c.score), total: Number(c.total), at: Number(c.at) };
    }],
    // ---- opt-in telemetry: counts, never project content
    ['POST', /^\/api\/telemetry$/, async (req) => {
      const { install, events } = await json(req);
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(String(install || '')) || !Array.isArray(events)) throw fail(400, 'install and events');
      const who = sha(`telemetry:${install}`).slice(0, 16), t = now();
      const recent = (await q.get('SELECT COUNT(*) AS n FROM telemetry WHERE install = ? AND at > ?', who, t - 3600e3)).n;
      if (recent > 2000) throw fail(429, 'Too many events');
      let n = 0;
      for (const e of events.slice(0, 200)) {
        if (!['command', 'tool', 'milestone', 'error', 'timing'].includes(e?.kind)) continue;
        const name = String(e.name || '').replace(/[^\w .:/()-]/g, '').slice(0, 120);
        if (!name) continue;
        const at = Number.isFinite(e.at) && Math.abs(e.at - t) < 7 * 864e5 ? e.at : t;
        await q.run('INSERT INTO telemetry (day, install, kind, name, value, at) VALUES (?, ?, ?, ?, ?, ?)', new Date(at).toISOString().slice(0, 10), who, e.kind, name, Number.isFinite(e.value) ? e.value : null, at);
        n++;
      }
      return { stored: n };
    }],
    ['GET', /^\/api\/telemetry\/summary$/, async (req, m, url) => {
      const token = opts.telemetryAdminToken ?? process.env.TELEMETRY_ADMIN_TOKEN;
      const given = String(req.headers['x-admin-token'] || '');
      if (!token || given.length !== token.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(token))) throw fail(401, 'Admin token needed');
      const days = Math.min(365, Math.max(1, Number(url.searchParams.get('days')) || 30)), from = new Date(now() - days * 864e5).toISOString().slice(0, 10);
      const rows = await q.all('SELECT kind, name, COUNT(*) AS n, COUNT(DISTINCT install) AS installs, AVG(value) AS avg FROM telemetry WHERE day >= ? GROUP BY kind, name ORDER BY n DESC LIMIT 500', from);
      const installs = (await q.get('SELECT COUNT(DISTINCT install) AS n FROM telemetry WHERE day >= ?', from)).n;
      return { days, installs: Number(installs), events: rows.map((r) => ({ kind: r.kind, name: r.name, count: Number(r.n), installs: Number(r.installs), avg: r.avg == null ? null : Math.round(Number(r.avg) * 10) / 10 })) };
    }],
    // ---- AI assistant
    ['POST', /^\/api\/assistant$/, async (req) => {
      const u = await userOf(req), { company, prompt, context } = await json(req);
      await need(u, company, 'designer');
      if (!String(prompt || '').trim()) throw fail(400, 'Ask for something');
      if (JSON.stringify(context || {}).length > 400000) throw fail(413, 'The project is too large for the assistant');
      const plan = await assistantPlan(String(prompt).slice(0, 4000), context || {});
      if (!plan || !Array.isArray(plan.actions)) throw fail(502, 'The assistant gave no usable plan');
      return { summary: String(plan.summary || ''), actions: plan.actions.slice(0, 60) };
    }],
    // ---- marketplace
    ['GET', /^\/api\/market$/, async (req, m, url) => {
      const qs = String(url.searchParams.get('q') || '').toLowerCase().trim(), kind = url.searchParams.get('kind'), sort = url.searchParams.get('sort') || 'popular';
      let list = await q.all('SELECT * FROM market_items WHERE withdrawn = 0');
      if (kind && MARKET_KINDS.includes(kind)) list = list.filter((x) => x.kind === kind);
      if (qs) list = list.filter((x) => qs.split(/\s+/).every((w) => `${x.title} ${x.description} ${x.tags} ${x.publisher}`.toLowerCase().includes(w)));
      const score = { popular: (x) => -(Number(x.installs) + Number(x.rating_sum)), rating: (x) => -(x.rating_n ? x.rating_sum / x.rating_n : 0), new: (x) => -Number(x.updated_at), price: (x) => Number(x.price) }[sort] || ((x) => 0);
      return list.sort((a, b) => score(a) - score(b)).slice(0, 100).map((x) => marketOut(x));
    }],
    ['GET', /^\/api\/market\/([^/]+)$/, async (req, [, mid]) => {
      const it = await marketItem(mid);
      return marketOut(it, { reviewList: await q.all('SELECT name, stars, text, at FROM market_reviews WHERE item_id = ? ORDER BY at DESC LIMIT 50', mid) });
    }],
    ['GET', /^\/api\/market\/([^/]+)\/thumb$/, async (req, [, mid]) => {
      const it = await marketItem(mid), buf = it.thumb && (await files.get(it.company_id, `market-${mid}-thumb.jpg`));
      if (!buf) throw fail(404, 'Not found');
      return Object.assign(buf, { mime: 'image/jpeg' });
    }],
    ['POST', /^\/api\/market$/, async (req) => {
      const u = await userOf(req), b = await json(req);
      await need(u, b.company, 'designer');
      if (!MARKET_KINDS.includes(b.kind)) throw fail(400, `kind: one of ${MARKET_KINDS.join(', ')}`);
      if (!LICENCES[b.licence]) throw fail(400, `licence: one of ${Object.keys(LICENCES).join(', ')}`);
      if (String(b.title || '').trim().length < 3) throw fail(400, 'A title of at least 3 letters');
      if (!b.data) throw fail(400, 'Nothing to publish');
      const price = b.licence === 'paid' ? Math.round(Number(b.price) * 100) / 100 : 0;
      if (b.licence === 'paid' && !(price >= 0.5)) throw fail(400, 'A paid item needs a price of at least 0.50');
      const c = await q.get('SELECT name FROM companies WHERE id = ?', b.company), mid = id_('M');
      await files.put(b.company, `market-${mid}-v1.json`, Buffer.from(JSON.stringify(b.data)));
      const thumb = /^data:image\/(jpeg|png);base64,/.test(b.thumb || '') ? Buffer.from(b.thumb.split(',')[1], 'base64') : null;
      if (thumb) await files.put(b.company, `market-${mid}-thumb.jpg`, thumb);
      await q.run('INSERT INTO market_items (id, company_id, publisher, kind, title, description, tags, licence, price, currency, version, notes, thumb, installs, rating_sum, rating_n, created_at, updated_at, withdrawn) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 0, 0, 0, ?, ?, 0)',
        mid, b.company, c?.name || u.email, b.kind, String(b.title).trim().slice(0, 120), String(b.description || '').slice(0, 2000), (Array.isArray(b.tags) ? b.tags : String(b.tags || '').split(',')).map((x) => String(x).trim().toLowerCase()).filter(Boolean).slice(0, 12).join(','), b.licence, price, String(b.currency || 'eur').toLowerCase().slice(0, 3), 'First version', thumb ? 'thumb' : null, now(), now());
      return { id: mid };
    }],
    ['PUT', /^\/api\/market\/([^/]+)$/, async (req, [, mid]) => {
      const u = await userOf(req), it = await marketItem(mid), { data, notes = '' } = await json(req);
      await need(u, it.company_id, 'designer');
      if (!data) throw fail(400, 'Nothing to publish');
      const v = Number(it.version) + 1;
      await files.put(it.company_id, `market-${mid}-v${v}.json`, Buffer.from(JSON.stringify(data)));
      await q.run('UPDATE market_items SET version = ?, notes = ?, updated_at = ? WHERE id = ?', v, String(notes).slice(0, 500), now(), mid);
      return { version: v };
    }],
    ['DELETE', /^\/api\/market\/([^/]+)$/, async (req, [, mid]) => {
      const u = await userOf(req), it = await marketItem(mid);
      await need(u, it.company_id, 'designer');
      await q.run('UPDATE market_items SET withdrawn = 1 WHERE id = ?', mid); // companies that installed it keep it
      return { ok: true };
    }],
    ['POST', /^\/api\/market\/([^/]+)\/install$/, async (req, [, mid]) => {
      const u = await userOf(req), it = await marketItem(mid), { company } = await json(req);
      await need(u, company, 'designer');
      const own = await owned(mid, company), mine = it.company_id === company;
      if (it.withdrawn && !own && !mine) throw fail(404, 'This item was withdrawn');
      if (it.licence === 'paid' && !own?.paid && !mine) throw fail(402, `Buy it first (${Number(it.price).toFixed(2)} ${it.currency.toUpperCase()})`);
      const data = JSON.parse((await files.get(it.company_id, `market-${mid}-v${it.version}.json`))?.toString('utf8') || 'null');
      if (own) await q.run('UPDATE market_owned SET version = ?, at = ? WHERE item_id = ? AND company_id = ?', it.version, now(), mid, company);
      else { await q.run('INSERT INTO market_owned (item_id, company_id, version, paid, at) VALUES (?, ?, ?, NULL, ?)', mid, company, it.version, now()); await q.run('UPDATE market_items SET installs = installs + 1 WHERE id = ?', mid); }
      return { data, version: Number(it.version), kind: it.kind, title: it.title, licence: it.licence };
    }],
    ['POST', /^\/api\/market\/([^/]+)\/checkout$/, async (req, [, mid]) => {
      const u = await userOf(req), it = await marketItem(mid), { company, back = '' } = await json(req);
      await need(u, company, 'designer');
      if (it.licence !== 'paid') throw fail(400, 'This item is free');
      const own = await owned(mid, company);
      if (own?.paid) return { owned: true };
      const mode = payMode();
      if (mode === 'none') throw fail(501, 'Online payment is not set up on this server');
      if (mode === 'dev') {
        const paid = JSON.stringify({ amount: Number(it.price), currency: it.currency, dev: true, at: now(), by: u.email });
        if (own) await q.run('UPDATE market_owned SET paid = ? WHERE item_id = ? AND company_id = ?', paid, mid, company);
        else await q.run('INSERT INTO market_owned (item_id, company_id, version, paid, at) VALUES (?, ?, 0, ?, ?)', mid, company, paid, now());
        await audit(company, null, 'market.bought', { item: mid, title: it.title, amount: Number(it.price), dev: true }, u.email);
        return { owned: true, dev: true };
      }
      const form = new URLSearchParams({ mode: 'payment', client_reference_id: `market:${mid}:${company}`, 'metadata[market]': mid, 'metadata[company]': company, success_url: `${back || 'https://example.com/'}#market-paid=${mid}`, cancel_url: back || 'https://example.com/',
        'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': it.currency, 'line_items[0][price_data][unit_amount]': String(Math.round(Number(it.price) * 100)), 'line_items[0][price_data][product_data][name]': `${it.title} (${LICENCES.paid})` });
      const r = await fetch('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: form });
      const ses = await r.json();
      if (!r.ok) throw fail(502, `Payment provider: ${ses.error?.message || r.status}`);
      return { url: ses.url };
    }],
    ['POST', /^\/api\/market\/([^/]+)\/reviews$/, async (req, [, mid]) => {
      const u = await userOf(req), it = await marketItem(mid), { stars, text = '' } = await json(req);
      const cs = (await companies(u)).map((c) => c.id);
      if (!(await q.get(`SELECT item_id FROM market_owned WHERE item_id = ? AND version > 0 AND company_id IN (${cs.map(() => '?').join(',') || "''"})`, mid, ...cs))) throw fail(403, 'Install it before you review it');
      if (cs.includes(it.company_id)) throw fail(403, 'Publishers do not review their own items');
      const n = Math.round(Number(stars));
      if (!(n >= 1 && n <= 5)) throw fail(400, 'Stars: 1 to 5');
      const old = await q.get('SELECT stars FROM market_reviews WHERE item_id = ? AND user_id = ?', mid, u.id);
      if (old) { await q.run('UPDATE market_reviews SET stars = ?, text = ?, at = ? WHERE item_id = ? AND user_id = ?', n, String(text).slice(0, 1000), now(), mid, u.id); await q.run('UPDATE market_items SET rating_sum = rating_sum + ? WHERE id = ?', n - old.stars, mid); }
      else { await q.run('INSERT INTO market_reviews (item_id, user_id, name, stars, text, at) VALUES (?, ?, ?, ?, ?, ?)', mid, u.id, u.name || u.email.split('@')[0], n, String(text).slice(0, 1000), now()); await q.run('UPDATE market_items SET rating_sum = rating_sum + ?, rating_n = rating_n + 1 WHERE id = ?', n, mid); }
      return marketOut(await marketItem(mid));
    }],
    ['GET', /^\/api\/market-owned$/, async (req, m, url) => {
      const u = await userOf(req), company = url.searchParams.get('company');
      await need(u, company, 'viewer');
      const rows = await q.all('SELECT o.version AS installed, o.paid, i.* FROM market_owned o JOIN market_items i ON i.id = o.item_id WHERE o.company_id = ? ORDER BY o.at DESC', company);
      return rows.map((x) => marketOut(x, { installed: Number(x.installed), owned: true, paid: !!x.paid, update: Number(x.installed) > 0 && Number(x.version) > Number(x.installed) }));
    }],
    // ---- cloud render farm: jobs from the studio, GPU workers claim them
    ['POST', /^\/api\/renders$/, async (req) => {
      const u = await userOf(req), { company, project: pid = null, name = 'Render', data, settings = {}, scenes = [] } = await json(req);
      await need(u, company, 'designer');
      if (!data?.instances || !Array.isArray(scenes) || !scenes.length) throw fail(400, 'A render job needs the project and at least one view');
      if (scenes.length > 40) throw fail(400, 'At most 40 views per job');
      if (pid) { const pr = await project(pid); if (pr.company_id !== company) throw fail(404, 'Not found'); }
      const S = { quality: RENDER_QUALITY[settings.quality] ? settings.quality : 'good', output: RENDER_OUTPUT[settings.output] ? settings.output : 'hd', lighting: String(settings.lighting || 'day').slice(0, 20), elements: !!settings.elements, ...(Number.isFinite(settings.samples) ? { samples: Math.max(1, Math.min(4096, settings.samples)) } : {}) };
      const views = scenes.map((v, i) => ({ name: String(v.name || `View ${i + 1}`).slice(0, 60), p: (v.p || []).slice(0, 3).map(Number), t: (v.t || []).slice(0, 3).map(Number), ...(v.fov > 0 ? { fov: Number(v.fov) } : {}) }));
      if (views.some((v) => v.p.length !== 3 || v.t.length !== 3 || [...v.p, ...v.t].some((x) => !Number.isFinite(x)))) throw fail(400, 'Every view needs a camera position and target');
      const id = id_('R'), price = renderPrice(S, views.length);
      await files.put(company, `render-${id}-job.json`, Buffer.from(JSON.stringify(data)));
      await q.run('INSERT INTO render_jobs (id, company_id, project_id, name, settings, scenes, status, progress, files, price, cancel, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 0, ?, ?)', id, company, pid, String(name).slice(0, 120), JSON.stringify(S), JSON.stringify(views), 'queued', '[]', price, u.email, now());
      const ahead = (await q.get("SELECT COUNT(*) AS n FROM render_jobs WHERE status IN ('queued', 'running') AND id <> ?", id)).n;
      if (pid) await logEvent(company, pid, null, 'render', `Cloud render sent: ${views.length} view${views.length > 1 ? 's' : ''}, ${RENDER_QUALITY[S.quality].label}, ${RENDER_OUTPUT[S.output].label}`, u.email);
      return { id, price, ahead: Number(ahead) };
    }],
    ['GET', /^\/api\/renders$/, async (req, m, url) => {
      const u = await userOf(req), company = url.searchParams.get('company');
      await need(u, company, 'viewer');
      return (await q.all('SELECT * FROM render_jobs WHERE company_id = ? ORDER BY created_at DESC LIMIT 50', company)).map(jobOut);
    }],
    ['GET', /^\/api\/renders\/([^/]+)$/, async (req, [, rid]) => {
      const u = await userOf(req), j = await renderJob(rid);
      await need(u, j.company_id, 'viewer');
      return jobOut(j);
    }],
    ['GET', /^\/api\/renders\/([^/]+)\/files\/([A-Za-z0-9_.-]+)$/, async (req, [, rid, name], url) => {
      const j = await renderJob(rid);
      if (!signedOk(`/api/renders/${rid}/files/${encodeURIComponent(name)}`, url)) await need(await userOf(req), j.company_id, 'viewer'); // a signed link, or a member
      const buf = await files.get(j.company_id, `render-${rid}-${name}`);
      if (!buf) throw fail(404, 'Not found');
      return Object.assign(buf, { mime: /\.png$/.test(name) ? 'image/png' : /\.jpe?g$/.test(name) ? 'image/jpeg' : 'application/octet-stream' });
    }],
    ['DELETE', /^\/api\/renders\/([^/]+)$/, async (req, [, rid]) => {
      const u = await userOf(req), j = await renderJob(rid);
      await need(u, j.company_id, 'designer');
      if (j.status === 'queued') await q.run("UPDATE render_jobs SET status = 'cancelled', finished_at = ? WHERE id = ?", now(), rid);
      else if (j.status === 'running') await q.run('UPDATE render_jobs SET cancel = 1 WHERE id = ?', rid);
      return jobOut(await renderJob(rid));
    }],
    ['POST', /^\/api\/worker\/claim$/, async (req) => {
      const w = await worker(req);
      await q.run("UPDATE render_jobs SET status = 'queued', worker = NULL WHERE status = 'running' AND beat_at < ?", now() - STALE_MS);
      const j = await q.get("SELECT * FROM render_jobs WHERE status = 'queued' ORDER BY created_at LIMIT 1");
      if (!j) return { job: null };
      await q.run("UPDATE render_jobs SET status = 'running', worker = ?, started_at = ?, beat_at = ?, progress = 0 WHERE id = ? AND status = 'queued'", w, now(), now(), j.id);
      const data = JSON.parse((await files.get(j.company_id, `render-${j.id}-job.json`))?.toString('utf8') || 'null');
      return { job: { id: j.id, name: j.name, data, settings: JSON.parse(j.settings), scenes: JSON.parse(j.scenes) } };
    }],
    ['POST', /^\/api\/worker\/jobs\/([^/]+)\/progress$/, async (req, [, rid]) => {
      await worker(req);
      const j = await renderJob(rid), { progress = 0, note = '' } = await json(req);
      await q.run('UPDATE render_jobs SET progress = ?, note = ?, beat_at = ? WHERE id = ?', Math.max(0, Math.min(1, Number(progress) || 0)), String(note).slice(0, 200), now(), rid);
      return { cancel: !!j.cancel };
    }],
    ['PUT', /^\/api\/worker\/jobs\/([^/]+)\/files\/([A-Za-z0-9_.-]+)$/, async (req, [, rid, name]) => {
      await worker(req);
      const j = await renderJob(rid);
      if (j.status !== 'running') throw fail(409, 'The job is not running');
      await files.put(j.company_id, `render-${rid}-${name}`, await readBody(req, 80 * 1024 * 1024));
      const list = JSON.parse(j.files || '[]');
      if (!list.includes(name)) list.push(name);
      await q.run('UPDATE render_jobs SET files = ?, beat_at = ? WHERE id = ?', JSON.stringify(list), now(), rid);
      return { ok: true };
    }],
    ['POST', /^\/api\/worker\/jobs\/([^/]+)\/done$/, async (req, [, rid]) => {
      await worker(req);
      const j = await renderJob(rid), { error = null } = await json(req);
      const status = j.cancel ? 'cancelled' : error ? 'failed' : 'done';
      await q.run('UPDATE render_jobs SET status = ?, error = ?, progress = ?, finished_at = ? WHERE id = ?', status, error ? String(error).slice(0, 400) : null, status === 'done' ? 1 : Number(j.progress), now(), rid);
      if (j.project_id) await logEvent(j.company_id, j.project_id, null, 'render', status === 'done' ? `Cloud render finished: ${((n) => `${n} image${n === 1 ? '' : 's'}`)(JSON.parse(j.files || '[]').length)}` : `Cloud render ${status}${error ? `: ${String(error).slice(0, 120)}` : ''}`, 'render farm');
      return { status };
    }],
    // ---- comments pinned to instances (threads), shown live to everyone in the project
    ['GET', /^\/api\/projects\/([^/]+)\/comments$/, async (req, [, pid]) => {
      const u = await userOf(req), pr = await project(pid);
      await need(u, pr.company_id, 'viewer');
      return (await q.all('SELECT * FROM comments WHERE project_id = ? ORDER BY at', pid)).map(commentOut);
    }],
    ['POST', /^\/api\/projects\/([^/]+)\/comments$/, async (req, [, pid]) => {
      const u = await userOf(req), pr = await project(pid), { target, text, parent = null } = await json(req);
      await need(u, pr.company_id, 'designer');
      if (!target || !String(text || '').trim()) throw fail(400, 'A comment needs a target and some text');
      const c = { id: id('C'), project_id: pid, target: String(target).slice(0, 80), parent, text: String(text).trim().slice(0, 4000), by_whom: u.name || u.email, at: now(), resolved: 0 };
      await q.run('INSERT INTO comments (id, project_id, target, parent, text, by_whom, at, resolved) VALUES (?, ?, ?, ?, ?, ?, ?, 0)', c.id, pid, c.target, parent, c.text, c.by_whom, c.at);
      live.broadcast(pid, { type: 'comment', comment: commentOut(c) });
      return commentOut(c);
    }],
    ['PUT', /^\/api\/comments\/([^/]+)$/, async (req, [, cid]) => {
      const u = await userOf(req), c = await q.get('SELECT * FROM comments WHERE id = ?', cid);
      if (!c) throw fail(404, 'Not found');
      const pr = await project(c.project_id);
      await need(u, pr.company_id, 'designer');
      const { resolved } = await json(req);
      await q.run('UPDATE comments SET resolved = ? WHERE id = ? OR parent = ?', resolved ? 1 : 0, cid, cid);
      const out = commentOut({ ...c, resolved: resolved ? 1 : 0 });
      live.broadcast(c.project_id, { type: 'comment', comment: out });
      return out;
    }],
    // ---- production: orders from the studio, stations on the shop floor (js/modules/shopfloor.js, station.html)
    ['POST', /^\/api\/projects\/([^/]+)\/orders$/, async (req, [, pid]) => {
      const u = await userOf(req), pr = await project(pid), { name, data } = await json(req);
      await need(u, pr.company_id, 'designer');
      if (!Array.isArray(data?.parts) || !data.parts.length) throw fail(400, 'The order has no parts');
      if (data.parts.some((p) => !p.barcode || !Array.isArray(p.route))) throw fail(400, 'Every part needs a barcode and a route');
      const oid = id('O');
      await q.run('INSERT INTO orders (id, company_id, project_id, name, data, created_by, created_at, closed) VALUES (?, ?, ?, ?, ?, ?, ?, 0)', oid, pr.company_id, pid, String(name || pr.name).slice(0, 200), JSON.stringify(data).slice(0, 16e6), u.email, now());
      await logEvent(pr.company_id, pid, null, 'production', `Sent to production: ${data.parts.length} parts`, u.email);
      await audit(pr.company_id, pid, 'order.sent', { order: oid, parts: data.parts.length }, u.email);
      return { id: oid };
    }],
    ['GET', /^\/api\/projects\/([^/]+)\/orders$/, async (req, [, pid]) => {
      const u = await userOf(req), pr = await project(pid);
      await need(u, pr.company_id, 'viewer');
      const list = await q.all('SELECT * FROM orders WHERE project_id = ? ORDER BY created_at DESC', pid);
      return Promise.all(list.map(async (o) => { const v = await orderView(o); return { id: v.id, name: v.name, created_at: v.created_at, closed: v.closed, progress: v.progress }; }));
    }],
    ['GET', /^\/api\/orders\/([^/]+)$/, async (req, [, oid]) => {
      const u = await userOf(req), o = await order(oid);
      await need(u, o.company_id, 'viewer');
      return orderView(o);
    }],
    ['DELETE', /^\/api\/orders\/([^/]+)$/, async (req, [, oid]) => {
      const u = await userOf(req), o = await order(oid);
      await need(u, o.company_id, 'designer');
      await q.run('UPDATE orders SET closed = 1 WHERE id = ?', oid);
      await logEvent(o.company_id, o.project_id, null, 'production', `Production order "${o.name}" closed`, u.email);
      return { ok: true };
    }],
    ['POST', /^\/api\/stations$/, async (req) => {
      const u = await userOf(req), { company, station: st, name } = await json(req);
      await need(u, company, 'designer');
      if (!STATIONS.includes(st)) throw fail(400, `Station: one of ${STATIONS.join(', ')}`);
      const token = crypto.randomBytes(18).toString('base64url');
      await q.run('INSERT INTO stations (token, company_id, station, name, created_by, created_at, revoked) VALUES (?, ?, ?, ?, ?, ?, 0)', token, company, st, String(name || STAGE[st][0]).slice(0, 80), u.email, now());
      return { token };
    }],
    ['GET', /^\/api\/stations$/, async (req, m, url) => {
      const u = await userOf(req), company = url.searchParams.get('company');
      await need(u, company, 'designer');
      return q.all('SELECT token, station, name, created_at FROM stations WHERE company_id = ? AND revoked = 0 ORDER BY created_at', company);
    }],
    ['DELETE', /^\/api\/stations\/([^/]+)$/, async (req, [, token]) => {
      const u = await userOf(req), st = await station(token);
      await need(u, st.company_id, 'designer');
      await q.run('UPDATE stations SET revoked = 1 WHERE token = ?', token);
      return { ok: true };
    }],
    // the tablet at the station (no account: the token is the key)
    ['GET', /^\/api\/station\/([^/]+)$/, async (req, [, token]) => {
      const st = await station(token), c = await q.get('SELECT name FROM companies WHERE id = ?', st.company_id);
      const list = await q.all('SELECT o.*, p.name AS project_name FROM orders o LEFT JOIN projects p ON p.id = o.project_id WHERE o.company_id = ? AND o.closed = 0 ORDER BY o.created_at', st.company_id);
      const orders = await Promise.all(list.map(async (o) => { const v = await orderView(o); return { id: o.id, name: o.name, project: o.project_name, created_at: o.created_at, progress: v.progress, here: v.progress.stations[st.station] }; }));
      return { station: st.station, name: st.name, label: STAGE[st.station][0], company: c?.name || '', orders };
    }],
    ['GET', /^\/api\/station\/([^/]+)\/orders\/([^/]+)$/, async (req, [, token, oid]) => {
      const st = await station(token), o = await order(oid);
      if (o.company_id !== st.company_id) throw fail(404, 'Not found');
      return orderView(o);
    }],
    ['POST', /^\/api\/station\/([^/]+)\/scan$/, async (req, [, token]) => {
      const st = await station(token), { barcode } = await json(req);
      const { o, data, part } = await findPart(st.company_id, barcode);
      const marks = (await marksOf(o.id)).filter((m) => m.barcode === part.barcode);
      const done = new Set(marks.map((m) => m.station)), route = part.route || [];
      const next = route.find((x) => !done.has(x)) || null;
      const unit = (data.units || []).find((x) => x.pos === part.unit) || null;
      return { order: { id: o.id, name: o.name }, part, unit, marks, here: route.includes(st.station), doneHere: done.has(st.station), next, before: route.slice(0, route.indexOf(st.station)).filter((x) => !done.has(x)) };
    }],
    ['POST', /^\/api\/station\/([^/]+)\/done$/, async (req, [, token]) => {
      const st = await station(token), { order: oid, barcode, undo = false } = await json(req), o = await order(oid);
      if (o.company_id !== st.company_id || o.closed) throw fail(404, 'Not found');
      const data = JSON.parse(o.data), part = (data.parts || []).find((p) => p.barcode === barcode);
      if (!part) throw fail(404, 'No such part in this order');
      if (!(part.route || []).includes(st.station)) throw fail(409, `This part does not go through ${STAGE[st.station][0].toLowerCase()}`);
      const before = progressOf(data, await marksOf(o.id));
      if (undo) await q.run('DELETE FROM order_marks WHERE order_id = ? AND barcode = ? AND station = ?', o.id, barcode, st.station);
      else await q.run('INSERT INTO order_marks (order_id, barcode, station, at, by_whom) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', o.id, barcode, st.station, now(), st.name);
      const after = progressOf(data, await marksOf(o.id)), s = after.stations[st.station];
      // the timeline gets the milestones, not every scan
      if (!undo && s.done === s.total && before.stations[st.station].done < s.total) await logEvent(o.company_id, o.project_id, null, 'production', `${STAGE[st.station][0]} finished: all ${s.total} parts ${STAGE[st.station][1]}`, st.name);
      return { progress: after };
    }],
    // ---- client portals (js/modules/portal.js → profin-studio/portal.html) and the project timeline
    ['POST', /^\/api\/portals$/, async (req) => {
      const u = await userOf(req), { company, project = null, meta = {} } = await json(req);
      await need(u, company, 'designer');
      const token = crypto.randomBytes(18).toString('base64url');
      await q.run('INSERT INTO portals (token, company_id, project_id, meta, choices, created_by, created_at, revoked) VALUES (?, ?, ?, ?, ?, ?, ?, 0)', token, company, project, JSON.stringify(meta).slice(0, 4e6), '{}', u.email, now());
      await logEvent(company, project, token, 'portal', `Client portal opened for ${meta.client || 'the client'}`, u.email);
      await audit(company, project, 'quote.sent', { portal: token.slice(0, 8), client: meta.client || '', total: Number(meta.quote?.total) || 0, currency: meta.quote?.currencyCode || '', lines: (meta.quote?.lines || []).length, options: (meta.options || []).map((o) => o.id) }, u.email);
      return { token };
    }],
    ['PUT', /^\/api\/portals\/([^/]+)$/, async (req, [, token]) => {
      const u = await userOf(req), p = await portal(token);
      await need(u, p.company_id, 'designer');
      const { meta } = await json(req);
      if (p.approval) throw fail(409, 'The client has approved: make a new portal for changes');
      await q.run('UPDATE portals SET meta = ? WHERE token = ?', JSON.stringify(meta).slice(0, 4e6), token);
      await logEvent(p.company_id, p.project_id, token, 'portal', 'Portal updated', u.email);
      await audit(p.company_id, p.project_id, 'quote.updated', { portal: token.slice(0, 8), total: Number(meta.quote?.total) || 0 }, u.email);
      return { ok: true };
    }],
    ['PUT', /^\/api\/portals\/([^/]+)\/files\/([A-Za-z0-9_.-]+)$/, async (req, [, token, name]) => {
      const u = await userOf(req), p = await portal(token);
      await need(u, p.company_id, 'designer');
      await files.put(p.company_id, `portal-${token}-${name}`, await readBody(req, 50 * 1024 * 1024));
      return { ok: true };
    }],
    ['GET', /^\/api\/portals\/([^/]+)\/admin$/, async (req, [, token]) => {
      const u = await userOf(req), p = await portal(token);
      await need(u, p.company_id, 'viewer');
      return { meta: JSON.parse(p.meta), choices: JSON.parse(p.choices), approval: p.approval ? JSON.parse(p.approval) : null, payment: p.payment ? JSON.parse(p.payment) : null, events: await q.all('SELECT at, kind, text, by_whom FROM events WHERE portal = ? ORDER BY at', token) };
    }],
    ['GET', /^\/api\/projects\/([^/]+)\/timeline$/, async (req, [, pid]) => {
      const u = await userOf(req), pr = await project(pid);
      await need(u, pr.company_id, 'viewer');
      return q.all('SELECT at, kind, text, by_whom, portal FROM events WHERE project_id = ? ORDER BY at', pid);
    }],
    ['DELETE', /^\/api\/portals\/([^/]+)$/, async (req, [, token]) => {
      const u = await userOf(req), p = await portal(token);
      await need(u, p.company_id, 'designer');
      await q.run('UPDATE portals SET revoked = 1 WHERE token = ?', token);
      await logEvent(p.company_id, p.project_id, token, 'portal', 'Portal closed', u.email);
      return { ok: true };
    }],
    // public: what the client sees and does
    ['GET', /^\/api\/portals\/([^/]+)$/, async (req, [, token]) => {
      const p = await portal(token), meta = JSON.parse(p.meta), choices = JSON.parse(p.choices);
      const last = await q.get('SELECT at FROM events WHERE portal = ? AND kind = ? ORDER BY at DESC LIMIT 1', token, 'viewed');
      if (!last || now() - last.at > 3600e3) await logEvent(p.company_id, p.project_id, token, 'viewed', 'The client opened the portal', 'client');
      const ap = p.approval ? JSON.parse(p.approval) : null, pay = p.payment ? JSON.parse(p.payment) : null;
      const ord = p.project_id && (await q.get('SELECT * FROM orders WHERE project_id = ? AND closed = 0 ORDER BY created_at DESC LIMIT 1', p.project_id));
      const production = ord ? (({ stage, label, text }) => ({ stage, label, text, since: ord.created_at }))((await orderView(ord)).progress) : null;
      return { meta, choices, total: totalOf(meta, choices), deposit: depositOf(meta, choices), approval: ap && { name: ap.name, at: ap.at, total: ap.total, choices: ap.choices }, payment: pay && { status: pay.status, amount: pay.amount, dev: !!pay.dev }, payments: payMode(), production };
    }],
    ['GET', /^\/api\/portals\/([^/]+)\/files\/([A-Za-z0-9_.-]+)$/, async (req, [, token, name]) => {
      const p = await portal(token), buf = await files.get(p.company_id, `portal-${token}-${name}`);
      if (!buf) throw fail(404, 'Not found');
      return Object.assign(buf, { mime: /\.svg$/.test(name) ? 'image/svg+xml' : /\.png$/.test(name) ? 'image/png' : /\.jpe?g$/.test(name) ? 'image/jpeg' : 'application/octet-stream' });
    }],
    ['POST', /^\/api\/portals\/([^/]+)\/choose$/, async (req, [, token]) => {
      const p = await portal(token), { option, choice } = await json(req), meta = JSON.parse(p.meta);
      if (p.approval) throw fail(409, 'Already approved');
      const o = (meta.options || []).find((x) => x.id === option), c = o?.choices.find((x) => x.id === choice);
      if (!c) throw fail(400, 'No such choice');
      const choices = { ...JSON.parse(p.choices), [option]: choice };
      await q.run('UPDATE portals SET choices = ? WHERE token = ?', JSON.stringify(choices), token);
      await logEvent(p.company_id, p.project_id, token, 'choice', `The client chose ${o.title}: ${c.label}`, 'client');
      await audit(p.company_id, p.project_id, 'quote.choice', { portal: token.slice(0, 8), option: o.id, choice: c.id, total: totalOf(meta, choices) }, 'client');
      return { choices, total: totalOf(meta, choices), deposit: depositOf(meta, choices) };
    }],
    ['POST', /^\/api\/portals\/([^/]+)\/approve$/, async (req, [, token]) => {
      const p = await portal(token), { name, signature, accept } = await json(req), meta = JSON.parse(p.meta), choices = JSON.parse(p.choices);
      if (p.approval) throw fail(409, 'Already approved');
      if (!accept) throw fail(400, 'Tick that you accept the offer');
      if (String(name || '').trim().length < 2) throw fail(400, 'Type your full name');
      if (!/^data:image\/png;base64,[A-Za-z0-9+/=]{200,}$/.test(String(signature || '')) || signature.length > 600000) throw fail(400, 'Sign in the box');
      const total = totalOf(meta, choices);
      const ap = { name: String(name).trim().slice(0, 120), signature, at: now(), choices, total, ip: req.socket.remoteAddress || '' };
      await q.run('UPDATE portals SET approval = ? WHERE token = ?', JSON.stringify(ap), token);
      await logEvent(p.company_id, p.project_id, token, 'approved', `Approved by ${ap.name}: ${meta.quote?.currency || ''} ${total.toFixed(2)}`, 'client');
      await audit(p.company_id, p.project_id, 'quote.approved', { portal: token.slice(0, 8), name: ap.name, total, choices: ap.choices, signature: crypto.createHash('sha256').update(String(ap.signature || '')).digest('hex') }, 'client');
      return { approval: { name: ap.name, at: ap.at, total } };
    }],
    ['POST', /^\/api\/portals\/([^/]+)\/deposit$/, async (req, [, token]) => {
      const p = await portal(token), meta = JSON.parse(p.meta), choices = JSON.parse(p.choices);
      if (!p.approval) throw fail(409, 'Approve the offer first');
      const pay0 = p.payment ? JSON.parse(p.payment) : null;
      if (pay0?.status === 'paid') return { paid: true };
      const amount = depositOf(meta, choices), mode = payMode();
      if (mode === 'none') throw fail(501, 'Online payment is not set up: the designer will send the payment details');
      if (mode === 'dev') { // development: nothing is charged, the deposit is marked paid
        await q.run('UPDATE portals SET payment = ? WHERE token = ?', JSON.stringify({ status: 'paid', amount, dev: true, at: now() }), token);
        await logEvent(p.company_id, p.project_id, token, 'paid', `Deposit ${amount.toFixed(2)} marked paid (development mode, no money moved)`, 'client');
        await audit(p.company_id, p.project_id, 'deposit.paid', { portal: token.slice(0, 8), amount, dev: true }, 'client');
        return { paid: true, dev: true };
      }
      // Stripe Checkout: the client pays on Stripe's page; the webhook marks it paid
      const back = String(meta.portalUrl || req.headers.referer || '').split('#')[0] + `#t=${token}&api=${encodeURIComponent(meta.api || '')}`;
      const form = new URLSearchParams({ mode: 'payment', client_reference_id: token, 'metadata[portal]': token, success_url: `${back}&paid=1`, cancel_url: back,
        'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': (meta.quote?.currencyCode || 'eur').toLowerCase(), 'line_items[0][price_data][unit_amount]': String(Math.round(amount * 100)),
        'line_items[0][price_data][product_data][name]': `Deposit · ${meta.name || 'Kitchen'}` });
      const r = await fetch('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: form });
      const ses = await r.json();
      if (!r.ok) throw fail(502, `Payment provider: ${ses.error?.message || r.status}`);
      await q.run('UPDATE portals SET payment = ? WHERE token = ?', JSON.stringify({ status: 'pending', amount, session: ses.id, at: now() }), token);
      await logEvent(p.company_id, p.project_id, token, 'deposit', `Deposit ${amount.toFixed(2)} requested (card payment opened)`, 'client');
      return { url: ses.url };
    }],
    ['POST', /^\/api\/stripe\/webhook$/, async (req) => {
      const raw = (await readBody(req)).toString('utf8'), sig = String(req.headers['stripe-signature'] || ''), secret = opts.stripeWebhookSecret || process.env.STRIPE_WEBHOOK_SECRET;
      if (!secret) throw fail(501, 'Webhook not configured');
      const parts = Object.fromEntries(sig.split(',').map((kv) => kv.split('=')));
      const want = crypto.createHmac('sha256', secret).update(`${parts.t}.${raw}`).digest('hex');
      if (!parts.v1 || parts.v1.length !== want.length || !crypto.timingSafeEqual(Buffer.from(parts.v1), Buffer.from(want)) || Math.abs(now() / 1000 - Number(parts.t)) > 300) throw fail(400, 'Bad signature');
      const ev = JSON.parse(raw);
      if (ev.type === 'checkout.session.completed') {
        const ref = String(ev.data?.object?.client_reference_id || '');
        if (ref.startsWith('market:')) { // a marketplace purchase
          const [, mid, company] = ref.split(':'), it = await q.get('SELECT * FROM market_items WHERE id = ?', mid);
          if (it && company) {
            const paid = JSON.stringify({ amount: Number(it.price), currency: it.currency, session: ev.data.object.id, at: now() });
            if (await owned(mid, company)) await q.run('UPDATE market_owned SET paid = ? WHERE item_id = ? AND company_id = ?', paid, mid, company);
            else await q.run('INSERT INTO market_owned (item_id, company_id, version, paid, at) VALUES (?, ?, 0, ?, ?)', mid, company, paid, now());
          }
          return { received: true };
        }
        const token = ref, p = token && (await q.get('SELECT * FROM portals WHERE token = ?', token));
        if (p) {
          const pay = { ...(p.payment ? JSON.parse(p.payment) : {}), status: 'paid', paidAt: now(), session: ev.data.object.id };
          await q.run('UPDATE portals SET payment = ? WHERE token = ?', JSON.stringify(pay), token);
          await audit(p.company_id, p.project_id, 'deposit.paid', { portal: token.slice(0, 8), amount: Number(pay.amount || 0), session: ev.data.object.id }, 'stripe');
          await logEvent(p.company_id, p.project_id, token, 'paid', `Deposit ${Number(pay.amount || 0).toFixed(2)} paid by card`, 'client');
        }
      }
      return { received: true };
    }],
    // ---- public share links (js/modules/panorama.js → profin-studio/viewer.html)
    ['POST', /^\/api\/shares$/, async (req) => {
      const u = await userOf(req), { company, project = null, name, meta = {} } = await json(req);
      await need(u, company, 'designer');
      const token = crypto.randomBytes(18).toString('base64url');
      await q.run('INSERT INTO shares (token, company_id, project_id, name, meta, created_by, created_at, revoked) VALUES (?, ?, ?, ?, ?, ?, ?, 0)', token, company, project, String(name || 'Kitchen').slice(0, 200), JSON.stringify(meta).slice(0, 2e6), u.email, now());
      return { token };
    }],
    ['PUT', /^\/api\/shares\/([^/]+)\/files\/([A-Za-z0-9_.-]+)$/, async (req, [, token, name]) => {
      const u = await userOf(req), sh = await q.get('SELECT * FROM shares WHERE token = ? AND revoked = 0', token);
      if (!sh) throw fail(404, 'Not found');
      await need(u, sh.company_id, 'designer');
      const buf = await readBody(req, 200 * 1024 * 1024);
      await files.put(sh.company_id, `share-${token}-${name}`, buf);
      return { ok: true, bytes: buf.length };
    }],
    ['PUT', /^\/api\/shares\/([^/]+)$/, async (req, [, token]) => { // update what the link shows (designer)
      const u = await userOf(req), sh = await q.get('SELECT company_id FROM shares WHERE token = ? AND revoked = 0', token);
      if (!sh) throw fail(404, 'Not found');
      await need(u, sh.company_id, 'designer');
      const { meta, name } = await json(req);
      if (meta) await q.run('UPDATE shares SET meta = ? WHERE token = ?', JSON.stringify(meta).slice(0, 2e6), token);
      if (name) await q.run('UPDATE shares SET name = ? WHERE token = ?', String(name).slice(0, 200), token);
      return { ok: true };
    }],
    ['GET', /^\/api\/shares\/([^/]+)$/, async (req, [, token]) => { // public
      const sh = await q.get('SELECT name, meta, created_at FROM shares WHERE token = ? AND revoked = 0', token);
      if (!sh) throw fail(404, 'This link was removed or never existed');
      return { name: sh.name, meta: JSON.parse(sh.meta), created_at: sh.created_at };
    }],
    ['GET', /^\/api\/shares\/([^/]+)\/files\/([A-Za-z0-9_.-]+)$/, async (req, [, token, name]) => { // public
      const sh = await q.get('SELECT company_id FROM shares WHERE token = ? AND revoked = 0', token);
      const buf = sh && (await files.get(sh.company_id, `share-${token}-${name}`));
      if (!buf) throw fail(404, 'Not found');
      return Object.assign(buf, { mime: /\.glb$/.test(name) ? 'model/gltf-binary' : /\.jpe?g$/.test(name) ? 'image/jpeg' : /\.usdz$/.test(name) ? 'model/vnd.usdz+zip' : 'application/octet-stream' });
    }],
    ['DELETE', /^\/api\/shares\/([^/]+)$/, async (req, [, token]) => {
      const u = await userOf(req), sh = await q.get('SELECT company_id FROM shares WHERE token = ?', token);
      if (!sh) throw fail(404, 'Not found');
      await need(u, sh.company_id, 'designer');
      await q.run('UPDATE shares SET revoked = 1 WHERE token = ?', token);
      return { ok: true };
    }],
    // ---- phone scans (a sample photographed with a phone, picked up by the desktop)
    ['POST', /^\/api\/scans$/, async (req) => {
      const u = await userOf(req), { company } = await json(req);
      await need(u, company, 'designer');
      const sid = id('S'), key = crypto.randomBytes(18).toString('base64url');
      await q.run('INSERT INTO scans (id, company_id, key_hash, created_by, expires_at) VALUES (?, ?, ?, ?, ?)', sid, company, sha(key), u.email, now() + 15 * 60000);
      return { id: sid, key, expires: now() + 15 * 60000 };
    }],
    ['PUT', /^\/api\/scans\/([^/]+)$/, async (req, [, sid], url) => { // the phone: no account, the slot's key
      const s = await q.get('SELECT * FROM scans WHERE id = ?', sid);
      if (!s || s.key_hash !== sha(url.searchParams.get('key') || '') || s.expires_at < now()) throw fail(404, 'This scan link has expired: open a new one on the computer');
      if (s.bytes) throw fail(409, 'A photo was already sent');
      const type = req.headers['content-type'] || '';
      if (!/^image\//.test(type)) throw fail(415, 'Send a photo');
      const buf = await readBody(req, 25 * 1024 * 1024);
      await files.put(s.company_id, `scan-${sid}`, buf);
      await q.run('UPDATE scans SET mime = ?, bytes = ? WHERE id = ?', type, buf.length, sid);
      return { ok: true };
    }],
    ['GET', /^\/api\/scans\/([^/]+)$/, async (req, [, sid]) => { // the desktop polls: 204 until the photo is there
      const u = await userOf(req), s = await q.get('SELECT * FROM scans WHERE id = ?', sid);
      if (!s) throw fail(404, 'Not found');
      await need(u, s.company_id, 'designer');
      if (!s.bytes) return { waiting: true, expires: s.expires_at };
      const buf = await files.get(s.company_id, `scan-${sid}`);
      return Object.assign(buf, { mime: s.mime });
    }],
    ['PUT', /^\/api\/assets\/([^/]+)$/, async (req, [, aid], url) => {
      const u = await userOf(req), c = url.searchParams.get('company');
      await need(u, c, 'designer');
      const buf = await readBody(req);
      await files.put(c, aid, buf);
      await q.run('DELETE FROM assets WHERE company_id = ? AND id = ?', c, aid);
      await q.run('INSERT INTO assets (company_id, id, mime, bytes, created_at) VALUES (?, ?, ?, ?, ?)', c, aid, req.headers['content-type'] || 'application/octet-stream', buf.length, now());
      return { ok: true, bytes: buf.length };
    }],
    ['GET', /^\/api\/assets\/([^/]+)$/, async (req, [, aid], url) => {
      const u = await userOf(req), c = url.searchParams.get('company');
      await need(u, c, 'viewer');
      const a = await q.get('SELECT mime FROM assets WHERE company_id = ? AND id = ?', c, aid), buf = a && (await files.get(c, aid));
      if (!buf) throw fail(404, 'Not found');
      return Object.assign(buf, { mime: a.mime });
    }],
    ['HEAD', /^\/api\/assets\/([^/]+)$/, async (req, [, aid], url) => {
      const u = await userOf(req), c = url.searchParams.get('company');
      await need(u, c, 'viewer');
      if (!(await q.get('SELECT 1 AS x FROM assets WHERE company_id = ? AND id = ?', c, aid))) throw fail(404, 'Not found');
      return { ok: true };
    }],
  ];

  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    const cors = { 'Access-Control-Allow-Origin': origins.includes('*') ? '*' : origins.includes(origin) ? origin : origins[0], 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, HEAD, OPTIONS', 'Access-Control-Max-Age': '600' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    const url = new URL(req.url, 'http://x');
    try {
      for (const [method, re, fn] of routes) {
        if (method !== req.method) continue;
        const m = re.exec(url.pathname);
        if (!m) continue;
        const out = await fn(req, m, url);
        if (Buffer.isBuffer(out)) return send(res, 200, out, { ...cors, 'Content-Type': out.mime });
        return send(res, 200, req.method === 'HEAD' ? undefined : out, cors);
      }
      if (url.pathname === '/' || url.pathname === '/health') return send(res, 200, { service: 'PROFIN cloud', ok: true, encryption: !!DATA_KEY }, cors);
      throw fail(404, 'Not found');
    } catch (e) {
      const status = e.status || 500;
      if (status === 500) console.error(e);
      send(res, status, req.method === 'HEAD' ? undefined : e.body || { error: status === 500 ? 'Server error' : e.message }, cors);
    }
  });
  server.on('upgrade', (req, socket) => {
    if (new URL(req.url, 'http://x').pathname !== '/api/live') return socket.destroy();
    const ws = wsAccept(req, socket);
    if (ws) liveSession(ws);
  });
  server.closeAll = async () => { for (const r of live.rooms.values()) for (const c of r.clients) c.close(1001); live.rooms.clear(); server.closeAllConnections?.(); await new Promise((r) => server.close(r)); await q.close(); };
  return server;
}

// run directly: node server.mjs
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT || 5190);
  const server = await createServer();
  server.listen(port, () => console.log(`PROFIN cloud on http://localhost:${port}${process.env.DEV_LINKS === '1' ? ' (development sign-in links)' : ''}`));
}
