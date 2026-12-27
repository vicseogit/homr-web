// The page on this computer, under the policy a site should give it: node tools/server.mjs [port]
// /models/ gives the parts from this folder; /local.json is the list with these parts instead of the published ones
// (/?list=local.json), /tampered.json the list with parts in which one bit is changed: the page must refuse them; /blank is an empty page without a policy, for tools/run.mjs to put the frame in.
import http from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), [PORT = 8795] = process.argv.slice(2);
export const POLICY = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self'; connect-src 'self' https://cdn.jsdelivr.net/pyodide/v0.29.4/full/ https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ https://cdn.jsdelivr.net/gh/vicseogit/homr-web@1.0.0/models/ https://raw.githubusercontent.com/vicseogit/homr-web/1.0.0/models/; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', py: 'text/plain; charset=utf-8' };
http.createServer((q, r) => {
  const path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replaceAll('\\', '/');
  const give = (body, type, code = 200, policy = POLICY) => { r.writeHead(code, { ...(policy && { 'Content-Security-Policy': policy }), 'Cache-Control': 'no-cache', 'Content-Type': type || 'application/octet-stream' }); r.end(body); };
  if (path === '/blank') return give('<!doctype html><title>blank</title>', TYPE.html, 200, null);
  const list = { '/local.json': 'models', '/tampered.json': 'tampered' }[path];
  if (list) return give(readFileSync(join(ROOT, 'web/models.json'), 'utf8').replace(/"at": \[[^\]]*\]/g, `"at": ["http://localhost:${PORT}/${list}/"]`), TYPE.json);
  if (path.startsWith('/tampered/')) { // the same size, one bit another
    const bytes = readFileSync(join(ROOT, 'models', path.slice(10))); bytes[bytes.length >> 1] ^= 1; return give(bytes);
  }
  const file = path.startsWith('/models/') ? join(ROOT, path) : join(ROOT, 'web', path === '/' ? 'index.html' : path);
  if (path.includes('..') || !existsSync(file)) return give('', '', 404);
  give(readFileSync(file), TYPE[file.split('.').pop()]);
}).listen(Number(PORT), '127.0.0.1', () => console.log(`http://localhost:${PORT}/`));
