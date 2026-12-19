/**
 * Zero-Trust Edge Gateway Domain - Public API
 */

// Contracts
export type {
  GatewayAuthResult,
  GatewayAuthzResult,
  GatewayConfig,
  GatewayMiddleware,
  GatewayRateLimitResult,
  GatewayRequest,
  GatewaySecurityEngine,
  GatewaySSRFResult,
  JWK,
  JWKS,
  JWKSProvider,
  ProtectedResourceMetadata,
  RateLimitConfig,
  RateLimitResult,
  SSRFCheckResult,
  SSRFError,
  TokenValidationError,
  TokenValidationResult,
  VerifiedIdentity,
} from './contracts/gateway.js';

// Services
export {
  defaultGatewayConfig,
  GatewayMiddlewareFactory,
  GatewaySecurityEngineImpl,
} from './services/gateway-security.js';
