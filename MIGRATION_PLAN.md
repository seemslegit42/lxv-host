# Express → Bun + Hono Migration Plan

> **Status: executed.** The Express gateway was replaced by `src/server.hono.ts`, now the Angular SSR server entry in `angular.json` (commit `62083ab`). The sections below are kept as the historical migration record.

## Current Architecture
- **Angular 22 SSR** served through the Hono gateway (`src/server.hono.ts`)
- **`src/server.hono.ts`** — Hono gateway (dev sidecar :4201; SSR entry) that:
  - Proxies `/api/*` and `/health` → Go backend (`GO_BACKEND_URL`, default `http://127.0.0.1:8080`), falling back to in-process `node-appwrite`
  - Serves Angular static files from `dist/app/browser` and falls back to Angular SSR
  - Hosts the AI chat, Polar billing, Ξ economy, feedback, UAT, CI/CD and telemetry routes
- **`src/server.ts` (Express gateway)** — removed

## Target Architecture
- **Bun + Hono** as the API gateway
- **Angular SSR** handled via Hono's Node.js adapter (`@hono/node-server`)
- Keep Go Gin backend unchanged on port 8080
- Caddy still reverse-proxies `:3000` → SSR (now Hono) and `:3000/api` → Go (or keep proxy in Hono)

---

## Migration Steps

### 1. Add Dependencies
```bash
bun add hono @hono/node-server
bun remove express cors @types/express
```

### 2. Create Hono Server (`src/server.hono.ts`)
- Port all Express routes to Hono handlers
- Use Hono's built-in `cors()` middleware
- Proxy `/api/*` to Go backend using `fetch` (Bun native)
- Serve static files from `dist/browser` via `serveStatic`
- Mount Angular SSR handler for non-API routes

### 3. Update Angular SSR Config
- Change `angular.json` SSR entry from `src/server.ts` → `src/server.hono.ts`
- Update `package.json` scripts:
  - `serve:ssr:app` → `bun run --bun dist/app/server/server.mjs` (stays same, output path unchanged)
  - `dev` / `start` → `cross-env PORT=3000 bun run src/server.hono.ts` (for dev)

### 4. Route Mapping (Express → Hono)

| Express Route | Method | Hono Handler | Notes |
|---------------|--------|--------------|-------|
| `/api/health` | GET | `app.get('/api/health', ...)` | Public |
| `/api/cicd/staging-health` | GET | `app.get('/api/cicd/staging-health', ...)` | Public |
| `/api/cicd/runs` | GET/POST | `app.get/post('/api/cicd/runs', ...)` | Public |
| `/api/cicd/rollback` | POST | `app.post('/api/cicd/rollback', ...)` | Public |
| `/api/uat/scenarios` | GET | `app.get('/api/uat/scenarios', ...)` | Public |
| `/api/uat/scenarios/:id` | PATCH | `app.patch('/api/uat/scenarios/:id', ...)` | Public |
| `/api/uat/signoff` | GET/POST | `app.get/post('/api/uat/signoff', ...)` | Public |
| `/api/feedback` | GET/POST | `app.get/post('/api/feedback', ...)` | Public |
| `/api/feedback/analytics` | GET | `app.get('/api/feedback/analytics', ...)` | Public |
| `/api/feedback/:id` | PATCH | `app.patch('/api/feedback/:id', ...)` | Public |
| `/api/feedback/:id/analyze-ai` | POST | `app.post('/api/feedback/:id/analyze-ai', ...)` | Public |
| `/api/integrations/strategy` | GET | `app.get('/api/integrations/strategy', ...)` | Public |
| `/api/integrations/probe/:serviceId` | POST | `app.post('/api/integrations/probe/:serviceId', ...)` | Public |
| `/api/console/info` | GET | `app.get('/api/console/info', ...)` | **Proxy to Go** |
| `/api/items` | GET/POST | `app.get/post('/api/items', ...)` | **Proxy to Go** |
| `/api/items/get` | GET | `app.get('/api/items/get', ...)` | **Proxy to Go** |
| `/api/items` (id) | PUT/DELETE | `app.put/delete('/api/items', ...)` | **Proxy to Go** |
| `/api/projects` | GET/POST | `app.get/post('/api/projects', ...)` | **Proxy to Go** |
| `/api/projects/get` | GET | `app.get('/api/projects/get', ...)` | **Proxy to Go** |
| `/api/projects` (id) | PUT/DELETE | `app.put/delete('/api/projects', ...)` | **Proxy to Go** |
| `/health` | GET | `app.get('/health', ...)` | **Proxy to Go** |
| `/api/telemetry/sse` | GET | `app.get('/api/telemetry/sse', ...)` | SSE handler |
| `/api/storage/upload` | POST | `app.post('/api/storage/upload', ...)` | **Proxy to Go** |
| `/api/storage/download` | GET | `app.get('/api/storage/download', ...)` | **Proxy to Go** |
| `/api/storage/file` | DELETE | `app.delete('/api/storage/file', ...)` | **Proxy to Go** |
| `/api/messaging/email` | POST | `app.post('/api/messaging/email', ...)` | **Proxy to Go** |
| `/api/messaging/push` | POST | `app.post('/api/messaging/push', ...)` | **Proxy to Go** |
| `/api/messaging/sms` | POST | `app.post('/api/messaging/sms', ...)` | **Proxy to Go** |
| `/api/xi/floor` | GET | `app.get('/api/xi/floor', ...)` | **Proxy to Go** |
| `/api/xi/burn` | POST | `app.post('/api/xi/burn', ...)` | **Proxy to Go** |
| `/api/xi/poa-reward` | POST | `app.post('/api/xi/poa-reward', ...)` | **Proxy to Go** |
| `/api/xi/sankey` | GET | `app.get('/api/xi/sankey', ...)` | **Proxy to Go** |
| `/api/xi/governance` | GET | `app.get('/api/xi/governance', ...)` | **Proxy to Go** |
| `/api/ai/chat` | POST | `app.post('/api/ai/chat', ...)` | Local (Gemini) |

### 5. Proxy Strategy
Routes marked "**Proxy to Go**" should forward to `GO_BACKEND_URL` with the Authorization header preserved.

### 6. Angular SSR Integration
```typescript
import { AngularNodeAppEngine, createNodeRequestHandler } from '@angular/ssr/node';
import { serveStatic } from '@hono/node-server/serve-static';

// After all API routes:
app.use('/assets/*', serveStatic({ root: './dist/browser' }));
app.use('/*', serveStatic({ root: './dist/browser/index.html' }));

// Fallback to Angular SSR for SPA routes
const angularApp = new AngularNodeAppEngine({...});
app.use('*', async (c) => {
  const response = await angularApp.handle(c.req.raw);
  if (response) return new Response(response.body, { status: response.status, headers: response.headers });
  return c.notFound();
});
```

### 7. TypeScript Config Updates
- Ensure `tsconfig.app.json` includes `src/server.hono.ts`
- May need `types: ["bun", "node"]` in compilerOptions

### 8. Test & Verify
```bash
bun run typecheck
bun run lint:biome
bun test tests/unit
bun test tests/integration
bun run build
bun run serve:ssr:app
```

---

## Zero-Trust Auth Middleware (Post-Migration)
Once Hono is in place, add the JWT + RBAC middleware:
- `src/middleware/auth.ts` — JWT verification with 64-shard LRU cache + singleflight
- `src/middleware/rbac.ts` — `requireTeamRole(minRole)` middleware
- Apply to all routes except explicit allowlist (`/api/health`, `/api/cicd/*`, `/api/uat/*`, `/api/feedback*`, `/api/ai/chat`)