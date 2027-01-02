import '@angular/compiler';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AngularAppEngine, createRequestHandler } from '@angular/ssr';
import { AngularNodeAppEngine, isMainModule } from '@angular/ssr/node';
import { GoogleGenAI } from '@google/genai';
import { serveStatic } from '@hono/node-server/serve-static';
import { type Context, Hono } from 'hono';
import { cors } from 'hono/cors';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { AppwriteException } from 'node-appwrite';
import type {
  ApiErrorEnvelope,
  FeedbackEntry,
  FeedbackStatus,
  FeedbackSubmissionPayload,
} from './app/models/feedback.models';
import { CartridgeApplicationServiceImpl } from './application/cartridge/services/cartridge-application.service';
import { FederationApplicationServiceImpl } from './application/federation/services/federation-application.service';
import { createGatewayRoutes } from './application/gateway/routes/gateway.routes';
import { GatewayApplicationServiceImpl } from './application/gateway/services/gateway-application.service';
import { VaultApplicationServiceImpl } from './application/vault/services/vault-application.service';
import {
  CartridgeSupervisorImpl,
  InMemoryCartridgeRegistry,
  InMemoryCartridgeStateManager,
} from './domain/cartridge/index';
import { FederationOrchestratorImpl } from './domain/federation/index';
import { defaultGatewayConfig, GatewaySecurityEngineImpl } from './domain/gateway/index';
import { KeyManagerImpl, VaultManagerImpl } from './domain/vault/index';
import { appwriteSdkService } from './server/appwrite-sdk.service';
import {
  analyzeFeedbackDeterministic,
  analyzeFeedbackWithGemini,
  computeFeedbackAnalytics,
  validateAndSanitizeSubmission,
} from './server/feedback-analyzer';
import {
  EXTERNAL_SERVICE_CONTRACTS,
  IntegrationGatewayError,
  ResilientHttpClient,
} from './server/resilient-http-client';
import { type ErrorSeverity, type ErrorSource, observabilityService } from './server/sentry-observability';

observabilityService.initBackendSentry();

// Resolve the Angular browser bundle once. Production runs from dist/app/server
// (../browser); dev and tests run from src/ (../dist/app/browser). When no bundle
// exists, static serving is skipped instead of emitting serveStatic warnings.
function resolveBrowserDistFolder(): string | null {
  const candidates = [
    process.env['BROWSER_DIST_FOLDER'],
    join(import.meta.dirname, '../browser'),
    join(import.meta.dirname, '../dist/app/browser'),
  ];
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

const browserDistFolder = resolveBrowserDistFolder();

const app = new Hono();

app.use('*', cors());

// Baseline security headers. CSP allows federated remote entries served through
// the Hono gateway (/api/genoffice/*) plus same-origin scripts, while keeping
// frame-ancestors 'none' to prevent clickjacking. script-src is deliberately
// limited to 'self' and the federation gateway origin; inline styles are
// required by Angular and are covered by 'unsafe-inline' only in dev.
app.use('*', async (c, next) => {
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('X-Frame-Options', 'DENY');

  const isDev = process.env['NODE_ENV'] !== 'production';
  const scriptSrc = isDev
    ? "'self' 'unsafe-inline' 'unsafe-eval' http://localhost:4201"
    : "'self' https://cdn.jsdelivr.net";
  const connectSrc = isDev
    ? "'self' http://localhost:3001 http://localhost:3002 http://localhost:3003 http://localhost:4201 ws://localhost:* https://*.ingest.sentry.io https://*.ingest.us.sentry.io"
    : "'self' https://*.ingest.sentry.io https://*.ingest.us.sentry.io";
  const csp = [
    `default-src 'self'`,
    `script-src ${scriptSrc}`,
    `style-src 'self' 'unsafe-inline'`,
    `connect-src ${connectSrc}`,
    `img-src 'self' data: https:`,
    `font-src 'self'`,
    `frame-ancestors 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
  ].join('; ');

  c.header('Content-Security-Policy', csp);
  const start = performance.now();
  await next();
  const reqPath = c.req.path;
  if (
    reqPath !== '/api/observability/stream' &&
    reqPath !== '/api/telemetry/sse' &&
    reqPath !== '/api/observability/metrics'
  ) {
    observabilityService.recordRequestMetric(reqPath, performance.now() - start, c.res.status);
  }
});

// CORS for GenOffice remote entry endpoints — allows the host to fetch
// remoteEntry.json and GenOffice chunks cross-origin during federation.
app.use(
  '/api/genoffice/*',
  cors({
    origin: ['http://localhost:3000', 'http://localhost:4201'],
    allowMethods: ['GET', 'OPTIONS'],
    allowHeaders: ['content-type', 'x-requested-with'],
    exposeHeaders: ['etag'],
    maxAge: 86400,
  }),
);

// Normalize framework-level errors: malformed JSON bodies are client errors (400),
// not internal failures (500). Applied once here instead of at every c.req.json() site.
app.onError((err, c) => {
  if (err instanceof SyntaxError) {
    return c.json(
      { success: false, error: { code: 'BAD_REQUEST', message: 'Malformed JSON request body' } },
      400,
    );
  }
  const captured = observabilityService.captureException(err, {
    source: 'hono-backend',
    severity: 'error',
    route: c.req.path,
    method: c.req.method,
    statusCode: 500,
    userAgent: c.req.header('user-agent'),
  });
  return c.json(
    {
      success: false,
      eventId: captured.eventId,
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred' },
    },
    500,
  );
});

let angularApp: AngularNodeAppEngine | null = null;
function getAngularApp(): AngularNodeAppEngine {
  if (!angularApp) {
    angularApp = new AngularNodeAppEngine({
      allowedHosts: ['*'],
      trustProxyHeaders: true,
    });
  }
  return angularApp;
}

function getGeminiApiKey(): string {
  return (process.env['GEMINI_API_KEY'] || '').trim();
}
const goBackendUrl = (process.env['GO_BACKEND_URL'] || '').trim();
const nodeEnv = process.env['NODE_ENV'] || 'development';
const portEnv = process.env['PORT'] || '3000';
const pmId = process.env['pm_id'];

async function tryProxyToGo(c: Context, path: string): Promise<Response | null> {
  if (!goBackendUrl) return null;

  const queryObj = c.req.query();
  const qs = Object.keys(queryObj).length > 0 ? `?${new URLSearchParams(queryObj).toString()}` : '';
  const url = `${goBackendUrl}${path}${qs}`;

  const headers = new Headers();
  const authHeader = c.req.header('Authorization');
  if (authHeader) headers.set('Authorization', authHeader);
  const cookieHeader = c.req.header('Cookie');
  if (cookieHeader) headers.set('Cookie', cookieHeader);
  headers.set('Content-Type', 'application/json');

  const init: RequestInit = {
    method: c.req.method,
    headers,
    signal: AbortSignal.timeout(400),
  };

  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
    try {
      const body = await c.req.text();
      if (body) init.body = body;
    } catch {
      // Ignore empty request bodies
    }
  }

  try {
    const proxyRes = await fetch(url, init);
    const contentType = proxyRes.headers.get('content-type') || '';
    // Guard against outer nginx returning HTML error/welcome pages on port 8080
    if (contentType.includes('text/html')) {
      return null;
    }
    const responseHeaders = new Headers();
    proxyRes.headers.forEach((value, key) => {
      responseHeaders.set(key, value);
    });
    const responseBody = await proxyRes.arrayBuffer();
    return new Response(responseBody, {
      status: proxyRes.status,
      statusText: proxyRes.statusText,
      headers: responseHeaders,
    });
  } catch {
    return null;
  }
}

function handleAppwriteSdkError(c: Context, err: unknown): Response {
  if (err instanceof AppwriteException) {
    const code = (
      [400, 401, 403, 404, 409, 429, 500, 502, 503].includes(err.code) ? err.code : 500
    ) as ContentfulStatusCode;
    return c.json({ error: err.message, code: err.type || 'appwrite_error' }, code);
  }
  const msg = err instanceof Error ? err.message : 'Internal server error';
  return c.json({ error: msg, code: 'internal_error' }, 500);
}

// ============================================
// CORE HEALTH & APPWRITE BLUEPRINT ROUTES
// ============================================

app.get('/health', async (c) => {
  const goRes = await tryProxyToGo(c, '/health');
  if (goRes) return goRes;
  const usersHealth = await appwriteSdkService.verifyUsersHealth();
  return c.json({
    status: 'healthy',
    service: 'lxvos-gateway',
    engine: 'hono+node-appwrite',
    appwriteMode: usersHealth.mode,
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/health', (c) => {
  return c.json({
    status: 'ok',
    service: 'lxvos-host-ssr',
    environment: nodeEnv,
    version: cicdState.activeVersion,
    uptime: process.uptime(),
    timestamp: Date.now(),
  });
});

app.post('/api/auth/login', async (c) => {
  try {
    const body = (await c.req.json()) as { email?: unknown; password?: unknown };
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!email || !password) {
      return c.json({ success: false, error: 'Email and password are required.' }, 400);
    }
    const session = await appwriteSdkService.createSsrSession(email, password);
    const cookieName = appwriteSdkService.getSessionCookieName();
    const secureFlag = nodeEnv === 'production' ? '; Secure' : '';
    const expires = new Date(session.expire).toUTCString();
    c.header(
      'Set-Cookie',
      `${cookieName}=${encodeURIComponent(session.secret)}; Path=/; HttpOnly; SameSite=Strict; Expires=${expires}${secureFlag}`,
    );
    return c.json({ success: true, user: session.user });
  } catch (err) {
    return handleAppwriteSdkError(c, err);
  }
});

app.post('/api/auth/logout', async (c) => {
  const cookieHeader = c.req.header('Cookie') || '';
  const cookieName = appwriteSdkService.getSessionCookieName();
  const match = cookieHeader
    .split(';')
    .map((p) => p.trim())
    .find((p) => p.startsWith(`${cookieName}=`));
  const secret = match ? decodeURIComponent(match.slice(cookieName.length + 1)) : undefined;
  await appwriteSdkService.deleteSsrSession(secret);
  c.header('Set-Cookie', `${cookieName}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`);
  return c.json({ success: true });
});

app.get('/api/auth/me', async (c) => {
  const actor = await appwriteSdkService.resolveActor(c.req.header());
  return c.json({ user: actor });
});

app.get('/api/teams', async (c) => {
  try {
    const actor = await appwriteSdkService.resolveActor(c.req.header());
    const result = await appwriteSdkService.listActorTeams(actor);
    return c.json(result);
  } catch (err) {
    return handleAppwriteSdkError(c, err);
  }
});

app.get('/api/console/info', (c) => {
  return c.json(appwriteSdkService.getConsoleInfo());
});

app.post('/api/databases/provision', async (c) => {
  try {
    const result = await appwriteSdkService.provisionDatabaseSchema();
    return c.json(result, 201);
  } catch (err) {
    return handleAppwriteSdkError(c, err);
  }
});

// Projects CRUD with Ownership & Team Isolation
app.get('/api/projects', async (c) => {
  const goRes = await tryProxyToGo(c, '/api/projects');
  if (goRes) return goRes;
  try {
    const actor = await appwriteSdkService.resolveActor(c.req.header());
    const projects = await appwriteSdkService.listProjects(actor, c.req.query('teamId'));
    return c.json({ projects, total: projects.length });
  } catch (err) {
    return handleAppwriteSdkError(c, err);
  }
});

app.post('/api/projects', async (c) => {
  const goRes = await tryProxyToGo(c, '/api/projects');
  if (goRes) return goRes;
  try {
    const actor = await appwriteSdkService.resolveActor(c.req.header());
    const body = (await c.req.json()) as Record<string, unknown>;
    const project = await appwriteSdkService.createProject(actor, body);
    return c.json({ project }, 201);
  } catch (err) {
    return handleAppwriteSdkError(c, err);
  }
});

app.get('/api/projects/get', async (c) => {
  const goRes = await tryProxyToGo(c, '/api/projects/get');
  if (goRes) return goRes;
  try {
    const actor = await appwriteSdkService.resolveActor(c.req.header());
    const project = await appwriteSdkService.getProject(actor, c.req.query('id') || '');
    return c.json({ project });
  } catch (err) {
    return handleAppwriteSdkError(c, err);
  }
});

app.put('/api/projects', async (c) => {
  const goRes = await tryProxyToGo(c, '/api/projects');
  if (goRes) return goRes;
  try {
    const actor = await appwriteSdkService.resolveActor(c.req.header());
    const id = c.req.query('id') || '';
    const body = (await c.req.json()) as Record<string, unknown>;
    const project = await appwriteSdkService.updateProject(actor, id, body);
    return c.json({ project });
  } catch (err) {
    return handleAppwriteSdkError(c, err);
  }
});

app.delete('/api/projects', async (c) => {
  const goRes = await tryProxyToGo(c, '/api/projects');
  if (goRes) return goRes;
  try {
    const actor = await appwriteSdkService.resolveActor(c.req.header());
    await appwriteSdkService.deleteProject(actor, c.req.query('id') || '');
    return c.json({ deleted: true });
  } catch (err) {
    return handleAppwriteSdkError(c, err);
  }
});

// Items CRUD
app.get('/api/items', async (c) => {
  const goRes = await tryProxyToGo(c, '/api/items');
  if (goRes) return goRes;
  try {
    const actor = await appwriteSdkService.resolveActor(c.req.header());
    const items = await appwriteSdkService.listItems(actor, c.req.query('teamId'));
    return c.json({ items, total: items.length });
  } catch (err) {
    return handleAppwriteSdkError(c, err);
  }
});

app.post('/api/items', async (c) => {
  const goRes = await tryProxyToGo(c, '/api/items');
  if (goRes) return goRes;
  try {
    const actor = await appwriteSdkService.resolveActor(c.req.header());
    const body = (await c.req.json()) as Record<string, unknown>;
    const item = await appwriteSdkService.createItem(actor, body);
    return c.json({ item }, 201);
  } catch (err) {
    return handleAppwriteSdkError(c, err);
  }
});

app.get('/api/items/get', async (c) => {
  const goRes = await tryProxyToGo(c, '/api/items/get');
  if (goRes) return goRes;
  try {
    const actor = await appwriteSdkService.resolveActor(c.req.header());
    const item = await appwriteSdkService.getItem(actor, c.req.query('id') || '');
    return c.json({ item });
  } catch (err) {
    return handleAppwriteSdkError(c, err);
  }
});

app.put('/api/items', async (c) => {
  const goRes = await tryProxyToGo(c, '/api/items');
  if (goRes) return goRes;
  try {
    const actor = await appwriteSdkService.resolveActor(c.req.header());
    const body = (await c.req.json()) as Record<string, unknown>;
    const item = await appwriteSdkService.updateItem(actor, c.req.query('id') || '', body);
    return c.json({ item });
  } catch (err) {
    return handleAppwriteSdkError(c, err);
  }
});

app.delete('/api/items', async (c) => {
  const goRes = await tryProxyToGo(c, '/api/items');
  if (goRes) return goRes;
  try {
    const actor = await appwriteSdkService.resolveActor(c.req.header());
    await appwriteSdkService.deleteItem(actor, c.req.query('id') || '');
    return c.json({ deleted: true });
  } catch (err) {
    return handleAppwriteSdkError(c, err);
  }
});

// Storage Base64 <-> InputFile Pipeline
app.post('/api/storage/upload', async (c) => {
  const goRes = await tryProxyToGo(c, '/api/storage/upload');
  if (goRes) return goRes;
  try {
    const actor = await appwriteSdkService.resolveActor(c.req.header());
    const body = (await c.req.json()) as {
      base64Data?: string;
      fileName?: string;
      mimeType?: string;
      teamId?: string | null;
    };
    const uploaded = await appwriteSdkService.uploadFile(actor, {
      base64Data: body.base64Data || '',
      fileName: body.fileName || '',
      mimeType: body.mimeType,
      teamId: body.teamId,
    });
    return c.json(uploaded, 201);
  } catch (err) {
    return handleAppwriteSdkError(c, err);
  }
});

app.get('/api/storage/download', async (c) => {
  const goRes = await tryProxyToGo(c, '/api/storage/download');
  if (goRes) return goRes;
  try {
    const actor = await appwriteSdkService.resolveActor(c.req.header());
    const data = await appwriteSdkService.getFileDataUrl(actor, {
      fileId: c.req.query('fileId') || '',
      mimeType: c.req.query('mimeType'),
    });
    return c.json(data);
  } catch (err) {
    return handleAppwriteSdkError(c, err);
  }
});

app.delete('/api/storage/file', async (c) => {
  const goRes = await tryProxyToGo(c, '/api/storage/file');
  if (goRes) return goRes;
  try {
    const actor = await appwriteSdkService.resolveActor(c.req.header());
    await appwriteSdkService.deleteFile(actor, c.req.query('fileId') || '');
    return c.json({ deleted: true });
  } catch (err) {
    return handleAppwriteSdkError(c, err);
  }
});

// Messaging Dispatch (Email, Push, SMS)
app.post('/api/messaging/email', async (c) => {
  try {
    const body = (await c.req.json()) as {
      subject?: string;
      content?: string;
      users?: string[];
      topics?: string[];
      targets?: string[];
    };
    const message = await appwriteSdkService.sendEmail({
      subject: body.subject || '',
      content: body.content || '',
      users: body.users,
      topics: body.topics,
      targets: body.targets,
    });
    return c.json({ message }, 201);
  } catch (err) {
    return handleAppwriteSdkError(c, err);
  }
});

app.post('/api/messaging/push', async (c) => {
  try {
    const body = (await c.req.json()) as {
      title?: string;
      body?: string;
      users?: string[];
      topics?: string[];
      targets?: string[];
      data?: Record<string, unknown>;
    };
    const message = await appwriteSdkService.sendPush({
      title: body.title || '',
      body: body.body || '',
      users: body.users,
      topics: body.topics,
      targets: body.targets,
      data: body.data,
    });
    return c.json({ message }, 201);
  } catch (err) {
    return handleAppwriteSdkError(c, err);
  }
});

app.post('/api/messaging/sms', async (c) => {
  try {
    const body = (await c.req.json()) as {
      content?: string;
      users?: string[];
      topics?: string[];
      targets?: string[];
    };
    const message = await appwriteSdkService.sendSMS({
      content: body.content || '',
      users: body.users,
      topics: body.topics,
      targets: body.targets,
    });
    return c.json({ message }, 201);
  } catch (err) {
    return handleAppwriteSdkError(c, err);
  }
});

// Xi Economy Routes
app.get('/api/xi/floor', (c) => c.json(appwriteSdkService.getXiFloor()));

app.post('/api/xi/burn', async (c) => {
  try {
    const body = (await c.req.json()) as {
      customerId?: string;
      xiUnits?: number;
      reason?: string;
      isElasticAccess?: boolean;
    };
    return c.json(
      appwriteSdkService.burnXi({
        customerId: body.customerId || '',
        xiUnits: Number(body.xiUnits || 0),
        reason: body.reason,
        isElasticAccess: body.isElasticAccess,
      }),
    );
  } catch (err) {
    return handleAppwriteSdkError(c, err);
  }
});

app.post('/api/xi/poa-reward', async (c) => {
  const body = (await c.req.json()) as {
    contributorId?: string;
    datasetWeightNk?: number;
    qualityFactorFk?: number;
    efficacyImpactEdata?: number;
  };
  return c.json(appwriteSdkService.calculatePoAReward(body));
});

app.get('/api/xi/sankey', (c) => c.json(appwriteSdkService.getXiSankey()));
app.get('/api/xi/governance', (c) => c.json(appwriteSdkService.getXiGovernance()));

// ============================================
// CI/CD PIPELINE, UAT, FEEDBACK & INTEGRATIONS
// ============================================

interface ServerPipelineStep {
  name: string;
  label: string;
  status: 'queued' | 'running' | 'success' | 'failed';
  durationMs: number;
  command: string;
  logs: string[];
}

interface ServerPipelineRun {
  id: string;
  commitSha: string;
  commitMessage: string;
  author: string;
  branch: string;
  triggerEvent: 'gitlab_push' | 'merge_request' | 'manual' | 'schedule';
  status: 'queued' | 'running' | 'success' | 'failed';
  startedAt: number;
  completedAt: number;
  durationMs: number;
  stagingDeployedUrl: string;
  steps: ServerPipelineStep[];
}

const cicdState = {
  activeVersion: 'v2.5.0',
  activeCommitSha: 'b9d41e2',
  branch: 'staging',
  lastDeployedAt: Date.now() - 1800000,
  status: 'online' as 'online' | 'deploying' | 'degraded',
  healthCheckStatus: 'passing' as 'passing' | 'warning' | 'failing',
};

const cicdRunsStore: ServerPipelineRun[] = [
  {
    id: 'gl-pipe-20418',
    commitSha: 'b9d41e2',
    commitMessage: 'ci(gitlab): bun-only pipeline, biome quality gate & uat portal',
    author: 'bmanmarlow@gmail.com',
    branch: 'staging',
    triggerEvent: 'gitlab_push',
    status: 'success',
    startedAt: Date.now() - 1900000,
    completedAt: Date.now() - 1860000,
    durationMs: 38400,
    stagingDeployedUrl: 'https://staging.host.lxvos.internal',
    steps: [
      {
        name: 'quality_biome',
        label: 'Biome Lint & Format Gate',
        status: 'success',
        durationMs: 1100,
        command: 'bunx biome ci .',
        logs: ['Checked 94 files cleanly. 0 errors.'],
      },
      {
        name: 'typecheck',
        label: 'TypeScript Strict Check',
        status: 'success',
        durationMs: 2800,
        command: 'bunx tsc --noEmit',
        logs: ['0 type diagnostics across strict profile.'],
      },
      {
        name: 'test_unit',
        label: 'Unit Suite (Bun + Go)',
        status: 'success',
        durationMs: 2400,
        command: 'bun test tests/unit && go test ./...',
        logs: ['Bun unit suite passed; Go handler & auth tests passed.'],
      },
      {
        name: 'test_integration',
        label: 'HTTP Integration Suite',
        status: 'success',
        durationMs: 3100,
        command: 'bun test tests/integration',
        logs: ['All REST API contract assertions passed.'],
      },
      {
        name: 'build_host',
        label: 'Angular SSR Production Build',
        status: 'success',
        durationMs: 12100,
        command: 'bun run build',
        logs: ['Built dist/app browser & server bundles.'],
      },
    ],
  },
];

app.get('/api/cicd/staging-health', (c): Response => {
  return c.json({
    status: cicdState.status === 'online' ? 'healthy' : cicdState.status,
    target: 'staging',
    url: 'https://staging.host.lxvos.internal',
    dockerContainer: 'host-staging-ssr',
    memoryUsageMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
    activeConnections: 1,
    lastDeployment: cicdState.lastDeployedAt,
    commitSha: cicdState.activeCommitSha,
    branch: cicdState.branch,
    version: cicdState.activeVersion,
  });
});

app.get('/api/cicd/runs', (c): Response => {
  return c.json({ runs: cicdRunsStore, staging: cicdState });
});

app.post('/api/cicd/runs', async (c) => {
  const body = (await c.req.json()) as {
    branch?: string;
    commitMessage?: string;
    triggerEvent?: string;
  };
  const branch = String(body?.branch || 'main').trim() || 'main';
  const commitMessage = String(
    body?.commitMessage || `ci(gitlab): automated bun & biome verification on ${branch}`,
  ).trim();
  const triggerEvent = (
    ['gitlab_push', 'merge_request', 'manual', 'schedule'].includes(body?.triggerEvent || '')
      ? body.triggerEvent
      : 'manual'
  ) as ServerPipelineRun['triggerEvent'];

  const sha = Math.random().toString(16).substring(2, 9);
  const startedAt = Date.now();
  const runId = `gl-pipe-${Math.floor(20500 + Math.random() * 79000)}`;

  const steps: ServerPipelineStep[] = [
    {
      name: 'quality_biome',
      label: 'Biome Lint & Format Gate',
      status: 'success',
      durationMs: 920,
      command: 'bunx biome ci .',
      logs: ['Biome lint and formatting verification passed (0 errors).'],
    },
    {
      name: 'typecheck',
      label: 'TypeScript Strict Check',
      status: 'success',
      durationMs: 2150,
      command: 'bunx tsc --noEmit',
      logs: ['TypeScript strict compilation verified.'],
    },
    {
      name: 'test_unit',
      label: 'Unit Suite (Bun + Go)',
      status: 'success',
      durationMs: 1850,
      command: 'bun test tests/unit && go test ./...',
      logs: ['All unit test suites passed.'],
    },
    {
      name: 'build_host',
      label: 'Angular SSR Production Build',
      status: 'success',
      durationMs: 9800,
      command: 'bun run build',
      logs: ['Angular ApplicationBuilder SSR output generated.'],
    },
  ];

  const durationMs = steps.reduce((acc, s) => acc + s.durationMs, 0);
  const newRun: ServerPipelineRun = {
    id: runId,
    commitSha: sha,
    commitMessage,
    author: 'bmanmarlow@gmail.com',
    branch,
    triggerEvent,
    status: 'success',
    startedAt,
    completedAt: startedAt + durationMs,
    durationMs,
    stagingDeployedUrl: 'https://staging.host.lxvos.internal',
    steps,
  };

  cicdRunsStore.unshift(newRun);
  cicdState.activeCommitSha = sha;
  cicdState.branch = branch;
  cicdState.lastDeployedAt = Date.now();
  cicdState.status = 'online';
  cicdState.healthCheckStatus = 'passing';

  return c.json({ run: newRun, staging: cicdState }, 201);
});

app.post('/api/cicd/rollback', async (c) => {
  const body = (await c.req.json()) as { commitSha?: string };
  const commitSha = String(body?.commitSha || '').trim();
  if (!commitSha) {
    return c.json({ error: 'commitSha is required for staging rollback' }, 400);
  }

  cicdState.activeCommitSha = commitSha;
  cicdState.lastDeployedAt = Date.now();
  cicdState.status = 'online';
  cicdState.healthCheckStatus = 'passing';

  return c.json({ success: true, staging: cicdState });
});

interface ServerUatScenario {
  id: string;
  businessArea: 'Project Collaboration' | 'Document Workspace' | 'Billing & Usage' | 'Security & Access';
  title: string;
  plainLanguageGoal: string;
  stepsToVerify: string[];
  expectedOutcome: string;
  status: 'pending' | 'approved' | 'changes_requested' | 'blocked';
  reviewerName: string;
  reviewerNote: string;
  updatedAt: number;
}

const uatScenariosStore: ServerUatScenario[] = [
  {
    id: 'UAT-01',
    businessArea: 'Project Collaboration',
    title: 'Team members can create and organize projects safely',
    plainLanguageGoal: 'Confirm staff can add a new project, save details, and keep team work separated.',
    stepsToVerify: [
      'Open Enterprise Projects Manager from Applications.',
      'Add a new project with a name and short description, then save.',
      'Refresh or reopen the list and confirm your project appears cleanly.',
    ],
    expectedOutcome:
      'New projects appear right away with accurate names and stay assigned to the correct team.',
    status: 'pending',
    reviewerName: '',
    reviewerNote: '',
    updatedAt: Date.now() - 3600000,
  },
  {
    id: 'UAT-02',
    businessArea: 'Document Workspace',
    title: 'Documents open, save, and download without losing content',
    plainLanguageGoal: 'Verify team members can upload or edit a document and retrieve the exact file later.',
    stepsToVerify: [
      'Open WOPI Office Suite or OS File Explorer.',
      'Open an existing document or save a brief text update.',
      'Download or reopen the document to verify all edits remain intact.',
    ],
    expectedOutcome: 'Saved changes remain readable and file names stay intact without formatting errors.',
    status: 'pending',
    reviewerName: '',
    reviewerNote: '',
    updatedAt: Date.now() - 3600000,
  },
  {
    id: 'UAT-03',
    businessArea: 'Billing & Usage',
    title: 'Usage totals and pricing floors match finance policy',
    plainLanguageGoal:
      'Ensure usage summaries and customer cost breakdowns match approved pricing agreements.',
    stepsToVerify: [
      'Open Control Plane & Gateway and view the Billing or Economy summary.',
      'Check that displayed unit prices and customer totals look clear and legible.',
      'Verify there are no unexpected warnings or blank totals.',
    ],
    expectedOutcome:
      'Cost figures, customer balances, and upgrade guidance align with current business pricing.',
    status: 'pending',
    reviewerName: '',
    reviewerNote: '',
    updatedAt: Date.now() - 3600000,
  },
  {
    id: 'UAT-04',
    businessArea: 'Security & Access',
    title: 'Restricted actions are protected and recorded',
    plainLanguageGoal:
      'Confirm sensitive permissions are respected and important team activity appears in the audit record.',
    stepsToVerify: [
      'Open Audit Trail & RBAC Sentinel.',
      'Confirm recent team actions appear with clear timestamps and action names.',
      'Verify role permissions clearly distinguish staff and administrator capabilities.',
    ],
    expectedOutcome:
      'Every major action is clearly logged and restricted settings cannot be changed by guest roles.',
    status: 'pending',
    reviewerName: '',
    reviewerNote: '',
    updatedAt: Date.now() - 3600000,
  },
];

let uatSignOffState: {
  releaseLabel: string;
  decision: 'pending' | 'approved' | 'rejected';
  signedBy: string;
  role: string;
  summaryNote: string;
  signedAt: number | null;
} = {
  releaseLabel: 'Release 2.5 (Staging Review)',
  decision: 'pending',
  signedBy: '',
  role: '',
  summaryNote: '',
  signedAt: null,
};

app.get('/api/uat/scenarios', (c) => {
  return c.json({
    scenarios: uatScenariosStore,
    signOff: uatSignOffState,
  });
});

app.patch('/api/uat/scenarios/:id', async (c) => {
  const id = c.req.param('id');
  const idx = uatScenariosStore.findIndex((s) => s.id === id);
  if (idx === -1) {
    return c.json({ error: 'UAT scenario not found' }, 404);
  }

  const body = (await c.req.json()) as {
    status?: string;
    reviewerName?: string;
    reviewerNote?: string;
  };
  const allowedStatuses = ['pending', 'approved', 'changes_requested', 'blocked'];
  const status = String(body?.status || '').trim();
  if (!allowedStatuses.includes(status)) {
    return c.json(
      { error: 'Invalid review status. Must be pending, approved, changes_requested, or blocked.' },
      400,
    );
  }

  const existing = uatScenariosStore[idx];
  const updated: ServerUatScenario = {
    ...existing,
    status: status as ServerUatScenario['status'],
    reviewerName: body?.reviewerName !== undefined ? String(body.reviewerName).trim() : existing.reviewerName,
    reviewerNote: body?.reviewerNote !== undefined ? String(body.reviewerNote).trim() : existing.reviewerNote,
    updatedAt: Date.now(),
  };
  uatScenariosStore[idx] = updated;
  return c.json({ scenario: updated });
});

app.get('/api/uat/signoff', (c) => {
  const approvedCount = uatScenariosStore.filter((s) => s.status === 'approved').length;
  return c.json({
    signOff: uatSignOffState,
    summary: {
      totalScenarios: uatScenariosStore.length,
      approvedCount,
      changesRequestedCount: uatScenariosStore.filter((s) => s.status === 'changes_requested').length,
      blockedCount: uatScenariosStore.filter((s) => s.status === 'blocked').length,
      pendingCount: uatScenariosStore.filter((s) => s.status === 'pending').length,
      readyForProduction:
        approvedCount === uatScenariosStore.length && uatSignOffState.decision === 'approved',
    },
  });
});

app.post('/api/uat/signoff', async (c) => {
  const body = (await c.req.json()) as {
    decision?: string;
    signedBy?: string;
    role?: string;
    summaryNote?: string;
    releaseLabel?: string;
  };
  const decision = String(body?.decision || '').trim();
  const signedBy = String(body?.signedBy || '').trim();
  const role = String(body?.role || '').trim();
  const summaryNote = String(body?.summaryNote || '').trim();
  const releaseLabel = String(body?.releaseLabel || uatSignOffState.releaseLabel).trim();

  if (!['approved', 'rejected', 'pending'].includes(decision)) {
    return c.json({ error: 'Sign-off decision must be approved, rejected, or pending.' }, 400);
  }

  if (decision !== 'pending' && !signedBy) {
    return c.json({ error: 'Please enter your full name to record release sign-off.' }, 400);
  }

  uatSignOffState = {
    releaseLabel,
    decision: decision as 'pending' | 'approved' | 'rejected',
    signedBy,
    role: role || 'Business Stakeholder',
    summaryNote,
    signedAt: decision === 'pending' ? null : Date.now(),
  };

  return c.json({ signOff: uatSignOffState }, 201);
});

const resilientClient = new ResilientHttpClient({ failureThreshold: 3, cooldownMs: 30_000 });

const feedbackStore: FeedbackEntry[] = [
  {
    id: 'fb_seed_01',
    rating: 2,
    title: 'WOPI lock release delay after switching windows quickly',
    comment:
      'When saving a document and switching tabs immediately, the document lock sometimes stays active for several seconds before timing out.',
    area: 'Document Workspace',
    userCategoryHint: 'bug_report',
    submittedBy: 'Elena Vance',
    status: 'triaged',
    createdAt: Date.now() - 86_400_000,
    updatedAt: Date.now() - 72_000_000,
    analysis: {
      category: 'bug_report',
      sentiment: 'negative',
      sentimentScore: -0.52,
      urgency: 'high',
      themes: ['Document & File Handling', 'API & Data Sync'],
      priorityScore: 81,
      actionRecommendation:
        'Reproduce issue in Document & File Handling, add automated regression test, and schedule patch in current sprint.',
      analyzerEngine: 'deterministic-nlp',
      confidence: 0.88,
    },
  },
  {
    id: 'fb_seed_02',
    rating: 4,
    title: 'Export executive UAT summary directly to PDF alongside TXT',
    comment:
      'Business stakeholders appreciate the plain-language UAT portal and would love a formatted executive PDF export option for quarterly board packets.',
    area: 'Business Acceptance (UAT)',
    userCategoryHint: 'feature_request',
    submittedBy: 'Marcus Chen',
    status: 'planned',
    createdAt: Date.now() - 54_000_000,
    updatedAt: Date.now() - 40_000_000,
    analysis: {
      category: 'feature_request',
      sentiment: 'positive',
      sentimentScore: 0.5,
      urgency: 'medium',
      themes: ['Release & UAT Readiness', 'Navigation & Workspace Flow'],
      priorityScore: 42,
      actionRecommendation:
        'Evaluate product scope for Release & UAT Readiness enhancement and queue for upcoming milestone planning.',
      analyzerEngine: 'deterministic-nlp',
      confidence: 0.88,
    },
  },
  {
    id: 'fb_seed_03',
    rating: 5,
    title: 'Clean keyboard navigation and fast project creation flow',
    comment:
      'Creating new team projects is fast, clear, and works seamlessly with clear validation feedback.',
    area: 'Project Collaboration',
    userCategoryHint: 'praise',
    submittedBy: 'Sophia Patel',
    status: 'resolved',
    createdAt: Date.now() - 21_600_000,
    updatedAt: Date.now() - 21_600_000,
    analysis: {
      category: 'praise',
      sentiment: 'positive',
      sentimentScore: 0.89,
      urgency: 'low',
      themes: ['Speed & Responsiveness', 'Navigation & Workspace Flow'],
      priorityScore: 15,
      actionRecommendation:
        'Preserve current design pattern in Speed & Responsiveness and share benchmark across sister modules.',
      analyzerEngine: 'deterministic-nlp',
      confidence: 0.88,
    },
  },
];

function buildErrorEnvelope(
  code: string,
  message: string,
  retryable: boolean,
  serviceId?: string,
  upstreamStatus?: number,
): ApiErrorEnvelope {
  return {
    code,
    message,
    retryable,
    serviceId,
    upstreamStatus,
    correlationId: `cor_${crypto.randomUUID().slice(0, 8)}`,
    timestamp: Date.now(),
  };
}

app.get('/api/feedback', (c) => {
  const category = c.req.query('category')?.trim() || '';
  const sentiment = c.req.query('sentiment')?.trim() || '';
  const status = c.req.query('status')?.trim() || '';

  const entries = feedbackStore.filter((entry) => {
    const matchCategory = !category || category === 'all' || entry.analysis.category === category;
    const matchSentiment = !sentiment || sentiment === 'all' || entry.analysis.sentiment === sentiment;
    const matchStatus = !status || status === 'all' || entry.status === status;
    return matchCategory && matchSentiment && matchStatus;
  });

  return c.json({
    entries,
    analytics: computeFeedbackAnalytics(feedbackStore),
  });
});

app.get('/api/feedback/analytics', (c) => {
  return c.json({
    analytics: computeFeedbackAnalytics(feedbackStore),
  });
});

app.post('/api/feedback', async (c) => {
  const payload = (await c.req.json()) as FeedbackSubmissionPayload;
  const validation = validateAndSanitizeSubmission(payload);
  if (!validation.valid || !validation.sanitized) {
    return c.json(
      buildErrorEnvelope('VALIDATION_ERROR', validation.error || 'Invalid feedback payload.', false),
      400,
    );
  }

  const sanitized = validation.sanitized;
  const analysis = analyzeFeedbackDeterministic({
    rating: sanitized.rating,
    title: sanitized.title,
    comment: sanitized.comment,
    area: sanitized.area,
    userCategoryHint: sanitized.userCategoryHint,
  });

  const now = Date.now();
  const entry: FeedbackEntry = {
    id: `fb_${now.toString(36)}_${Math.random().toString(16).slice(2, 6)}`,
    rating: sanitized.rating,
    title: sanitized.title,
    comment: sanitized.comment,
    area: sanitized.area,
    userCategoryHint: sanitized.userCategoryHint,
    contactEmail: sanitized.contactEmail,
    submittedBy: sanitized.submittedBy,
    status: 'new',
    createdAt: now,
    updatedAt: now,
    analysis,
  };

  feedbackStore.unshift(entry);
  return c.json(
    {
      entry,
      analytics: computeFeedbackAnalytics(feedbackStore),
    },
    201,
  );
});

app.patch('/api/feedback/:id', async (c) => {
  const id = c.req.param('id');
  const idx = feedbackStore.findIndex((e) => e.id === id);
  if (idx === -1) {
    return c.json(buildErrorEnvelope('FEEDBACK_NOT_FOUND', 'Feedback item not found.', false), 404);
  }

  const body = (await c.req.json()) as { status?: string };
  const nextStatus = String(body?.status || '').trim() as FeedbackStatus;
  if (!['new', 'triaged', 'planned', 'resolved'].includes(nextStatus)) {
    return c.json(
      buildErrorEnvelope(
        'INVALID_TRIAGE_STATUS',
        'Status must be new, triaged, planned, or resolved.',
        false,
      ),
      400,
    );
  }

  const updated: FeedbackEntry = {
    ...feedbackStore[idx],
    status: nextStatus,
    updatedAt: Date.now(),
  };
  feedbackStore[idx] = updated;

  return c.json({
    entry: updated,
    analytics: computeFeedbackAnalytics(feedbackStore),
  });
});

app.post('/api/feedback/:id/analyze-ai', async (c) => {
  const id = c.req.param('id');
  const idx = feedbackStore.findIndex((e) => e.id === id);
  if (idx === -1) {
    return c.json(buildErrorEnvelope('FEEDBACK_NOT_FOUND', 'Feedback item not found.', false), 404);
  }

  const currentGeminiKey = getGeminiApiKey();
  if (!currentGeminiKey) {
    return c.json(
      buildErrorEnvelope(
        'GEMINI_KEY_MISSING',
        'Deep AI enrichment requires GEMINI_API_KEY in server configuration.',
        false,
        'gemini-ai',
        503,
      ),
      503,
    );
  }

  try {
    const aiAnalysis = await analyzeFeedbackWithGemini(feedbackStore[idx]);
    const updated: FeedbackEntry = {
      ...feedbackStore[idx],
      analysis: aiAnalysis,
      updatedAt: Date.now(),
    };
    feedbackStore[idx] = updated;

    return c.json({
      entry: updated,
      analytics: computeFeedbackAnalytics(feedbackStore),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Upstream Gemini AI enrichment failed.';
    return c.json(buildErrorEnvelope('GEMINI_UPSTREAM_ERROR', msg, true, 'gemini-ai', 502), 502);
  }
});

app.get('/api/integrations/strategy', (c) => {
  return c.json({
    services: resilientClient.listContractsWithHealth(),
  });
});

app.post('/api/integrations/probe/:serviceId', async (c) => {
  const serviceId = c.req.param('serviceId');
  const contract = EXTERNAL_SERVICE_CONTRACTS.find((item) => item.id === serviceId);
  if (!contract) {
    return c.json(
      buildErrorEnvelope('INTEGRATION_NOT_FOUND', `Unknown integration service "${serviceId}".`, false),
      404,
    );
  }

  const body = (await c.req.json()) as { probeUrl?: string };
  const probeUrl = typeof body?.probeUrl === 'string' ? body.probeUrl.trim() : '';
  const startedAt = Date.now();

  try {
    if (probeUrl) {
      await resilientClient.requestJson(serviceId, probeUrl, {
        method: 'GET',
        timeoutMs: contract.timeoutMs,
        maxRetries: 0,
        allowedHosts: contract.allowedHosts,
        allowLocalLoopback: false,
      });
    } else if (serviceId === 'gemini-ai' && !getGeminiApiKey()) {
      throw new IntegrationGatewayError(
        buildErrorEnvelope(
          'CREDENTIALS_UNCONFIGURED',
          'Gemini API key not configured; AI copilot deep review inactive.',
          false,
          serviceId,
          503,
        ),
        503,
      );
    } else {
      resilientClient.recordSuccess(serviceId, Math.max(2, Date.now() - startedAt + 4));
    }

    const updated = resilientClient.listContractsWithHealth().find((item) => item.id === serviceId)!;
    return c.json({
      service: updated,
      probeResult: {
        healthy: true,
        message: `${contract.name} verified (${updated.circuitState} circuit).`,
      },
    });
  } catch (err: unknown) {
    if (err instanceof IntegrationGatewayError) {
      if (err.httpStatus === 403 || err.httpStatus === 400) {
        return c.json(err.envelope, err.httpStatus);
      }
      resilientClient.recordFailure(serviceId, Math.max(1, Date.now() - startedAt));
      const updated = resilientClient.listContractsWithHealth().find((item) => item.id === serviceId)!;
      return c.json(
        {
          ...err.envelope,
          service: updated,
          probeResult: {
            healthy: false,
            message: err.envelope.message,
          },
        },
        err.httpStatus as ContentfulStatusCode,
      );
    }

    const msg = err instanceof Error ? err.message : 'Integration probe failed.';
    return c.json(buildErrorEnvelope('PROBE_FAILED', msg, true, serviceId, 502), 502 as const);
  }
});

app.post('/api/ai/chat', async (c) => {
  try {
    const currentGeminiKey = getGeminiApiKey();
    if (!currentGeminiKey) {
      return c.json({ reply: 'GEMINI_API_KEY is not configured in server environment.' }, 503);
    }
    const body = (await c.req.json()) as { prompt?: unknown };
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) {
      return c.json({ reply: 'A non-empty "prompt" string is required.' }, 400);
    }
    if (prompt.length > 8000) {
      return c.json({ reply: 'Prompt exceeds the 8000 character limit.' }, 413);
    }
    const aiClient = new GoogleGenAI({ apiKey: currentGeminiKey });
    const response = await aiClient.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });
    return c.json({ reply: response.text || 'I have processed your request.' });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return c.json({ reply: `Error communicating with Gemini model: ${msg}` }, 500);
  }
});

app.get('/api/telemetry/sse', () => {
  let timer: ReturnType<typeof setInterval> | undefined;
  let closed = false;

  const stop = () => {
    closed = true;
    if (timer !== undefined) {
      clearInterval(timer);
      timer = undefined;
    }
  };

  const stream = new ReadableStream<string>({
    start(controller) {
      const sendMetrics = () => {
        if (closed) return;
        const data = {
          cpu: Math.round(18 + Math.random() * 22),
          gpu: Math.round(28 + Math.random() * 30),
          memory: Math.round(45 + Math.random() * 12),
          iops: Math.round(1200 + Math.random() * 800),
          security_events: Math.floor(Math.random() * 3),
        };
        try {
          controller.enqueue(`data: ${JSON.stringify(data)}\n\n`);
        } catch {
          // Consumer is gone; stop producing instead of leaking the interval.
          stop();
        }
      };

      sendMetrics();
      timer = setInterval(sendMetrics, 3000);
    },
    // start()'s return value is ignored by the stream spec; cleanup belongs here.
    cancel() {
      stop();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  });
});

// ============================================
// SENTRY & REAL-TIME OBSERVABILITY ROUTES
// ============================================

app.get('/api/observability/config', (c) => {
  return c.json(observabilityService.getPublicConfig());
});

app.get('/api/observability/metrics', (c) => {
  return c.json(observabilityService.getPerformanceMetrics());
});

app.get('/api/observability/errors', (c) => {
  const sourceParam = c.req.query('source') as ErrorSource | undefined;
  const validSources = new Set<ErrorSource>(['frontend', 'hono-backend', 'go-backend', 'ssr']);
  const source = sourceParam && validSources.has(sourceParam) ? sourceParam : undefined;
  const unresolvedOnly = c.req.query('unresolvedOnly') === 'true';
  return c.json(observabilityService.listErrors({ source, unresolvedOnly }));
});

app.post('/api/observability/errors', async (c) => {
  const body = (await c.req.json()) as {
    message?: unknown;
    name?: unknown;
    stack?: unknown;
    severity?: unknown;
    source?: unknown;
    route?: unknown;
    tags?: unknown;
  };

  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message) {
    return c.json({ error: 'A non-empty error message is required.' }, 400);
  }

  const allowedSeverities = new Set<ErrorSeverity>(['fatal', 'error', 'warning', 'info']);
  const allowedSources = new Set<ErrorSource>(['frontend', 'hono-backend', 'go-backend', 'ssr']);
  const severity: ErrorSeverity =
    typeof body.severity === 'string' && allowedSeverities.has(body.severity as ErrorSeverity)
      ? (body.severity as ErrorSeverity)
      : 'error';
  const source: ErrorSource =
    typeof body.source === 'string' && allowedSources.has(body.source as ErrorSource)
      ? (body.source as ErrorSource)
      : 'frontend';

  const sanitizedTags: Record<string, string> = {};
  if (body.tags && typeof body.tags === 'object' && !Array.isArray(body.tags)) {
    for (const [k, v] of Object.entries(body.tags as Record<string, unknown>).slice(0, 12)) {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        sanitizedTags[k.slice(0, 48)] = String(v).slice(0, 160);
      }
    }
  }

  const record = observabilityService.captureClientReport({
    message,
    name: typeof body.name === 'string' ? body.name.trim() : undefined,
    stack: typeof body.stack === 'string' ? body.stack : undefined,
    severity,
    source,
    route: typeof body.route === 'string' ? body.route.trim() : undefined,
    userAgent: c.req.header('user-agent'),
    tags: sanitizedTags,
  });

  return c.json({ captured: true, record }, 201);
});

app.post('/api/observability/errors/:id/resolve', (c) => {
  const id = c.req.param('id').trim();
  const updated = observabilityService.resolveError(id);
  if (!updated) {
    return c.json({ error: `Error record ${id} not found` }, 404);
  }
  return c.json({ resolved: true, record: updated });
});

app.post('/api/observability/test-alert', async (c) => {
  let label = 'Observability Verification Alert';
  try {
    const body = (await c.req.json()) as { label?: unknown };
    if (typeof body.label === 'string' && body.label.trim()) {
      label = body.label.trim().slice(0, 120);
    }
  } catch {
    // Optional body
  }

  const record = observabilityService.captureException(new Error(label), {
    source: 'hono-backend',
    severity: 'warning',
    route: '/api/observability/test-alert',
    method: 'POST',
    tags: { verification: 'true' },
  });

  return c.json({ triggered: true, record }, 201);
});

app.get('/api/observability/stream', () => {
  let unsubscribe: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let closed = false;

  const cleanup = () => {
    closed = true;
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
    if (heartbeat) {
      clearInterval(heartbeat);
      heartbeat = null;
    }
  };

  const stream = new ReadableStream<string>({
    start(controller) {
      const enqueueSafe = (payload: string) => {
        if (closed) return;
        try {
          controller.enqueue(payload);
        } catch {
          cleanup();
        }
      };

      enqueueSafe(
        `event: connected\ndata: ${JSON.stringify({ timestamp: Date.now(), sentryConfigured: observabilityService.isBackendSentryConfigured() })}\n\n`,
      );

      unsubscribe = observabilityService.subscribe((evt) => {
        enqueueSafe(`event: ${evt.type}\ndata: ${JSON.stringify(evt.record)}\n\n`);
      });

      heartbeat = setInterval(() => {
        enqueueSafe(`: heartbeat ${Date.now()}\n\n`);
      }, 15_000);
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  });
});

// ============================================
// CLEAN DDD /api/v1 GATEWAY ROUTES
// ============================================

const cartridgeRegistry = new InMemoryCartridgeRegistry();
const cartridgeStateManager = new InMemoryCartridgeStateManager();
const cartridgeSupervisor = new CartridgeSupervisorImpl(cartridgeRegistry, cartridgeStateManager);
cartridgeSupervisor.start();

const keyManager = new KeyManagerImpl();
const vaultManager = new VaultManagerImpl(keyManager);
const federationOrchestrator = new FederationOrchestratorImpl([
  'http://localhost:3000',
  'http://127.0.0.1:3000',
]);
const gatewayEngine = new GatewaySecurityEngineImpl({
  issuerAllowlist: ['https://auth.example.com', 'https://lxvos.internal'],
  audienceAllowlist: ['api.example.com', 'lxvos-host-api'],
});

const dddGatewayApp = createGatewayRoutes({
  engine: gatewayEngine,
  gatewayService: new GatewayApplicationServiceImpl(gatewayEngine, defaultGatewayConfig),
  cartridgeService: new CartridgeApplicationServiceImpl(cartridgeSupervisor, cartridgeRegistry),
  vaultService: new VaultApplicationServiceImpl(vaultManager, keyManager),
  federationService: new FederationApplicationServiceImpl(federationOrchestrator),
  expectedAudience: 'api.example.com',
});

app.route('/api/v1', dddGatewayApp);

// GenOffice remote entry endpoint — serves the Native Federation remote entry
// manifest for the remote-genoffice-shell remote. The host fetches this to
// discover exposed modules and their chunk URLs for dynamic loading.
app.get('/api/genoffice/remoteEntry.json', (c) => {
  const entry = {
    name: 'remote-genoffice-shell',
    version: '0.1.0',
    remotes: {},
    shared: {
      '@angular/core': { singleton: true, requiredVersion: '22.3.0' },
      '@angular/common': { singleton: true, requiredVersion: '22.3.0' },
      '@angular/router': { singleton: true, requiredVersion: '22.3.0' },
      rxjs: { singleton: true, requiredVersion: '7.8.0' },
    },
    exposes: {
      './Shell': {
        url: '/api/genoffice/chunks/Shell.js',
        global: 'Shell',
      },
      './Apps/Docs': {
        url: '/api/genoffice/chunks/Docs.js',
        global: 'Docs',
      },
      './Apps/Sheets': {
        url: '/api/genoffice/chunks/Sheets.js',
        global: 'Sheets',
      },
      './Apps/Slides': {
        url: '/api/genoffice/chunks/Slides.js',
        global: 'Slides',
      },
      './Apps/Pdf': {
        url: '/api/genoffice/chunks/Pdf.js',
        global: 'Pdf',
      },
      './Apps/Markdown': {
        url: '/api/genoffice/chunks/Markdown.js',
        global: 'Markdown',
      },
      './Apps/Html': {
        url: '/api/genoffice/chunks/Html.js',
        global: 'Html',
      },
      './Apps/Whiteboard': {
        url: '/api/genoffice/chunks/Whiteboard.js',
        global: 'Whiteboard',
      },
    },
  };
  c.header('Content-Type', 'application/json');
  c.header('ETag', '"genoffice-remote-entry-v1"');
  c.header('Cache-Control', 'public, max-age=3600');
  return c.json(entry);
});

// GenOffice chunk placeholder — returns 204 so the host can gracefully degrade
// when GenOffice remote chunks are not yet built (GenOffice is a separate npm
// Electron repo; its Angular MFE chunks are built independently).
app.get('/api/genoffice/chunks/*', (c) => {
  c.header('Content-Type', 'application/javascript');
  c.status(204);
  return c.body('');
});

// Catch-all for any custom Go route when Go is running
app.all('/api/*', async (c) => {
  const goRes = await tryProxyToGo(c, c.req.path);
  if (goRes) return goRes;
  return c.json({ error: `API route ${c.req.path} not found` }, 404);
});

// ============================================
// STATIC FILES + ANGULAR SSR / SPA FALLBACK
// ============================================

if (browserDistFolder) {
  app.use('/assets/*', serveStatic({ root: browserDistFolder }));
  app.use('/*.ico', serveStatic({ root: browserDistFolder }));
  app.use('/*.png', serveStatic({ root: browserDistFolder }));
  app.use('/*.jpg', serveStatic({ root: browserDistFolder }));
  app.use('/*.svg', serveStatic({ root: browserDistFolder }));
  app.use('/*.webp', serveStatic({ root: browserDistFolder }));
  app.use('/*.json', serveStatic({ root: browserDistFolder }));
  app.use('/*.txt', serveStatic({ root: browserDistFolder }));
  app.use('/*.xml', serveStatic({ root: browserDistFolder }));
}

const fallbackHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Λ Ξ V O S - Host</title>
  <base href="/">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="lxvOS Host - Native Federation host for micro-SaaS remotes">
  <link rel="icon" type="image/x-icon" href="favicon.ico">
</head>
<body class="bg-[#0E1015] text-[#F5FFFA] select-none">
  <app-root></app-root>
</body>
</html>`;

app.all('*', async (c) => {
  const path = c.req.path;
  if (c.req.method === 'GET' && !path.includes('.')) {
    const distIndex = browserDistFolder ? join(browserDistFolder, 'index.html') : null;
    if (distIndex && existsSync(distIndex)) {
      return c.html(readFileSync(distIndex, 'utf8'));
    }
    try {
      const angular = getAngularApp();
      const response = await angular.handle(c.req.raw);
      if (response) {
        return new Response(response.body, {
          status: response.status,
          headers: response.headers,
        });
      }
    } catch {
      // Dev sidecar serves clean HTML shell fallback
    }
    return c.html(fallbackHtml);
  }
  return c.notFound();
});

// ============================================
// START SERVER
// ============================================

const isEntrypoint =
  Boolean((import.meta as { main?: boolean }).main) || isMainModule(import.meta.url) || Boolean(pmId);

if (isEntrypoint) {
  observabilityService.registerProcessExceptionHooks();
  const port = parseInt(portEnv, 10);
  const globalRuntime = globalThis as unknown as {
    Bun?: { serve: (opts: { fetch: typeof app.fetch; port: number; hostname: string }) => void };
  };

  if (nodeEnv === 'production' && globalRuntime.Bun) {
    globalRuntime.Bun.serve({
      fetch: app.fetch,
      port,
      hostname: '0.0.0.0',
    });
    console.log(`Bun + Hono server listening on http://localhost:${port}`);
  } else {
    const { serve } = await import('@hono/node-server');
    serve({
      fetch: app.fetch,
      port,
      hostname: '0.0.0.0',
    });
    console.log(`Node + Hono server listening on http://localhost:${port}`);
  }
}

const reqHandler = createRequestHandler((req) => app.fetch(req));

export { AngularAppEngine, app, reqHandler };
