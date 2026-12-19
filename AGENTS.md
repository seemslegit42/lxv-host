# AGENTS.md — Verdigris WebOS (`magenta-ki`)

Compact instruction file for OpenCode sessions. Only repo-specific, non-obvious guidance is included.

## What this repo is

Angular v22 standalone-component desktop shell (`src/`) + Node.js/Express SSR gateway (`src/server.ts`) + Go backend (`go/cmd/server/main.go`). A Hono gateway (`src/server.hono.ts`, :4201) is the API layer in dev; Caddy reverse-proxies `:3000` → static assets, API (`:8080`), SSR (`:3001`). Bun is the test/runtime toolchain; npm scripts wrap Angular CLI.

## Developer commands (exact)

| Purpose | Command | Notes |
|---|---|---|
| Install deps | `bun install` | Lockfile: `bun.lock` (`npm install` also works) |
| Dev server | `bun run dev` / `bun run start` | `scripts/dev.ts`: Go API + Hono (`:4201`) + Angular (`:3000`, falls back to 4200/4000/5173/3010). Prints `[dev] ready <url>`. |
| SSR serve | `bun run build` then `bun run serve:ssr:app` | Serves `dist/app/server/server.mjs` via `scripts/dev.ts --ssr`; build required first |
| All tests | `bun test` | Vitest; `bunfig.toml` root = `tests` |
| Unit / integration / e2e | `bun test tests/unit` \| `tests/integration` \| `tests/e2e` | `tests/setup.ts` boots Angular `TestBed` + `localStorage` polyfill (jsdom) |
| Single test file | `bun test tests/unit/<name>.test.ts` | `tests/` dirs run via path; `src/**/*.spec.ts` is vitest `include` |
| Build (SSR) | `bun run build` | `ng build` (Native Federation builder, `tsconfig.federation.json`) → `dist/` |
| Typecheck | `bun run typecheck` | `tsc --noEmit -p tsconfig.app.json` (strict) |
| Lint | `npm run lint` | `ng lint` via angular-eslint |
| Lint (Biome) | `bun run lint:biome` | Curated file list in `package.json` |
| Format | `bun run format` | `biome format --write .` (2-space, single quotes, semicolons, width 110) |

**Command order that matters:** `lint -> typecheck -> test` (GitLab CI `quality` → `test` stages). Run `bun run build` only after tests pass.

## Entrypoints & structure

- `src/server.ts` — Express + Angular SSR gateway. Port from `PORT` (default 3000). Proxies `/api/*` and `/health` to the Hono sidecar (`HONO_GATEWAY_URL`, default :4201), falls back to in-process Hono, then Angular SSR; SPA fallback for document requests.
- `src/server.hono.ts` — Hono API gateway (:4201). Proxies `/api/*` to `GO_BACKEND_URL`, falls back to `node-appwrite` SDK. Hosts `/api/ai/chat` (Gemini, needs `GEMINI_API_KEY`), `/api/xi/*`, `/api/uat/*`, `/api/cicd/*`, `/api/feedback/*`, `/api/v1/*`, static assets from `dist/browser`.
- `src/main.ts` — client bootstrap (Native Federation `initFederation`, then `./bootstrap`).
- `src/main.server.ts` / `src/app/app.ts` — server bootstrap, standalone `App` component.
- `go/cmd/server/main.go` — Go backend used by `dev.ts`, CI, and Docker (:8080, stdlib mux). Routes: `/items`, `/projects`, `/storage`, `/messaging`, `/console`, `/api/xi/*`, `/api/telemetry/sse`, `/health`. Module `go-appwrite/main` (go 1.26.5).
- `go/app.go` — separate Gin + Blades AI server with its own `main()`. **NOT** wired into `scripts/dev.ts`, CI, or Docker; do not treat it as the dev backend.
- `contracts/openapi/webos.v1.yaml` — canonical API spec. `contracts/scripts/codegen-ts.sh` → `src/generated/api.types.ts` (openapi-typescript); `codegen-go.sh` → `go/pkg/contracts` (oapi-codegen + sqlc). Run manually; no npm script. Generated code: do not hand-edit.
- `src/generated/` — excluded from Biome, listed in `tsconfig.app.json` — do not hand-edit.
- `dist/`, `out-tsc/`, `bin/` — build artifacts, gitignored.

## Environment

- `.env` is gitignored (`.env*` ignored, `!.env.example` kept). Copy from `.env.example`. Key vars: `GEMINI_API_KEY`, `APP_URL`, `PORT`, `GO_BACKEND_URL`, `HONO_GATEWAY_URL`, `GATEWAY_JWT_SECRET`, `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID`, `APPWRITE_API_KEY`, `APPWRITE_DATABASE_ID`, `APPWRITE_BUCKET_ID`.
- Go backend reads `APPWRITE_*` and `PORT` (+ `AI_MODEL_NAME`, `GIN_MODE` in `go/app.go`).
- Docker: `Dockerfile` builds SSR with bun (`dist/app/server/server.mjs`, :3001); `go/Dockerfile` builds `go/cmd/server` (:8080). `docker-compose.yml` runs `lexvos-ssr` (3001), `lexvos-api` (8080), `caddy` (3000, plus Appwrite compose include). Caddyfile serves static from `/app/browser`, proxies `/api/*` → API, `/*` → SSR.

## Testing quirks

- `bun:test` (`describe`/`it`/`expect`), jsdom environment. `tests/setup.ts` initializes Angular `TestBed` and polyfills `localStorage`.
- Vitest `include` is `src/**/*.spec.ts`, but `tests/` dirs run explicitly via `bun test tests/<tier>`.
- Unit tests import from `../../src/...` (relative to `tests/unit/`).
- E2E/integration suites hit real HTTP endpoints; no Playwright.

## Conventions

- **Commit messages**: Conventional Commits enforced by Lefthook `commit-msg` — `feat|fix|chore|docs|test|ci|refactor|perf|build|style|revert(scope): summary` (e.g. `feat(uat): add stakeholder sign-off`).
- **Pre-commit** (Lefthook): `biome check` on staged files + `tsc --noEmit -p tsconfig.app.json`. Install once: `bunx lefthook install` (also runs on `prepare`).
- **Pre-push**: `bun test tests/unit tests/integration`; `go test ./...` if Go is installed.
- **Branching** (GitLab Flow): `feature/*` / `fix/*` / `hotfix/*` from `main` → MR → `main` → `staging` (Business UAT) → `production` (manual gate). Protected: `main`, `staging`, `production`.
- TypeScript: strict, `noUncheckedIndexedAccess` not set; `experimentalDecorators`, `emitDecoratorMetadata` on; `skipLibCheck` on; module `ES2022` / bundler resolution.

## Existing instruction sources

- `docs/gitlab-flow-guide.md` — branching, commits, Lefthook hooks, MR checklist.
- `docs/setup.md` — local setup (Node v20+, `.env`, `http://localhost:3000`).
- `docs/developer-guide.md` — architecture, Native Federation app registration, Polar billing, Appwrite SDKs.
- `docs/appwrite-self-hosted.md` — self-hosted Appwrite + MCP server notes.
- `docs/uat-plan.md`, `docs/api-integration-strategy.md` — UAT and integration guidance.
- `docs/agents/issue-tracker.md` — Linear issue tracker.
- `docs/agents/triage-labels.md` — canonical labels.
- `docs/agents/domain.md` — domain glossary / ADRs.
- `CLAUDE.md` — llmstxt pointer to installed Hono skill (`.cursor/skills/hono`).
- No `opencode.json`.

## Agent skills

### Issue tracker

Issues are tracked strictly in Linear. See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical triage labels, unchanged from defaults. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
