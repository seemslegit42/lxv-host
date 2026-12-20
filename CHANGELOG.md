# Changelog

All notable changes to the lxvOS Host workspace are documented in this file.

## [Unreleased] - 2026-11-21

### Added
- **GitLab Flow & Lefthook Version Control**: Initialized Git repository with `main`, `staging`, and `production` branches, Conventional Commits enforcement (`commit-msg`), staged Biome + TypeScript checks (`pre-commit`), and unit/integration test gates (`pre-push`) in `lefthook.yml`, documented in `docs/gitlab-flow-guide.md`.
- **Bun-Only GitLab CI/CD Pipeline (`.gitlab-ci.yml`)**: Replaced GitHub/Node CI workflow with a 5-stage GitLab pipeline (`quality`, `test`, `build`, `deploy_staging`, `uat_and_production`) powered by `oven/bun`, Biome, Go toolchain, and Docker Compose staging health verification.
- **4-Tier Testing Strategy (No Playwright Bloat)**:
  - Biome (`biome.json`) unified linting and formatting.
  - Bun Test (`bun test`) unified across `tests/unit/`, `tests/integration/`, and `tests/e2e/`.
  - Go backend unit tests (`go/internal/handlers/handlers_test.go`, `go/internal/middleware/auth_test.go`).
  - Real HTTP REST API contract integration suite (`tests/integration/api-contract.integration.test.ts`) and release/UAT workflow E2E suite (`tests/e2e/release-and-uat-workflow.e2e.test.ts`).
- **Business Stakeholder UAT Sign-Off Portal (`/uat`)**: Built `UatPortalComponent`, `UatService`, server endpoints (`/api/uat/scenarios`, `/api/uat/signoff`), and non-technical `docs/uat-plan.md` enabling business owners to review plain-English scenarios, record approvals/change requests, submit release sign-off, and download summary reports without developer jargon.
- **Comprehensive API Integration Strategy (`docs/api-integration-strategy.md`) & Resilient Gateway**:
  - Formalized protocols, data formats, rate-limit budgets, canonical `ApiErrorEnvelope`, SSRF host allowlists, and secret boundaries across Google Gemini, Appwrite, Turso/libSQL, Polar.sh, WOPI Office, and GitLab CI/CD.
  - Built reusable server-side `ResilientHttpClient` (`src/server/resilient-http-client.ts`) with SSRF private IP blocking, `AbortSignal` timeouts, jittered backoff retries, and 3-failure circuit breaking, plus Angular `ApiClientService` (`src/app/services/api-client.service.ts`).
- **User Feedback Hub (`/feedback`) & Backend Analytics Engine**:
  - Built `StarRatingComponent`, `FeedbackHubComponent` (Submit Form, Product Insights & Triage Backlog, API Integration Strategy Console), `FeedbackService`, and pure backend classifier `src/server/feedback-analyzer.ts` with REST endpoints `/api/feedback`, `/api/feedback/analytics`, `/api/feedback/:id`, `/api/feedback/:id/analyze-ai`, `/api/integrations/strategy`, and `/api/integrations/probe/:serviceId`.

### Removed
- **Legacy GitHub Actions Node/npm Workflow**: Removed `.github/workflows/ci-cd.yml` in favor of `.gitlab-ci.yml`.

### Fixed
- **Restored quality gates (remediation pass)**: `bun run lint` is now the Biome gate (the angular-eslint flat-config path is broken upstream), `.gitlab-ci.yml` and `lefthook.yml` were restored from history, the Go module builds/vets/tests again, and `bun audit` is clean via a `minimatch` override.

## [Unreleased] - 2026-10-20

### Added
- **Appwrite Go SDK & Gin Refactoring (`go/app.go`)**: Completely refactored `go/app.go` into a high-performance Gin web server featuring team-based tenant isolation, ownership enforcement (`createdBy`, `teamId`), immutable column protections, centralized Appwrite client/TablesDB schema management, and Blades AI agent integration.
- **Gin REST Endpoints**: Added `/health`, `/api/health`, `/api/todos` (CRUD & list filtering with team isolation), `/api/todos/seed`, and `/api/ai/agent`.
- **OpenAPI 3.0 Documentation**: Documented all new Go Gin Appwrite endpoints in `/src/api-docs/openapi.yaml`.

- **Subsystem 1: Neutral /contracts/ Architecture**: Created language-agnostic data contract specification establishing immutable boundaries between Go gateway and Angular host.
- **Canonical SQLite / libSQL DDL**: Formalized `contracts/sql/schema.sql` and `contracts/sql/queries/system.sql` covering OS state, processes, windows, RBAC, Appwrite, Polar meters, and Xi Economy.
- **Canonical OpenAPI 3.1 Spec**: Implemented `contracts/openapi/host.v1.yaml` capturing all REST/RPC control plane endpoints and components schemas.
- **Automated Downstream Pipelines**: Authored generation scripts `contracts/scripts/codegen-ts.sh` and `contracts/scripts/codegen-go.sh`.
- **Generated TypeScript Contract Types**: Emitted `src/generated/api.types.ts` and wired into `webos.models.ts` with zero breaking changes across all 82 unit tests.
- **Polar Usage-Based Billing & Metering Engine**: Complete domain service (`PolarBillingService`) supporting custom and scalar usage meters, condition filtering, and aggregation operators (`count`, `sum`, `avg`, `min`, `max`, `unique`).
- **Cost Insights & Sub-Cent Telemetry**: Event ingestion pipeline capturing `_cost` decimal amounts in cents with 12-decimal micro-cost precision and live session tracking.
- **Hosted Checkout & Customer State API**: Programmatic checkout session generation with ad-hoc pricing support and customer entitlement retrieval (`subscriptions`, `benefits`, `customer_meters`).
- **Gateway Console Metering Hub**: Embedded telemetry management tab in `GatewayConsoleComponent` providing live meter counters, interactive token ingestion simulation, and cryptographic license key validation.
- **Server Gateway Proxy Routes**: Added `/api/polar/events/ingest`, `/api/polar/checkouts`, `/api/polar/customer-state/:id`, and `/api/polar/webhooks` with AI token usage auto-metering on `/api/ai/chat`.
- **Automated Test Suite**: 7 comprehensive unit test specifications in `tests/unit/polar-billing.service.test.ts` (100% passing).

### Fixed
- **Express TS7030 No Implicit Returns**: Fixed route handler returns across all proxy endpoints in `src/server.ts` to satisfy strict compiler flags.
- **Node v22 Engine Compatibility**: Pinned `@softarc/native-federation-orchestrator` to `4.6.0` in `package.json` to resolve `EBADENGINE` warnings.

## [0.1.0] - 2026-10-15

### Added
- **AppLauncherComponent**: Full-featured application matrix grid displaying core enterprise applications and dynamic Native Federation micro-frontends.
- **Window Orchestration Integration**: Bi-directional integration between `AppLauncherComponent` and `WindowManagerService` enabling single-click process launching, focus shifting, and minimized window restoration.
- **Search & Category Telemetry**: Reactive real-time search filtering and category classification (`productivity`, `system`, `database`, `security`, `developer`, `ai`, `federated`).
- **Dock & Statusbar Quick Triggers**: Dedicated 1-click launcher buttons in both the translucent dock navigation bar and top statusbar system menu.
- **Unit Test Suite**: 8 automated unit test specifications in `src/app/components/apps/app-launcher/app-launcher.component.spec.ts`.

### Fixed
- **TypeScript Strict Null & Union Errors**: Resolved TS18048 (`newTable.recordsCount` & `t.recordsCount` null checks) in `AppwriteDatabaseService`.
- **Remote Definition Status Typing**: Eliminated TS2345 type mismatch in `RemoteContainerComponent` by fixing union type widening in `RemoteDefinition.status`.
- **ESLint Compliance**: Associated all form labels with controls in `NativeFederationStudioComponent`, converted non-interactive statusbar elements to accessible buttons, and removed unused variables across storage and models.
- **Build Server Warnings**: Added `src/server.ts` and `app-launcher.component.ts` to `tsconfig.app.json` files array for clean AOT compilation.
