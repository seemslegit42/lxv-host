#!/usr/bin/env bun
/**
 * Full-stack local runner. `bun run dev` / `bun run start` spawn:
 *   Go API (when `go` toolchain or `bin/gateway-server` is available)
 *   + Hono Appwrite SDK Gateway (4201)
 *   + Angular Shell + SSR (3000, next free if taken)
 * `bun run serve:ssr:app` (after `bun run build`) serves dist/ instead of ng serve.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..');
const SSR_MODE = process.argv.includes('--ssr');

const NGINX_PORT = Number(process.env['NGINX_PORT'] || 0);
const PREFERRED_GO_PORT = Number(process.env['GO_PORT'] || (NGINX_PORT === 8080 ? 8081 : 8080));
const HONO_PORT = Number(process.env['HONO_PORT'] || 4201);
const ENV_PORT = Number(process.env['PORT'] || 0);
const DEFAULT_APP_PORT = Number(process.env['DEFAULT_APP_PORT'] || 3000);
const WEB_PORT_PREFERRED = ENV_PORT && ENV_PORT !== NGINX_PORT ? ENV_PORT : DEFAULT_APP_PORT;

const HONO_URL = `http://127.0.0.1:${HONO_PORT}`;

type Child = ReturnType<typeof spawn>;
const spawned: Child[] = [];
let shuttingDown = false;

function log(msg: string): void {
  console.log(`[dev] ${msg}`);
}

async function jsonGet(url: string): Promise<{ ok: boolean; body: string; contentType: string }> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(800) });
    const body = await res.text();
    return {
      ok: res.ok,
      body,
      contentType: res.headers.get('content-type') || '',
    };
  } catch {
    return { ok: false, body: '', contentType: '' };
  }
}

function isGoHealthResponse(res: { ok: boolean; body: string; contentType: string }): boolean {
  if (!res.ok) return false;
  if (!res.contentType.includes('application/json') && !res.body.trim().startsWith('{')) {
    return false;
  }
  return res.body.includes('healthy') || res.body.includes('go');
}

function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen(port, '0.0.0.0');
  });
}

async function pickFreePort(candidates: number[]): Promise<number | null> {
  for (const port of candidates) {
    if (await isPortFree(port)) return port;
  }
  return null;
}

async function pickWebPort(preferred: number): Promise<number> {
  const candidates = [preferred, 4200, 4000, 5173, 3010];
  for (const port of candidates) {
    if (port === HONO_PORT) continue;
    const { ok, body } = await jsonGet(`http://127.0.0.1:${port}/`);
    if (ok && (body.includes('Λ Ξ V O S') || body.includes('app-root'))) {
      return port;
    }
    if (await isPortFree(port)) {
      return port;
    }
  }
  throw new Error(`No free web port. Tried ${candidates.join(', ')}. Set PORT to an open port.`);
}

async function waitFor(
  label: string,
  url: string,
  check: (res: { ok: boolean; body: string; contentType: string }) => boolean,
  ms: number,
): Promise<void> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const res = await jsonGet(url);
    if (check(res)) return;
    await Bun.sleep(400);
  }
  throw new Error(`${label} did not become ready at ${url} within ${ms}ms`);
}

function spawnLogged(
  name: string,
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  cwd = ROOT,
): Child {
  log(`${name}  ${command} ${args.join(' ')}`);
  const child = spawn(command, args, {
    cwd,
    env,
    stdio: 'inherit',
  });
  spawned.push(child);
  child.on('exit', (code, signal) => {
    if (shuttingDown) return;
    log(`${name} exited code=${code} signal=${signal ?? ''}`);
    shutdown(code ?? 1);
  });
  return child;
}

function shutdown(code = 0): void {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of spawned) {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
    }
  }
  setTimeout(() => process.exit(code), 300).unref();
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

async function ensureGo(): Promise<string> {
  const preferredUrl = `http://127.0.0.1:${PREFERRED_GO_PORT}`;
  const existingHealth = await jsonGet(`${preferredUrl}/health`);
  if (isGoHealthResponse(existingHealth)) {
    log(`go    ${preferredUrl}/health  (already running)`);
    return preferredUrl;
  }

  const compiledBinary = join(ROOT, 'bin', 'gateway-server');
  const goBin = Bun.which('go');

  if (!existsSync(compiledBinary) && !goBin) {
    log('go    toolchain/binary absent; Hono Appwrite SDK gateway handles all API routes');
    return '';
  }

  const goPort = await pickFreePort([PREFERRED_GO_PORT, 8081, 8082, 8090]);
  if (!goPort) {
    log('go    no free Go port found; falling back to Hono Appwrite SDK gateway');
    return '';
  }

  const activeGoUrl = `http://127.0.0.1:${goPort}`;
  if (existsSync(compiledBinary)) {
    spawnLogged('go   ', compiledBinary, [], { ...process.env, PORT: String(goPort) }, ROOT);
  } else {
    const goDir = join(ROOT, 'go');
    spawnLogged('go   ', 'go', ['run', './cmd/server'], { ...process.env, PORT: String(goPort) }, goDir);
  }

  await waitFor('go', `${activeGoUrl}/health`, isGoHealthResponse, 20_000);
  log(`go    ${activeGoUrl}/health`);
  return activeGoUrl;
}

async function ensureHono(goUrl: string): Promise<void> {
  const health = await jsonGet(`${HONO_URL}/api/health`);
  if (health.ok && health.body.includes('lxvos-host-ssr')) {
    log(`hono  ${HONO_URL}/api/health  (already running)`);
    return;
  }
  if (!(await isPortFree(HONO_PORT))) {
    throw new Error(`:${HONO_PORT} is occupied by something that is not Hono. Free it or set HONO_PORT.`);
  }
  spawnLogged('hono ', 'bun', ['run', 'src/server.hono.ts'], {
    ...process.env,
    PORT: String(HONO_PORT),
    GO_BACKEND_URL: goUrl,
  });
  await waitFor(
    'hono',
    `${HONO_URL}/api/health`,
    ({ ok, body }) => ok && body.includes('lxvos-host-ssr'),
    20_000,
  );
  log(`hono  ${HONO_URL}/api/health`);
}

async function ensureWeb(webPort: number, goUrl: string): Promise<void> {
  const origin = `http://127.0.0.1:${webPort}`;
  const page = await jsonGet(`${origin}/`);
  if (page.ok && (page.body.includes('Λ Ξ V O S') || page.body.includes('app-root'))) {
    log(`web   ${origin}/  (already running)`);
    return;
  }

  const rawNodeOptions = process.env['NODE_OPTIONS'] || '';
  const boundedNodeOptions = rawNodeOptions.includes('--max-old-space-size=')
    ? rawNodeOptions.replace(/--max-old-space-size=\d+/g, '--max-old-space-size=1536')
    : `${rawNodeOptions} --max-old-space-size=1536`.trim();

  const env = {
    ...process.env,
    PORT: String(webPort),
    GO_BACKEND_URL: goUrl,
    HONO_GATEWAY_URL: HONO_URL,
    NODE_OPTIONS: boundedNodeOptions,
  };

  if (SSR_MODE) {
    const entry = join(ROOT, 'dist/app/server/server.mjs');
    if (!existsSync(entry)) {
      throw new Error('dist/app/server/server.mjs missing. Run `bun run build` first.');
    }
    spawnLogged('web  ', 'bun', ['run', '--bun', entry], env);
  } else {
    spawnLogged(
      'web  ',
      'bunx',
      ['ng', 'serve', '--port', String(webPort), '--host', '0.0.0.0', '--proxy-config', 'proxy.conf.json'],
      env,
    );
  }

  await waitFor(
    'web',
    `${origin}/`,
    ({ ok, body }) =>
      ok && (body.includes('Λ Ξ V O S') || body.includes('app-root') || body.includes('<html')),
    120_000,
  );
  log(`web   ${origin}/`);
}

const webPort = await pickWebPort(WEB_PORT_PREFERRED);
const activeGoUrl = await ensureGo();
await ensureHono(activeGoUrl);
await ensureWeb(webPort, activeGoUrl);

const ready = `http://127.0.0.1:${webPort}/`;
log(`ready ${ready}`);
log(
  `      gateway ${HONO_URL}/api/health${activeGoUrl ? `  go ${activeGoUrl}/health` : '  (Appwrite TS fallback active)'}`,
);

if (spawned.length === 0) {
  await new Promise<void>((resolve) => {
    const stop = () => resolve();
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  });
  process.exit(0);
}

await new Promise<void>(() => {
  /* keep parent alive while children run */
});
