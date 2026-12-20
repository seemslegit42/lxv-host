## Problem Statement

The Host codebase has completed the Express → Hono migration (commit 62083ab), but the architectural roadmap has 5 open workstreams that need structured planning:

1. **Phase 2: Go Gateway** — Scaffold `/go/gateway/` reverse proxy to peel off `/api/*` endpoints from Hono, enabling the Turso replica work
2. **Turso Edge Replicas** — Connect the existing libSQL embedded replica engine (`go/internal/libsql/replica_engine.go`) to the live gateway proxy for per-tenant edge database access
3. **WOPI/WebDAV Real-time Locks** — Expand the in-memory WOPI mock (`src/app/services/wopi.service.ts`) with persistent WebDAV lock support (LOCK, UNLOCK, lock discovery, refresh)
4. **PWA Offline Caching** — Add service worker caching for Native Federation manifests to enable offline micro-frontend loading
5. **Phases 3-4: Structural Arc** — Decouple `/ts/apps/host` to pure Angular Native Federation Host, then root evacuation & Lefthook execution scoping

These workstreams have dependencies: Phase 2 unlocks Turso; Phase 3/4 are a larger structural effort best planned together. WOPI and PWA are independent features.

## Solution

Create a phased implementation plan with tiny, verifiable commits following Martin Fowler's "make each refactoring step as small as possible" principle. Each commit leaves the codebase working. The plan covers all 5 workstreams in priority order.

## Commits

### Phase 2: Go Gateway (`/go/gateway/`)

#### Foundation
1. **Create `go/gateway/` module structure** — `go/gateway/main.go`, `go/gateway/routes/`, `go/gateway/handlers/`, `go/gateway/middleware/` with `go.mod` declaring `module go-gateway`
2. **Add gateway config struct** — `GatewayConfig{Port, HonoURL, TenantPool, RateLimit, JWTSecret}` with env binding (`GATEWAY_PORT=8081`, `HONO_GATEWAY_URL=http://127.0.0.1:4201`)
3. **Implement stdlib HTTP router** — `http.NewServeMux` with `/health`, `/api/v1/*`, `/api/tenants/*` route groups; request logging middleware
4. **Wire tenant connection pool** — Import `go/internal/libsql` pool; expose `GET /api/tenants/:id/health` and `GET /api/tenants/:id/query` (read-only proxy to libSQL replicas)
5. **Add CORS + JWT auth middleware** — Validate `GATEWAY_JWT_SECRET` tokens; pass `X-Tenant-ID` header to downstream
6. **Proxy `/api/v1/*` to Hono** — Forward `POST/GET/PATCH/DELETE /api/v1/*` to `HONO_GATEWAY_URL` with tenant context; strip `X-Tenant-ID` before forwarding
7. **Update docker-compose.yml** — Add `lexvos-gateway` service (port 8081), depends on `lexvos-api`; Caddy proxies `/api/*` → gateway (8081)
8. **Update scripts/dev.ts** — Launch Go gateway alongside Go API + Hono + Angular; print `[dev] gateway ready http://localhost:8081`
9. **Integration test: gateway health + tenant query** — `tests/integration/gateway.integration.test.ts` hits `/health`, `/api/tenants/test_tenant/health`, `/api/v1/projects` via gateway
10. **Contract test: OpenAPI spec compliance** — Generate gateway routes in `contracts/openapi/gateway.v1.yaml`; verify with `oapi-codegen` in CI

### Turso Edge Replicas → Gateway

11. **Expose libSQL replicas via gateway** — Add `POST /api/tenants/:id/exec` (write proxy with read-your-own-writes sync), `GET /api/tenants/:id/query` (read from local replica)
12. **Add tenant provisioning endpoint** — `POST /api/tenants` creates new tenant DB, returns connection string; uses `LIBSQL_PRIMARY_URL` + encryption key from Vault
13. **Add replica sync metrics** — `GET /api/tenants/:id/sync` returns `lastSynced`, `lagMs`, `isHealthy`; integrate with `/api/telemetry/sse`
14. **E2E test: tenant CRUD via gateway** — `tests/e2e/gateway-turso-mesh.e2e.test.ts` creates tenant, writes data, reads from replica, verifies sync
15. **Document Turso gateway API** — Update `docs/developer-guide.md` with tenant DB provisioning, connection strings, sync behavior

### WOPI/WebDAV Real-time Locks

16. **Define WebDAV lock interfaces** — `LockToken`, `LockInfo{token, owner, timeout, depth, scope, type}` in `src/app/models/wopi.models.ts`
17. **Add Redis-backed lock store** — `src/server/wopi-lock.store.ts` using `ioredis` with TTL, atomic `SETNX` for `LOCK`, `Lua` script for `UNLOCK` with token validation
18. **Implement `LOCK` handler** — `POST /api/wopi/files/:id/lock` with `Lockinfo` body; returns `LockToken` + `Timeout-Second` header; supports shared/exclusive, depth 0/infinity
19. **Implement `UNLOCK` handler** — `DELETE /api/wopi/files/:id/lock` with `Lock-Token` header; validates ownership; returns 204 or 409
20. **Implement lock discovery** — `GET /api/wopi/files/:id/locks` returns active locks for file; `GET /api/wopi/locks?token=` returns lock by token
21. **Add lock refresh (optional)** — `PATCH /api/wopi/files/:id/lock` extends TTL; returns new timeout
22. **Wire WOPI service to lock store** — Refactor `src/app/services/wopi.service.ts` to use `WopiLockStore` interface; inject Redis store in prod, in-memory in tests
23. **Update WOPI office component** — `src/app/components/apps/wopi-office/wopi-office.component.ts` acquires/releases locks via new API; shows lock status badge
24. **E2E test: concurrent edit conflict** — `tests/e2e/wopi-collaboration.e2e.test.ts` two users acquire locks, second gets 409, first saves, second retries after release
25. **Unit tests: lock store edge cases** — TTL expiry, token collision, Lua script atomicity, Redis connection failure fallback

### PWA Offline Caching for Native Federation

26. **Add `@angular/service-worker` + `ngsw-config.json`** — Configure `assetGroups` for `federation.manifest.json`, remote entry points, app shell; `dataGroups` for API caching
27. **Register SW in `main.ts`** — `ServiceWorkerModule.register('ngsw-worker.js', { enabled: environment.production, registrationStrategy: 'registerWhenStable:30000' })`
28. **Cache NF manifests on install** — `ngsw-config.json` includes `**/federation.manifest.json`, `**/remoteEntry.*.js` in `assetGroups` with `installMode: prefetch`
29. **Add offline fallback page** — `src/offline.html` with "Loading cached apps…" skeleton; `ngsw-config.json` `navigationUrls` fallback
30. **Versioned manifest cache busting** — Append `?v=<buildHash>` to manifest URLs; update `native-federation.service.ts` to respect cache headers
31. **E2E test: offline app launch** — `tests/e2e/pwa-offline.e2e.test.ts` registers SW, goes offline, launches cached remote app from `AppLauncherComponent`

### Phases 3-4: Structural Arc (Decouple Host + Root Evacuation)

32. **Create `/ts/apps/host` as standalone Angular workspace** — `ng new host --standalone --routing --ssr --style=css --package-manager=bun` in `ts/apps/host/`; separate `package.json`, `tsconfig.json`, `angular.json`
33. **Extract federation host config** — Move `src/app/services/native-federation.service.ts`, `version-resolver.service.ts`, `dependency-pool-manager.service.ts` to `ts/apps/host/src/app/federation/`
34. **Publish host as Native Federation remote** — Configure `ts/apps/host/angular.json` federation options; build outputs `dist/host/browser/federation.manifest.json`
35. **Update main shell to consume host remote** — `src/app/services/native-federation.service.ts` registers `host` remote via manifest URL; remove in-process federation logic
36. **Migrate `src/app/components/desktop/*` to host** — Move `DesktopComponent`, `RainEngine`, `WindowComponent`, `StatusBarComponent` to `ts/apps/host/src/app/desktop/`
37. **Root evacuation: flatten `src/` domain structure** — Enforce flat `components/`, `services/`, `db/`, `utils/` (no `lib/`, no `app/` nesting); update all imports
38. **Lefthook execution scoping** — `.lefthook.yml` runs `biome check` only on staged files in `src/`, `ts/apps/host/`; `go test ./...` only on `go/` changes; skip untouched workspaces
39. **Update docker-compose for multi-app build** — Build `lexvos-host` (port 3002) separately; Caddy routes `/host/*` → host, `/*` → shell SSR
40. **E2E test: host remote loads in shell** — `tests/e2e/native-federation-host.e2e.test.ts` verifies shell fetches `host` manifest, renders `DesktopComponent` from remote

## Decision Document

| Decision | Rationale |
|----------|-----------|
| **Go gateway on :8081, separate from Go API (:8080)** | Clean separation of concerns; API serves business logic, gateway handles routing/auth/tenancy |
| **stdlib `http.ServeMux` not Gin/Chi** | Zero deps, stdlib only, matches existing Go API style (`go/cmd/server/main.go`) |
| **Turso replicas exposed via `/api/tenants/*` not `/api/v1/*`** | Tenant DB is infrastructure, not business API; different authZ model |
| **Redis for WOPI locks (not Appwrite)** | WebDAV locks need sub-ms latency + atomic ops; Redis Lua scripts provide this; Appwrite is for documents |
| **PWA caches NF manifests via `assetGroups` not `dataGroups`** | Manifests are static assets (versioned by build hash); `dataGroups` is for API responses |
| **Host as separate Angular workspace** | True Native Federation host independence; separate deploy, version, build; matches "pure Angular Native Federation Host" requirement |
| **Root evacuation: flat domain sort, no `lib/`** | Matches AGENTS.md convention: "hyper-modular flat domain-sorted (components/ = UI, services/ = logic, db/ = models/queries/migrations, utils = pure fns, avoid lib/)" |

## Testing Decisions

| Area | Strategy | Prior Art |
|------|----------|-----------|
| Go gateway | Integration tests hitting real HTTP endpoints (`tests/integration/gateway.integration.test.ts`) | `tests/integration/api-contract.integration.test.ts` |
| Turso replicas | E2E with real libSQL embedded replicas (`tests/e2e/gateway-turso-mesh.e2e.test.ts`) | Existing `gateway-turso-mesh.e2e.test.ts` |
| WOPI locks | Unit tests for lock store (Redis + in-memory), E2E for concurrent edit flow | `tests/unit/wopi.service.test.ts`, `tests/e2e/wopi-collaboration.e2e.test.ts` |
| PWA offline | E2E with SW registration, network offline simulation | `tests/e2e/*.e2e.test.ts` pattern |
| Host federation | E2E: shell loads host remote, renders components | `tests/e2e/wopi-collaboration.e2e.test.ts` (remote container pattern) |
| Root evacuation | Typecheck + build + all existing tests pass | CI pipeline: `lint → typecheck → test → build` |

Good test = tests external behavior (HTTP status, response shape, UI state), not implementation details (private methods, internal state).

## Out of Scope

- **Appwrite migration** — Not replacing Appwrite; it remains for auth/storage/messaging
- **Polar billing changes** — No billing modifications in this plan
- **AI/chat endpoints** — `/api/ai/chat`, `/api/xi/*` stay on Hono (Phase 2 sidecar model)
- **Full WebDAV spec** — Only LOCK/UNLOCK/discovery/refresh; no COPY/MOVE/PROPFIND/PROPPATCH
- **Service worker push notifications** — Only offline caching
- **Go gateway TLS termination** — Caddy handles TLS at edge; gateway runs HTTP internally
- **Multi-region gateway deployment** — Single gateway instance; scaling is future work

## Further Notes

- **Commit order matters**: Phase 2 commits (1-10) must land before Turso (11-15) since gateway is the access layer
- **WOPI (16-25) and PWA (26-31)** can run in parallel with Phase 2/Turso
- **Phases 3-4 (32-40)** are the largest effort; should be planned as a single MR stack with feature flags
- **Env vars**: New `GATEWAY_PORT=8081`, `REDIS_URL=redis://localhost:6379`, `LIBSQL_PRIMARY_URL`, `LIBSQL_TENANT_DATA_DIR`
- **CI impact**: Add `go-gateway` test job; PWA test needs Chrome headless with SW support; host build adds 2min to CI

---

This plan breaks the roadmap into **40 tiny commits** across 5 workstreams. Each commit is independently verifiable (tests pass, build succeeds). Ready to file as Linear issue.

---

### Suggested Linear Issue Fields

**Title:** `refactor(arch): Phase 2 Go Gateway + Turso + WOPI/WebDAV + PWA + Phases 3-4 structural arc (40 commits)`

**Labels:** `refactor`, `architecture`, `backend`, `frontend`, `infrastructure`

**Team:** Engineering

**Priority:** High (unlocks Turso replicas per roadmap)

**Description:** (use the full plan above)

**Sub-issues:** Consider creating child issues for each workstream:
- `ENG-XXX` Phase 2: Go Gateway (10 commits)
- `ENG-XXX` Turso Edge Replicas → Gateway (5 commits)
- `ENG-XXX` WOPI/WebDAV Real-time Locks (10 commits)
- `ENG-XXX` PWA Offline Caching for Native Federation (6 commits)
- `ENG-XXX` Phases 3-4: Structural Arc (9 commits)