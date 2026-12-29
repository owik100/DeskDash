// Serves artifacts/simulation (node scripts/build-simulation.mjs) at http://localhost:5299/DeskDash/ the way GitHub
// Pages does: a file, else the same path with .html, else its folder's index.html, else 404.html.
// Run: node scripts/serve-simulation.mjs [port]
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../artifacts/simulation', import.meta.url));
const port = Number(process.argv[2] ?? 5299);
const BASE = '/DeskDash';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.xml': 'application/xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
};

const isFile = path => existsSync(path) && statSync(path).isFile();

createServer((request, response) => {
  let url;
  try {
    url = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
  } catch {
    response.writeHead(400).end();
    return;
  }
  if (!url.startsWith(`${BASE}/`)) {
    response.writeHead(302, { Location: `${BASE}/` }).end();
    return;
  }
  const path = normalize(join(root, url.slice(BASE.length)));
  if (path !== root && !path.startsWith(root + sep)) {
    response.writeHead(400).end();
    return;
  }
  const found = [path, `${path}.html`, join(path, 'index.html')].find(isFile);
  const file = found ?? join(root, '404.html');
  response.writeHead(found ? 200 : 404, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
  response.end(readFileSync(file));
}).listen(port, '127.0.0.1', () => console.log(`The page: http://localhost:${port}${BASE}/, the demo: http://localhost:${port}${BASE}/demo/`));
