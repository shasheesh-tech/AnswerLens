import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchPublicSourceMetadata } from './server-metadata.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const MAX_API_BODY_BYTES = 8192;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const ALLOWED_ROOT_FILES = new Set(['/index.html']);
const ALLOWED_PREFIXES = ['/src/', '/assets/'];

function resolveSafePath(urlPath) {
  const cleanPath = decodeURIComponent(urlPath.split('?')[0]);
  const target = cleanPath === '/' ? '/index.html' : cleanPath;

  const isAllowed =
    ALLOWED_ROOT_FILES.has(target) ||
    ALLOWED_PREFIXES.some((prefix) => target.startsWith(prefix));

  if (!isAllowed) {
    return null;
  }

  const normalized = path.normalize(target).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.resolve(__dirname, `.${normalized}`);

  if (!fullPath.startsWith(__dirname)) {
    return null;
  }

  return fullPath;
}

async function readJsonBody(req) {
  let raw = '';
  let size = 0;

  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_API_BODY_BYTES) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    raw += chunk.toString('utf8');
  }

  return JSON.parse(raw || '{}');
}

const server = http.createServer(async (req, res) => {
  const requestPath = (req.url || '/').split('?')[0];

  if (requestPath === '/api/source-metadata') {
    if (req.method !== 'POST') {
      res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Method Not Allowed' }));
      return;
    }

    try {
      const body = await readJsonBody(req);
      const url = typeof body?.url === 'string' ? body.url : '';
      if (!url) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'A source URL is required.' }));
        return;
      }

      const result = await fetchPublicSourceMetadata(url);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(result));
    } catch (err) {
      const status = err?.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid metadata request.' }));
    }
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  const filePath = resolveSafePath(req.url || '/');
  if (!filePath) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const content = await fs.readFile(filePath);
    res.end(content);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found (UI not yet initialized)');
      return;
    }
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal Server Error');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`AnswerLens dev server listening at http://${HOST}:${PORT}`);
});
