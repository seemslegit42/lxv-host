/**
 * Zero-Trust Edge Gateway Contracts
 * OAuth 2.1 resource metadata, token validation, SSRF defense
 */

export type ProtectedResourceMetadata = Readonly<{
  readonly resource: string;
  readonly authorizationServers: readonly string[];
  readonly scopesSupported: readonly string[];
  readonly bearerMethodsSupported?: readonly string[];
  readonly resourceDocumentation?: string;
}>;

export type VerifiedIdentity = Readonly<{
  readonly userId: string;
  readonly sessionId: string;
  readonly scopes: readonly string[];
  readonly audience: readonly string[];
  readonly expiresAtEpochSeconds: number;
  readonly issuedAtEpochSeconds: number;
  readonly tokenType: 'Bearer' | 'DPoP';
  readonly dpopKeyThumbprint?: string;
}>;

export type TokenValidationResult = Readonly<
  | { readonly ok: true; readonly identity: VerifiedIdentity }
  | { readonly ok: false; readonly error: TokenValidationError }
>;

export type TokenValidationError =
  | { readonly code: 'expired'; readonly message: string }
  | { readonly code: 'invalid_signature'; readonly message: string }
  | {
      readonly code: 'invalid_audience';
      readonly message: string;
      readonly expectedAudience: string;
      readonly actualAudience: readonly string[];
    }
  | { readonly code: 'invalid_issuer'; readonly message: string }
  | { readonly code: 'revoked'; readonly message: string }
  | { readonly code: 'malformed'; readonly message: string }
  | { readonly code: 'introspection_failed'; readonly message: string };

export type RateLimitConfig = Readonly<{
  readonly maxRequests: number;
  readonly windowSeconds: number;
  readonly keyPrefix: string;
}>;

export type RateLimitResult = Readonly<{
  readonly allowed: boolean;
  readonly limit: number;
  readonly remaining: number;
  readonly resetEpochSeconds: number;
  readonly retryAfterSeconds?: number;
}>;

export type SSRFCheckResult = Readonly<
  { readonly ok: true; readonly sanitizedUrl: string } | { readonly ok: false; readonly error: SSRFError }
>;

export type SSRFError =
  | { readonly code: 'blocked_scheme'; readonly message: string }
  | { readonly code: 'blocked_cidr'; readonly message: string; readonly blockedCidr: string }
  | { readonly code: 'blocked_loopback'; readonly message: string }
  | { readonly code: 'blocked_link_local'; readonly message: string }
  | { readonly code: 'redirect_loop'; readonly message: string; readonly redirectCount: number }
  | { readonly code: 'dns_rebind'; readonly message: string };

export interface GatewaySecurityEngine {
  discoverResourceMetadata(resourceOrigin: string): Promise<ProtectedResourceMetadata>;
  verifyBearerToken(token: string, expectedAudience: string): Promise<TokenValidationResult>;
  validateOutboundUrl(targetUrl: string, allowLoopback: boolean): SSRFCheckResult;
  checkRateLimit(bucketKey: string, config?: RateLimitConfig): Promise<RateLimitResult>;
}

export interface GatewayMiddleware {
  authenticate(expectedAudience: string): (request: GatewayRequest) => Promise<GatewayAuthResult>;
  authorize(requiredScopes: readonly string[]): (request: GatewayRequest) => Promise<GatewayAuthzResult>;
  rateLimit(config: RateLimitConfig): (request: GatewayRequest) => Promise<GatewayRateLimitResult>;
  ssrfProtection(allowLoopback?: boolean): (request: GatewayRequest) => Promise<GatewaySSRFResult>;
}

export type GatewayRequest = Readonly<{
  readonly method: string;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: unknown;
  readonly ip?: string;
}>;

export type GatewayAuthResult = Readonly<
  | { readonly ok: true; readonly identity: VerifiedIdentity }
  | { readonly ok: false; readonly status: 401; readonly wwwAuthenticate: string; readonly error: string }
>;

export type GatewayAuthzResult = Readonly<
  { readonly ok: true } | { readonly ok: false; readonly status: 403; readonly error: string }
>;

export type GatewayRateLimitResult = Readonly<
  | { readonly ok: true; readonly limit: number; readonly remaining: number; readonly reset: number }
  | {
      readonly ok: false;
      readonly status: 429;
      readonly limit: number;
      readonly remaining: 0;
      readonly reset: number;
      readonly retryAfter: number;
    }
>;

export type GatewaySSRFResult = Readonly<
  | { readonly ok: true; readonly sanitizedUrl: string }
  | { readonly ok: false; readonly status: 400; readonly error: string }
>;

export interface JWKSProvider {
  getJWKS(issuer: string): Promise<JWKS>;
  getKey(issuer: string, kid: string): Promise<CryptoKey | null>;
}

export type JWKS = Readonly<{
  readonly keys: readonly JWK[];
}>;

export type JWK = Readonly<{
  readonly kty: string;
  readonly use?: string;
  readonly kid?: string;
  readonly alg?: string;
  readonly n?: string;
  readonly e?: string;
  readonly x?: string;
  readonly y?: string;
  readonly crv?: string;
}>;

export type GatewayConfig = Readonly<{
  readonly issuerAllowlist: readonly string[];
  readonly audienceAllowlist: readonly string[];
  readonly rateLimitDefaults: RateLimitConfig;
  readonly ssrfAllowLoopback: boolean;
  readonly ssrfBlockedCidrs: readonly string[];
  readonly tokenCacheTtlSeconds: number;
  readonly jwksCacheTtlSeconds: number;
  readonly maxRedirects: number;
  readonly hs256Secret?: string;
}>;
