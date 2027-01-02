export type ArchLayerId = 'client' | 'edge' | 'services' | 'data' | 'delivery';

export type ArchProtocol =
  'HTTP / REST' | 'SSE Stream' | 'Native Federation' | 'SDK / Proxy' | 'Sentry Envelope' | 'CI/CD Pipeline';

export interface ArchLayerMeta {
  id: ArchLayerId;
  label: string;
  shortLabel: string;
  description: string;
  accentHex: string;
  x: number;
  width: number;
}

export interface ArchNode {
  id: string;
  label: string;
  subtitle: string;
  layer: ArchLayerId;
  x: number;
  y: number;
  width: number;
  height: number;
  runtime: string;
  port?: string;
  sourcePath: string;
  summary: string;
  endpoints: string[];
  securityBoundary: string;
  healthProbeUrl?: string;
  appLauncherId?: string;
  appComponentName?: string;
  appDisplayName?: string;
}

export interface ArchEdge {
  id: string;
  from: string;
  to: string;
  protocol: ArchProtocol;
  label: string;
  endpoint: string;
  direction: 'uni' | 'bi';
  dashed?: boolean;
  securityNote: string;
}

export const ARCH_LAYERS: ArchLayerMeta[] = [
  {
    id: 'client',
    label: 'Client & Micro-Frontends',
    shortLabel: 'Client',
    description:
      'Angular 22 standalone shell, federated remotes, WebGL atmosphere, and browser error capture.',
    accentHex: '#3EB991',
    x: 24,
    width: 210,
  },
  {
    id: 'edge',
    label: 'Edge & API Gateway',
    shortLabel: 'Gateway',
    description: 'Caddy reverse proxy, Hono SSR gateway, security headers, and Clean DDD /api/v1 routes.',
    accentHex: '#20B2AA',
    x: 268,
    width: 210,
  },
  {
    id: 'services',
    label: 'Backend, AI & Telemetry',
    shortLabel: 'Services',
    description: 'Go microservice server, Sentry observability pipeline, and server-side Gemini AI proxy.',
    accentHex: '#C4B5FD',
    x: 512,
    width: 210,
  },
  {
    id: 'data',
    label: 'Data & Storage Layer',
    shortLabel: 'Data',
    description: 'Appwrite multi-tenant TablesDB/Storage/Auth and Turso libSQL / AgentFS sandboxed state.',
    accentHex: '#F59E0B',
    x: 756,
    width: 210,
  },
  {
    id: 'delivery',
    label: 'CI/CD & Runtime Ops',
    shortLabel: 'Delivery',
    description: 'GitHub Actions and GitLab CI pipelines building SSR, Go binaries, and Docker staging.',
    accentHex: '#E0218A',
    x: 1000,
    width: 206,
  },
];

export const ARCH_NODES: ArchNode[] = [
  // Client layer
  {
    id: 'angular-shell',
    label: 'Angular 22 Shell',
    subtitle: 'Standalone + Signals',
    layer: 'client',
    x: 40,
    y: 96,
    width: 178,
    height: 76,
    runtime: 'Angular 22 · Browser / SSR',
    port: '3000',
    sourcePath: 'src/app/app.ts',
    summary:
      'Zoneless desktop OS shell hosting window manager, dock, standalone /uat and /feedback routes, and workspace apps.',
    endpoints: ['/', '/uat', '/feedback'],
    securityBoundary: 'Strict CSP, no direct API secrets in browser bundle',
    healthProbeUrl: '/',
    appLauncherId: 'app-launcher',
    appComponentName: 'AppLauncherComponent',
    appDisplayName: 'Applications',
  },
  {
    id: 'native-federation',
    label: 'Native Federation',
    subtitle: 'Micro-Frontend Remotes',
    layer: 'client',
    x: 40,
    y: 206,
    width: 178,
    height: 76,
    runtime: 'es-module-shims · Orchestrator',
    sourcePath: 'federation.config.mjs',
    summary:
      'Dynamically loads federated micro-frontends (GenOffice Shell, Analytics, Copilot, WOPI Editor) with shared Angular singletons.',
    endpoints: ['/federation.manifest.json', '/api/genoffice/remoteEntry.json'],
    securityBoundary: 'SRI validation & origin allowlist',
    healthProbeUrl: '/api/genoffice/remoteEntry.json',
    appLauncherId: 'native-federation',
    appComponentName: 'RemoteContainerComponent',
    appDisplayName: 'App Extensions Studio',
  },
  {
    id: 'sentry-client',
    label: 'Sentry Browser SDK',
    subtitle: 'Global ErrorHandler',
    layer: 'client',
    x: 40,
    y: 316,
    width: 178,
    height: 76,
    runtime: '@sentry/angular 11',
    sourcePath: 'src/app/services/sentry-error-tracking.service.ts',
    summary:
      'Captures unhandled client exceptions, deduplicates bursts, logs to AuditService, and subscribes to live SSE error alerts.',
    endpoints: ['POST /api/observability/errors', 'GET /api/observability/stream'],
    securityBoundary: 'Public DSN only; header scrubbing in beforeSend',
    appLauncherId: 'monitoring-dashboard',
    appComponentName: 'MonitoringDashboardComponent',
    appDisplayName: 'Monitoring Dashboard',
  },
  {
    id: 'webgl-atmosphere',
    label: 'Three.js Rain Engine',
    subtitle: 'WebGL2 / Fallback Canvas',
    layer: 'client',
    x: 40,
    y: 426,
    width: 178,
    height: 76,
    runtime: 'Three.js 0.187 · GLSL',
    sourcePath: 'src/app/components/desktop/digital-rain.component.ts',
    summary: 'CSP-safe static shader wallpaper engine with reduced-motion fallback and pooled GPU buffers.',
    endpoints: ['Client-side rendering only'],
    securityBoundary: 'Static shaders, zero eval/dynamic compilation',
  },

  // Edge layer
  {
    id: 'caddy-proxy',
    label: 'Caddy Reverse Proxy',
    subtitle: 'Ingress & TLS Routing',
    layer: 'edge',
    x: 284,
    y: 96,
    width: 178,
    height: 76,
    runtime: 'Caddy 2',
    port: '3000 / 3080',
    sourcePath: 'Caddyfile.staging',
    summary:
      'Routes static Angular browser assets, forwards /api/* to the Go backend or Hono gateway, and terminates staging HTTP traffic.',
    endpoints: ['/* -> SSR :3001', '/api/* -> API :8080'],
    securityBoundary: 'Network boundary isolation (staging-network)',
  },
  {
    id: 'hono-gateway',
    label: 'Hono SSR Gateway',
    subtitle: 'Bun / Node + Angular SSR',
    layer: 'edge',
    x: 284,
    y: 234,
    width: 178,
    height: 82,
    runtime: 'Hono 4 · Bun 1.4',
    port: '4201 / 3001',
    sourcePath: 'src/server.hono.ts',
    summary:
      'Primary edge gateway handling Angular SSR, /api/auth/* cookies, /api/cicd/*, /api/uat/*, /api/feedback/*, and fallback routing to Go.',
    endpoints: ['GET /api/health', 'POST /api/auth/login', 'GET /api/cicd/runs', 'GET /api/telemetry/sse'],
    securityBoundary: 'CSP, X-Content-Type-Options, HttpOnly session cookies',
    healthProbeUrl: '/api/health',
    appLauncherId: 'gateway-console',
    appComponentName: 'GatewayConsoleComponent',
    appDisplayName: 'Cloud Services & Gateway',
  },
  {
    id: 'ddd-v1-gateway',
    label: 'Clean DDD /api/v1',
    subtitle: 'Vault · Cartridges · Policy',
    layer: 'edge',
    x: 284,
    y: 372,
    width: 178,
    height: 78,
    runtime: 'TypeScript Domain Layer',
    sourcePath: 'src/application/gateway/routes/gateway.routes.ts',
    summary:
      'Protected domain API managing zero-trust Bearer JWT enforcement, cartridge supervision, vault key management, and federation orchestration.',
    endpoints: ['GET /api/v1/health', 'GET /api/v1/cartridges'],
    securityBoundary: 'JWT issuer & audience allowlist enforcement',
    healthProbeUrl: '/api/v1/health',
    appLauncherId: 'security-audit',
    appComponentName: 'SecurityAuditComponent',
    appDisplayName: 'Security & Access Logs',
  },

  // Services layer
  {
    id: 'go-backend',
    label: 'Go Gateway API',
    subtitle: 'stdlib mux + RecoverAndTrack',
    layer: 'services',
    x: 528,
    y: 96,
    width: 178,
    height: 82,
    runtime: 'Go 1.26',
    port: '8080 / 8081',
    sourcePath: 'go/cmd/server/main.go',
    summary:
      'High-throughput Go API handling items, projects, storage, messaging, Xi economy formulas, SSE telemetry, and panic recovery.',
    endpoints: ['GET /health', '/api/items', '/api/projects', '/api/xi/*'],
    securityBoundary: 'Middleware auth + createdBy/teamId ownership checks',
    healthProbeUrl: '/health',
  },
  {
    id: 'sentry-backend',
    label: 'Sentry Observability',
    subtitle: 'Real-Time Capture & Alerts',
    layer: 'services',
    x: 528,
    y: 234,
    width: 178,
    height: 82,
    runtime: '@sentry/bun 11 + Go Envelope',
    sourcePath: 'src/server/sentry-observability.ts',
    summary:
      'Centralizes backend and client exceptions, scrubs credentials, streams real-time SSE alerts, and delivers HTTPS alert webhooks.',
    endpoints: [
      'GET /api/observability/config',
      'GET /api/observability/metrics',
      'GET /api/observability/errors',
      'GET /api/observability/stream',
    ],
    securityBoundary: 'Server-only SENTRY_DSN + SSRF webhook guard',
    healthProbeUrl: '/api/observability/config',
    appLauncherId: 'monitoring-dashboard',
    appComponentName: 'MonitoringDashboardComponent',
    appDisplayName: 'Monitoring Dashboard',
  },
  {
    id: 'gemini-proxy',
    label: 'Gemini AI Proxy',
    subtitle: 'Server-Side @google/genai',
    layer: 'services',
    x: 528,
    y: 372,
    width: 178,
    height: 78,
    runtime: '@google/genai 2.32',
    sourcePath: 'src/server.hono.ts',
    summary:
      'Proxies chat prompts and feedback triage analysis to Gemini 2.5 Flash without ever exposing GEMINI_API_KEY to browsers.',
    endpoints: ['POST /api/ai/chat', 'POST /api/feedback/:id/analyze-ai'],
    securityBoundary: 'Server-side env key + 8000 char prompt cap',
    appLauncherId: 'chat-window',
    appComponentName: 'ChatWindowComponent',
    appDisplayName: 'AI Assistant',
  },

  // Data layer
  {
    id: 'appwrite-cloud',
    label: 'Appwrite BaaS',
    subtitle: 'TablesDB · Storage · Auth',
    layer: 'data',
    x: 772,
    y: 130,
    width: 178,
    height: 92,
    runtime: 'node-appwrite 32 / Go SDK v7',
    sourcePath: 'src/server/appwrite-sdk.service.ts',
    summary:
      'Multi-tenant persistence layer with team RBAC, TablesDB collections, base64-to-InputFile storage buckets, and SSR session cookies.',
    endpoints: ['/api/projects', '/api/teams', '/api/storage/upload', '/api/console/info'],
    securityBoundary: 'Admin API key restricted to backend wrappers',
    appLauncherId: 'appwrite-databases',
    appComponentName: 'AppwriteDatabasesComponent',
    appDisplayName: 'Databases & Tables',
  },
  {
    id: 'turso-agentfs',
    label: 'Turso / AgentFS',
    subtitle: 'Edge SQL & CoW VFS',
    layer: 'data',
    x: 772,
    y: 286,
    width: 178,
    height: 92,
    runtime: 'libSQL · AgentFS',
    sourcePath: 'src/app/services/agentfs.service.ts',
    summary:
      'Low-latency local-first SQLite edge state and sandboxed copy-on-write virtual filesystem with append-only tool audit logs.',
    endpoints: ['/api/v1/cartridges', 'Client VFS & Audit Ledger'],
    securityBoundary: 'Tenant isolation & immutable audit trail',
    appLauncherId: 'agentfs-explorer',
    appComponentName: 'AgentFsExplorerComponent',
    appDisplayName: 'Files & Documents',
  },

  // Delivery layer
  {
    id: 'github-actions',
    label: 'GitHub Actions',
    subtitle: 'CI/CD & Staging Deploy',
    layer: 'delivery',
    x: 1014,
    y: 112,
    width: 178,
    height: 82,
    runtime: 'ubuntu-latest · Bun + Go',
    sourcePath: '.github/workflows/ci.yml',
    summary:
      'Runs Biome lint, TypeScript strict check, go vet, Bun unit/integration/E2E suites, Go race tests, SSR/Docker builds, and staging deploy.',
    endpoints: ['push: main | staging | production', 'workflow_dispatch'],
    securityBoundary: 'Secrets scoped to staging environment',
    appLauncherId: 'cicd-pipeline',
    appComponentName: 'CicdPipelineComponent',
    appDisplayName: 'Deployments & Releases',
  },
  {
    id: 'gitlab-ci',
    label: 'GitLab Flow CI',
    subtitle: 'Quality · UAT · Release Gate',
    layer: 'delivery',
    x: 1014,
    y: 238,
    width: 178,
    height: 82,
    runtime: 'GitLab Runner · Lefthook',
    sourcePath: '.gitlab-ci.yml',
    summary:
      'Parallel merge-request pipeline with Business Stakeholder UAT sign-off verification before manual production promotion.',
    endpoints: ['POST /api/cicd/runs', 'POST /api/uat/signoff'],
    securityBoundary: 'Manual production gate + signed UAT approval',
    appLauncherId: 'uat-portal',
    appComponentName: 'UatPortalComponent',
    appDisplayName: 'Release Checklist',
  },
  {
    id: 'docker-staging',
    label: 'Docker Staging Stack',
    subtitle: 'SSR · Go API · Caddy',
    layer: 'delivery',
    x: 1014,
    y: 364,
    width: 178,
    height: 82,
    runtime: 'Docker Compose',
    port: '3080',
    sourcePath: 'docker-compose.staging.yml',
    summary:
      'Containerized staging topology running host-staging-ssr (:3002), host-staging-api (:8081), and Caddy proxy (:3080).',
    endpoints: ['http://127.0.0.1:3080/api/health'],
    securityBoundary: 'Isolated bridge network with healthcheck probes',
    healthProbeUrl: '/api/cicd/staging-health',
  },
];

export const ARCH_EDGES: ArchEdge[] = [
  {
    id: 'e-shell-caddy',
    from: 'angular-shell',
    to: 'caddy-proxy',
    protocol: 'HTTP / REST',
    label: 'HTTPS / SPA',
    endpoint: '/* & /api/*',
    direction: 'bi',
    securityNote: 'Browser traffic terminates at proxy boundary',
  },
  {
    id: 'e-shell-hono',
    from: 'angular-shell',
    to: 'hono-gateway',
    protocol: 'HTTP / REST',
    label: 'REST API',
    endpoint: '/api/auth/*, /api/cicd/*, /api/uat/*',
    direction: 'bi',
    securityNote: 'Same-origin credentials & HttpOnly session cookies',
  },
  {
    id: 'e-nf-hono',
    from: 'native-federation',
    to: 'hono-gateway',
    protocol: 'Native Federation',
    label: 'remoteEntry.json',
    endpoint: '/api/genoffice/remoteEntry.json',
    direction: 'uni',
    dashed: true,
    securityNote: 'CORS allowlist + ETag caching',
  },
  {
    id: 'e-sentry-cli-srv',
    from: 'sentry-client',
    to: 'sentry-backend',
    protocol: 'SSE Stream',
    label: 'Errors & SSE',
    endpoint: '/api/observability/errors & /stream',
    direction: 'bi',
    securityNote: 'Rate-deduplicated reports + scrubbed headers',
  },
  {
    id: 'e-caddy-hono',
    from: 'caddy-proxy',
    to: 'hono-gateway',
    protocol: 'SDK / Proxy',
    label: 'SSR Proxy',
    endpoint: 'http://host-staging-ssr:3002',
    direction: 'uni',
    securityNote: 'Internal Docker bridge network only',
  },
  {
    id: 'e-caddy-go',
    from: 'caddy-proxy',
    to: 'go-backend',
    protocol: 'SDK / Proxy',
    label: 'API Proxy',
    endpoint: 'http://host-staging-api:8081',
    direction: 'uni',
    securityNote: 'Routes /api/* directly to Go server in prod',
  },
  {
    id: 'e-hono-ddd',
    from: 'hono-gateway',
    to: 'ddd-v1-gateway',
    protocol: 'HTTP / REST',
    label: 'Sub-router',
    endpoint: '/api/v1/*',
    direction: 'uni',
    securityNote: 'Bearer JWT required on protected routes',
  },
  {
    id: 'e-hono-go',
    from: 'hono-gateway',
    to: 'go-backend',
    protocol: 'SDK / Proxy',
    label: 'Proxy + Fallback',
    endpoint: 'GO_BACKEND_URL /health, /api/*',
    direction: 'uni',
    dashed: true,
    securityNote: '400ms timeout with graceful TypeScript fallback',
  },
  {
    id: 'e-hono-sentry',
    from: 'hono-gateway',
    to: 'sentry-backend',
    protocol: 'Sentry Envelope',
    label: 'app.onError',
    endpoint: 'In-process + @sentry/bun',
    direction: 'uni',
    securityNote: 'Automatic header/cookie redaction',
  },
  {
    id: 'e-hono-gemini',
    from: 'hono-gateway',
    to: 'gemini-proxy',
    protocol: 'HTTP / REST',
    label: 'AI Chat / Triage',
    endpoint: 'POST /api/ai/chat',
    direction: 'uni',
    securityNote: 'Server-side GEMINI_API_KEY only',
  },
  {
    id: 'e-go-sentry',
    from: 'go-backend',
    to: 'sentry-backend',
    protocol: 'Sentry Envelope',
    label: 'RecoverAndTrack',
    endpoint: 'Sentry v7 /api/<id>/envelope/',
    direction: 'uni',
    dashed: true,
    securityNote: 'Panic recovery + 5xx structured capture',
  },
  {
    id: 'e-go-appwrite',
    from: 'go-backend',
    to: 'appwrite-cloud',
    protocol: 'SDK / Proxy',
    label: 'Go SDK v7',
    endpoint: 'TablesDB, Storage, Messaging',
    direction: 'bi',
    securityNote: 'Centralized internal/appwrite singleton',
  },
  {
    id: 'e-hono-appwrite',
    from: 'hono-gateway',
    to: 'appwrite-cloud',
    protocol: 'SDK / Proxy',
    label: 'node-appwrite',
    endpoint: 'Users, Teams, Databases, Buckets',
    direction: 'bi',
    securityNote: 'Fallback SDK when Go backend is offline',
  },
  {
    id: 'e-ddd-turso',
    from: 'ddd-v1-gateway',
    to: 'turso-agentfs',
    protocol: 'HTTP / REST',
    label: 'State & Audit',
    endpoint: 'Edge SQL + CoW VFS',
    direction: 'bi',
    securityNote: 'Tenant-scoped queries & append-only logs',
  },
  {
    id: 'e-gha-docker',
    from: 'github-actions',
    to: 'docker-staging',
    protocol: 'CI/CD Pipeline',
    label: 'Deploy & Probe',
    endpoint: 'docker-compose.staging.yml',
    direction: 'uni',
    dashed: true,
    securityNote: 'SSH/Webhook deploy + /api/health gate',
  },
  {
    id: 'e-gha-sentry',
    from: 'github-actions',
    to: 'sentry-backend',
    protocol: 'Sentry Envelope',
    label: 'Release Tag',
    endpoint: 'sentry-cli releases finalize',
    direction: 'uni',
    dashed: true,
    securityNote: 'Token scoped to SENTRY_AUTH_TOKEN secret',
  },
  {
    id: 'e-gitlab-docker',
    from: 'gitlab-ci',
    to: 'docker-staging',
    protocol: 'CI/CD Pipeline',
    label: 'Staging Promote',
    endpoint: '/api/cicd/staging-health',
    direction: 'uni',
    dashed: true,
    securityNote: 'UAT sign-off required for production',
  },
  {
    id: 'e-rain-shell',
    from: 'webgl-atmosphere',
    to: 'angular-shell',
    protocol: 'HTTP / REST',
    label: 'Canvas Layer',
    endpoint: 'Local GPU Compositor',
    direction: 'uni',
    securityNote: 'Zero network calls',
  },
];
