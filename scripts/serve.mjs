// Static server for dist/ that applies public/_headers the way Cloudflare Pages does
// (rules are additive in file order; "! Name" removes a header set by an earlier rule).
// Used by scripts/e2e.mjs so CSP and cache rules are tested, which `vite preview` does not do.
// Usage: node scripts/serve.mjs [dir] [port]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const dir = path.resolve(process.argv[2] ?? 'dist');
const port = Number(process.argv[3] ?? 4173);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json' };

export function parseHeaders(text) {
  const rules = [];
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    if (!/^\s/.test(raw)) { rules.push({ pattern: new RegExp('^' + raw.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'), headers: [] }); continue; }
    const line = raw.trim();
    rules.at(-1)?.headers.push(line.startsWith('!') ? { remove: line.slice(1).trim().toLowerCase() } : { name: line.slice(0, line.indexOf(':')).trim(), value: line.slice(line.indexOf(':') + 1).trim() });
  }
  return rules;
}

export function headersFor(rules, urlPath) {
  const out = new Map();
  for (const r of rules) {
    if (!r.pattern.test(urlPath)) continue;
    for (const h of r.headers) {
      if (h.remove) out.delete(h.remove);
      else { const k = h.name.toLowerCase(); out.set(k, out.has(k) ? `${out.get(k)}, ${h.value}` : h.value); }
    }
  }
  return out;
}

const rules = parseHeaders(fs.readFileSync(path.join(dir, '_headers'), 'utf8'));
http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = path.join(dir, urlPath === '/' ? 'index.html' : urlPath);
  if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  const headers = { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' };
  for (const [k, v] of headersFor(rules, urlPath === '/' ? '/' : urlPath)) headers[k] = v;
  res.writeHead(200, headers);
  req.method === 'HEAD' ? res.end() : fs.createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`serving ${dir} on http://127.0.0.1:${port}`));
