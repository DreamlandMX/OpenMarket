/* 在本机按 GitHub Pages 的样子打开打包好的页面：放在 /OpenMarket/ 下面，不能设置响应头。只有这台电脑能访问 */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('dist', import.meta.url)), port = Number(process.env.OM_MOBILE_PORT ?? 4350), BASE = '/OpenMarket/';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.wasm': 'application/wasm', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (!path.startsWith(BASE)) return res.writeHead(path === '/' ? 302 : 404, path === '/' ? { location: BASE } : {}).end();
  const file = normalize(join(root, path === BASE ? 'index.html' : path.slice(BASE.length))); if (!file.startsWith(root)) return res.writeHead(404).end();
  try { const body = await readFile(file); res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' }).end(body); } catch { res.writeHead(404).end(); }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}${BASE}`));
