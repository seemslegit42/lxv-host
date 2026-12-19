/**
 * Gateway Application Layer - Public API
 */

// DTOs
export * from './dtos/gateway.dtos.js';
export {
  createAuthMiddleware,
  createRateLimitMiddleware,
  createRequireScopesMiddleware,
  createSSRFMiddleware,
} from './middleware/auth.middleware.js';
// Middleware
export {
  type ApplicationErrorClass,
  createErrorMiddleware,
  createNotFoundMiddleware,
  createRequestIdMiddleware,
} from './middleware/error-handler.middleware.js';
// Routes
export { createGatewayRoutes, type GatewayRouteConfig } from './routes/gateway.routes.js';
// Server
export { createGatewayServer, GatewayServer, type GatewayServerConfig } from './server.js';
export type { GatewayApplicationService } from './services/gateway-application.service.js';
// Services
export { GatewayApplicationServiceImpl } from './services/gateway-application.service.js';
