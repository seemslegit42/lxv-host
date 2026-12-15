import '@angular/compiler';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import { app as honoApp } from './server.hono';

const HONO_GATEWAY_URL = process.env['HONO_GATEWAY_URL'] || 'http://127.0.0.1:4201';

async function readIncomingBody(req: IncomingMessage): Promise<Buffer | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  const chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    req.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    req.on('end', resolve);
    req.on('error', reject);
  });
  return chunks.length > 0 ? Buffer.concat(chunks) : undefined;
}

async function handleApiOrHealth(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const path = req.url ?? '/';
  const isHealth = path === '/health' || path.startsWith('/health?');
  const isApi = path.startsWith('/api/');
  if (!isHealth && !isApi) {
    return false;
  }

  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === 'string') {
      headers.set(key, value);
    } else if (Array.isArray(value)) {
      headers.set(key, value.join(', '));
    }
  }
  headers.delete('host');

  const body = await readIncomingBody(req);

  // First try the dedicated Hono sidecar if running (started by scripts/dev.ts)
  try {
    const upstreamRes = await fetch(`${HONO_GATEWAY_URL}${path}`, {
      method: req.method,
      headers,
      body: body ? new Uint8Array(body) : undefined,
      signal: AbortSignal.timeout(400),
    });
    const resBuf = Buffer.from(await upstreamRes.arrayBuffer());
    res.statusCode = upstreamRes.status;
    upstreamRes.headers.forEach((value, key) => {
      if (key === 'transfer-encoding' || key === 'connection') return;
      res.setHeader(key, value);
    });
    res.end(resBuf);
    return true;
  } catch {
    // Fallback in-process to honoApp.fetch when standalone SSR/ng serve runs without sidecar
    const proto = (req.headers['x-forwarded-proto'] as string) || 'http';
    const host = req.headers.host || '127.0.0.1:3000';
    const fullUrl = `${proto}://${host}${path}`;
    const webRequest = new Request(fullUrl, {
      method: req.method,
      headers,
      body: body ? new Uint8Array(body) : undefined,
    });
    const honoResponse = await honoApp.fetch(webRequest);
    await writeResponseToNodeResponse(honoResponse, res);
    return true;
  }
}

const angularApp = new AngularNodeAppEngine({
  allowedHosts: ['*'],
  trustProxyHeaders: true,
});

const clientIndexHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Λ Ξ V O S - Enterprise WebOS</title>
  <base href="/">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="Enterprise WebOS Desktop Shell">
  <link rel="icon" type="image/x-icon" href="favicon.ico">
  <link rel="stylesheet" href="/styles.css">
  <script type="module" src="/@vite/client"></script>
</head>
<body class="bg-[#0E1015] text-[#F5FFFA] select-none">
  <app-root></app-root>
  <script type="module" src="/polyfills.js"></script>
  <script type="module" src="/main.js"></script>
</body>
</html>`;

function isDocumentRequest(url: string | undefined): boolean {
  if (!url) return true;
  const pathname = (url.split('?')[0] ?? '/').trim();
  if (!pathname || pathname === '/') return true;
  if (pathname.startsWith('/api/') || pathname.startsWith('/assets/')) return false;
  return !pathname.includes('.');
}

export { honoApp as app };

export const reqHandler = createNodeRequestHandler(async (req, res, next) => {
  try {
    if (await handleApiOrHealth(req, res)) {
      return;
    }
    const response = await angularApp.handle(req);
    if (response) {
      await writeResponseToNodeResponse(response, res);
      return;
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && isDocumentRequest(req.url)) {
      await writeResponseToNodeResponse(
        new Response(clientIndexHtml, {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }),
        res,
      );
      return;
    }
    next();
  } catch (error) {
    next(error);
  }
});

export default reqHandler;
