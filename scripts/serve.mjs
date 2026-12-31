// Serves dist/ like GitHub Pages does: node scripts/serve.mjs [port]
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';

const dist = path.resolve(import.meta.dirname, '..', 'dist');
const port = Number(process.argv[2] ?? 5370);
const types = {
  '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.ico': 'image/x-icon', '.jpg': 'image/jpeg', '.js': 'text/javascript',
  '.mp4': 'video/mp4', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.webm': 'video/webm',
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.xml': 'application/xml',
};

createServer(async (request, response) => {
  const address = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  let file = path.join(dist, address.endsWith('/') ? `${address}index.html` : address);
  let status = 200;
  let info = file.startsWith(dist) ? await stat(file).catch(() => null) : null;
  if (!info?.isFile()) {
    status = 404;
    file = path.join(dist, '404.html');
    info = await stat(file);
  }
  const headers = { 'content-type': types[path.extname(file)] ?? 'application/octet-stream', 'accept-ranges': 'bytes' };
  const range = status === 200 && /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? '');
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : info.size - Number(range[2]);
    const end = range[1] && range[2] ? Math.min(Number(range[2]), info.size - 1) : info.size - 1;
    if (start > end) return response.writeHead(416, { 'content-range': `bytes */${info.size}` }).end();
    response.writeHead(206, { ...headers, 'content-length': end - start + 1, 'content-range': `bytes ${start}-${end}/${info.size}` });
    return createReadStream(file, { start, end }).pipe(response);
  }
  response.writeHead(status, { ...headers, 'content-length': info.size });
  createReadStream(file).pipe(response);
}).listen(port, () => console.log(`http://localhost:${port}/`));
