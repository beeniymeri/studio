// Minimal static server: node serve.mjs [port]  →  http://localhost:5178
// Sends gzip when the browser accepts it, and an ETag so unchanged files answer 304 (no body) on reload.
import http from 'http';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || process.env.PORT || 5178);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wgsl': 'text/plain; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.dae': 'model/vnd.collada+xml', '.bin': 'application/octet-stream', '.webm': 'video/webm', '.mp4': 'video/mp4' };
const compressible = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.wgsl', '.dae']);
const gz = new Map(); // path → { tag, body }: compressed once per file version

http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = path.normalize(path.join(root, url === '/' ? 'index.html' : url));
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('Not found'); }
    const ext = path.extname(file), tag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`;
    const headers = { 'Content-Type': types[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: tag, Vary: 'Accept-Encoding' };
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, headers); return res.end(); }
    fs.readFile(file, (e2, data) => {
      if (e2) { res.writeHead(500); return res.end(); }
      const wantGz = compressible.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '') && data.length > 1024;
      if (!wantGz) { res.writeHead(200, headers); return res.end(data); }
      let c = gz.get(file);
      if (!c || c.tag !== tag) { c = { tag, body: zlib.gzipSync(data, { level: 6 }) }; gz.set(file, c); }
      res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip' });
      res.end(c.body);
    });
  });
}).listen(port, () => console.log(`PROFIN Studio → http://localhost:${port}`));
