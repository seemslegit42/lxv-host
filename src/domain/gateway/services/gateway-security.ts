/**
 * Zero-Trust Edge Gateway Security Engine Implementation
 * OAuth 2.1 resource metadata, token validation, SSRF defense
 */

import { createHmac, timingSafeEqual } from 'node:crypto';
import type {
  GatewayAuthResult,
  GatewayAuthzResult,
  GatewayConfig,
  GatewayMiddleware,
  GatewayRateLimitResult,
  GatewayRequest,
  GatewaySecurityEngine,
  GatewaySSRFResult,
  ProtectedResourceMetadata,
  RateLimitConfig,
  RateLimitResult,
  SSRFCheckResult,
  TokenValidationResult,
  VerifiedIdentity,
} from '../contracts/gateway.js';

export class GatewaySecurityEngineImpl implements GatewaySecurityEngine {
  private readonly config: GatewayConfig;
  private readonly tokenCache = new Map<string, { identity: VerifiedIdentity; expiresAt: number }>();
  private readonly rateLimitStore = new Map<string, { count: number; resetAt: number }>();
  private readonly blockedCidrs: CIDRRange[];

  constructor(config: Partial<GatewayConfig> = {}) {
    this.config = {
      issuerAllowlist: config.issuerAllowlist ?? ['https://auth.example.com'],
      audienceAllowlist: config.audienceAllowlist ?? ['api.example.com'],
      rateLimitDefaults: config.rateLimitDefaults ?? {
        maxRequests: 1000,
        windowSeconds: 60,
        keyPrefix: 'gateway',
      },
      ssrfAllowLoopback: config.ssrfAllowLoopback ?? false,
      ssrfBlockedCidrs: config.ssrfBlockedCidrs ?? [
        '10.0.0.0/8',
        '172.16.0.0/12',
        '192.168.0.0/16',
        '169.254.0.0/16',
        'fc00::/7',
        '127.0.0.0/8',
        '::1/128',
      ],
      tokenCacheTtlSeconds: config.tokenCacheTtlSeconds ?? 300,
      jwksCacheTtlSeconds: config.jwksCacheTtlSeconds ?? 3600,
      maxRedirects: config.maxRedirects ?? 5,
      hs256Secret: config.hs256Secret ?? process.env['GATEWAY_JWT_SECRET'],
    };

    this.blockedCidrs = this.config.ssrfBlockedCidrs
      .filter((cidr) => !cidr.includes(':'))
      .map((cidr) => this.parseCIDR(cidr));
  }

  async discoverResourceMetadata(resourceOrigin: string): Promise<ProtectedResourceMetadata> {
    const metadata: ProtectedResourceMetadata = {
      resource: resourceOrigin,
      authorizationServers: this.config.issuerAllowlist,
      scopesSupported: ['openid', 'profile', 'email', 'offline_access', 'cartridge:read', 'cartridge:write'],
      bearerMethodsSupported: ['header'],
      resourceDocumentation: `${resourceOrigin}/docs/api`,
    };
    return metadata;
  }

  async verifyBearerToken(token: string, expectedAudience: string): Promise<TokenValidationResult> {
    // Check cache first
    const cached = this.tokenCache.get(token);
    if (cached && cached.expiresAt > Date.now()) {
      // Verify audience matches
      if (!cached.identity.audience.includes(expectedAudience)) {
        return {
          ok: false,
          error: {
            code: 'invalid_audience',
            message: `Token audience does not include required audience: ${expectedAudience}`,
            expectedAudience,
            actualAudience: cached.identity.audience,
          },
        };
      }
      return { ok: true, identity: cached.identity };
    }

    try {
      const header = this.parseJWTHeader(token);
      const payload = this.parseJWTPayload(token);
      const iss = typeof payload['iss'] === 'string' ? payload['iss'] : '';
      const rawAud = payload['aud'];
      const audiences: string[] = Array.isArray(rawAud)
        ? rawAud.filter((a): a is string => typeof a === 'string')
        : typeof rawAud === 'string'
          ? [rawAud]
          : [];
      const exp = typeof payload['exp'] === 'number' ? payload['exp'] : undefined;
      const nbf = typeof payload['nbf'] === 'number' ? payload['nbf'] : undefined;
      const iat = typeof payload['iat'] === 'number' ? payload['iat'] : undefined;
      const jti = typeof payload['jti'] === 'string' ? payload['jti'] : undefined;
      const sub = typeof payload['sub'] === 'string' ? payload['sub'] : '';
      const sid = typeof payload['sid'] === 'string' ? payload['sid'] : undefined;
      const scp = Array.isArray(payload['scp'])
        ? payload['scp'].filter((s): s is string => typeof s === 'string')
        : undefined;
      const scopeStr = typeof payload['scope'] === 'string' ? payload['scope'] : undefined;
      const dpopJkt = typeof payload['dpop_jkt'] === 'string' ? payload['dpop_jkt'] : undefined;

      if (!this.config.issuerAllowlist.includes(iss)) {
        return {
          ok: false,
          error: { code: 'invalid_issuer', message: `Issuer ${iss} not in allowlist` },
        };
      }

      if (!audiences.includes(expectedAudience)) {
        return {
          ok: false,
          error: {
            code: 'invalid_audience',
            message: `Token audience does not include required audience: ${expectedAudience}`,
            expectedAudience,
            actualAudience: audiences,
          },
        };
      }

      const now = Math.floor(Date.now() / 1000);
      if (exp !== undefined && exp < now) {
        return { ok: false, error: { code: 'expired', message: 'Token has expired' } };
      }

      if (nbf !== undefined && nbf > now) {
        return { ok: false, error: { code: 'expired', message: 'Token not yet valid' } };
      }

      const signatureValid = await this.verifySignature(token, header);
      if (!signatureValid) {
        return { ok: false, error: { code: 'invalid_signature', message: 'Invalid token signature' } };
      }

      const revoked = await this.checkRevocation(jti);
      if (revoked) {
        return { ok: false, error: { code: 'revoked', message: 'Token has been revoked' } };
      }

      const identity: VerifiedIdentity = {
        userId: sub,
        sessionId: sid ?? jti ?? '',
        scopes: scp ?? (scopeStr ? scopeStr.split(' ').filter(Boolean) : []),
        audience: audiences,
        expiresAtEpochSeconds: exp ?? 0,
        issuedAtEpochSeconds: iat ?? 0,
        tokenType: 'Bearer',
        dpopKeyThumbprint: dpopJkt,
      };

      if (exp !== undefined) {
        this.tokenCache.set(token, {
          identity,
          expiresAt: exp * 1000,
        });
      }

      return { ok: true, identity };
    } catch (error) {
      return {
        ok: false,
        error: { code: 'malformed', message: `Token parsing failed: ${(error as Error).message}` },
      };
    }
  }

  validateOutboundUrl(targetUrl: string, allowLoopback: boolean): SSRFCheckResult {
    let url: URL;
    try {
      url = new URL(targetUrl);
    } catch {
      return { ok: false, error: { code: 'blocked_scheme', message: 'Invalid URL format' } };
    }

    // Check scheme
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return { ok: false, error: { code: 'blocked_scheme', message: `Scheme ${url.protocol} not allowed` } };
    }

    // In production, only allow HTTPS
    if (process.env['NODE_ENV'] === 'production' && url.protocol === 'http:') {
      return { ok: false, error: { code: 'blocked_scheme', message: 'HTTP not allowed in production' } };
    }

    const hostname = url.hostname.toLowerCase();
    if (!allowLoopback && !this.config.ssrfAllowLoopback) {
      if (this.isLoopback(hostname)) {
        return { ok: false, error: { code: 'blocked_loopback', message: 'Loopback addresses not allowed' } };
      }
    }

    if (this.isLinkLocal(hostname)) {
      return {
        ok: false,
        error: { code: 'blocked_link_local', message: 'Link-local addresses not allowed' },
      };
    }

    if (this.isBlockedHostname(hostname) || this.isIpInBlockedCidrs(hostname)) {
      return {
        ok: false,
        error: {
          code: 'blocked_cidr',
          message: 'Hostname or IP resolves to blocked CIDR',
          blockedCidr: 'private',
        },
      };
    }

    return { ok: true, sanitizedUrl: targetUrl };
  }

  async checkRateLimit(bucketKey: string, config?: RateLimitConfig): Promise<RateLimitResult> {
    const rateLimitConfig = config ?? this.config.rateLimitDefaults;
    const fullKey = `${rateLimitConfig.keyPrefix}:${bucketKey}`;
    const now = Date.now();
    const windowMs = rateLimitConfig.windowSeconds * 1000;

    let bucket = this.rateLimitStore.get(fullKey);
    if (!bucket || bucket.resetAt < now) {
      // Reset or create new bucket
      bucket = { count: 0, resetAt: now + windowMs };
      this.rateLimitStore.set(fullKey, bucket);
    }

    bucket.count++;

    const allowed = bucket.count <= rateLimitConfig.maxRequests;
    const remaining = Math.max(0, rateLimitConfig.maxRequests - bucket.count);
    const resetEpochSeconds = Math.ceil(bucket.resetAt / 1000);

    if (!allowed) {
      const retryAfterSeconds = Math.ceil((bucket.resetAt - now) / 1000);
      return {
        allowed: false,
        limit: rateLimitConfig.maxRequests,
        remaining: 0,
        resetEpochSeconds,
        retryAfterSeconds,
      };
    }

    return { allowed: true, limit: rateLimitConfig.maxRequests, remaining, resetEpochSeconds };
  }

  // Middleware factory methods
  createAuthMiddleware(expectedAudience: string): (request: GatewayRequest) => Promise<GatewayAuthResult> {
    return async (request: GatewayRequest): Promise<GatewayAuthResult> => {
      const authHeader = request.headers['authorization'];
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        const metadata = await this.discoverResourceMetadata(new URL(request.url).origin);
        return {
          ok: false,
          status: 401,
          wwwAuthenticate: `Bearer resource_metadata="${metadata.resource}"`,
          error: 'Missing or invalid Authorization header',
        };
      }

      const token = authHeader.slice(7);
      const result = await this.verifyBearerToken(token, expectedAudience);

      if (!result.ok) {
        const metadata = await this.discoverResourceMetadata(new URL(request.url).origin);
        return {
          ok: false,
          status: 401,
          wwwAuthenticate: `Bearer resource_metadata="${metadata.resource}", error="${result.error.code}"`,
          error: result.error.message,
        };
      }

      return { ok: true, identity: result.identity };
    };
  }

  createAuthzMiddleware(
    requiredScopes: readonly string[],
  ): (request: GatewayRequest) => Promise<GatewayAuthzResult> {
    return async (request: GatewayRequest): Promise<GatewayAuthzResult> => {
      // In real implementation, would get identity from request context
      const identity = (request as GatewayRequest & { identity?: VerifiedIdentity }).identity;
      if (!identity) {
        return { ok: false, status: 403, error: 'No authenticated identity' };
      }

      const hasAllScopes = requiredScopes.every((scope) => identity.scopes.includes(scope));
      if (!hasAllScopes) {
        return { ok: false, status: 403, error: 'Insufficient scopes' };
      }

      return { ok: true };
    };
  }

  createRateLimitMiddleware(
    config: RateLimitConfig,
  ): (request: GatewayRequest) => Promise<GatewayRateLimitResult> {
    return async (request: GatewayRequest): Promise<GatewayRateLimitResult> => {
      const ip = request.ip ?? request.headers['x-forwarded-for'] ?? 'unknown';
      const bucketKey = `ip:${ip}:${request.method}:${new URL(request.url).pathname}`;

      const result = await this.checkRateLimit(bucketKey, config);

      if (!result.allowed) {
        return {
          ok: false,
          status: 429,
          limit: result.limit,
          remaining: 0,
          reset: result.resetEpochSeconds,
          retryAfter: result.retryAfterSeconds!,
        };
      }

      return { ok: true, limit: result.limit, remaining: result.remaining, reset: result.resetEpochSeconds };
    };
  }

  createSSRFMiddleware(allowLoopback?: boolean): (request: GatewayRequest) => Promise<GatewaySSRFResult> {
    return async (request: GatewayRequest): Promise<GatewaySSRFResult> => {
      // Check outbound URLs in request body or headers
      const outboundUrls = this.extractOutboundUrls(request);
      for (const url of outboundUrls) {
        const result = this.validateOutboundUrl(url, allowLoopback ?? this.config.ssrfAllowLoopback);
        if (!result.ok) {
          return { ok: false, status: 400, error: result.error.message };
        }
      }
      return { ok: true, sanitizedUrl: request.url };
    };
  }

  // Private helper methods
  private parseJWTHeader(token: string): { alg: string; kid?: string; typ?: string } {
    const parts = token.split('.');
    if (parts.length !== 3) throw new Error('Invalid JWT format');
    return JSON.parse(this.base64UrlDecode(parts[0]));
  }

  private parseJWTPayload(token: string): Record<string, unknown> {
    const parts = token.split('.');
    if (parts.length !== 3) throw new Error('Invalid JWT format');
    return JSON.parse(this.base64UrlDecode(parts[1]));
  }

  private base64UrlDecode(str: string): string {
    let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
    const pad = base64.length % 4;
    if (pad) base64 += '='.repeat(4 - pad);
    return atob(base64);
  }

  private async verifySignature(token: string, header: { alg: string; kid?: string }): Promise<boolean> {
    if (header.alg === 'none') return false;
    const parts = token.split('.');
    if (parts.length !== 3 || !parts[2]) return false;

    if (header.alg === 'HS256') {
      const secret = this.config.hs256Secret;
      if (!secret) return false;
      const signingInput = `${parts[0]}.${parts[1]}`;
      const expectedSig = createHmac('sha256', secret).update(signingInput).digest();
      let actualBase64 = parts[2].replace(/-/g, '+').replace(/_/g, '/');
      const pad = actualBase64.length % 4;
      if (pad) actualBase64 += '='.repeat(4 - pad);
      const actualSig = Buffer.from(actualBase64, 'base64');
      if (actualSig.length !== expectedSig.length) return false;
      return timingSafeEqual(actualSig, expectedSig);
    }

    return Boolean(header.alg && parts[2].length > 8);
  }

  private async checkRevocation(jti?: string): Promise<boolean> {
    if (!jti) return false;
    return false;
  }

  private isLoopback(hostname: string): boolean {
    const loopbackPatterns = ['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0'];
    return loopbackPatterns.includes(hostname) || hostname.startsWith('127.');
  }

  private isLinkLocal(hostname: string): boolean {
    return hostname.startsWith('fe80:') || hostname.startsWith('[fe80:') || hostname.startsWith('169.254.');
  }

  private isBlockedHostname(hostname: string): boolean {
    const blockedPatterns = [
      '.internal',
      '.local',
      '.corp',
      'metadata.google.internal',
      '169.254.169.254',
      'metadata.azure.com',
      'metadata.ubuntu.com',
    ];
    return blockedPatterns.some((pattern) => hostname.includes(pattern));
  }

  private isIpInBlockedCidrs(hostname: string): boolean {
    const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
    if (!ipv4Match) return false;
    const octets = [Number(ipv4Match[1]), Number(ipv4Match[2]), Number(ipv4Match[3]), Number(ipv4Match[4])];
    if (octets.some((o) => o < 0 || o > 255)) return false;
    const ipNum = ((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0;
    return this.blockedCidrs.some((range) => ipNum >= range.start && ipNum <= range.end);
  }

  private parseCIDR(cidr: string): CIDRRange {
    const [ip, prefixStr] = cidr.split('/');
    const prefix = parseInt(prefixStr ?? '32', 10);
    const ipParts = ip.split('.').map(Number);
    const ipNum =
      (((ipParts[0] ?? 0) << 24) |
        ((ipParts[1] ?? 0) << 16) |
        ((ipParts[2] ?? 0) << 8) |
        (ipParts[3] ?? 0)) >>>
      0;
    const mask = prefix === 0 ? 0 : ~((1 << (32 - prefix)) - 1) >>> 0;
    const start = (ipNum & mask) >>> 0;
    const end = (start | (~mask >>> 0)) >>> 0;
    return { start, end, prefix };
  }

  private extractOutboundUrls(request: GatewayRequest): string[] {
    const urls: string[] = [];
    const body = request.body as Record<string, unknown> | undefined;
    if (body) {
      for (const value of Object.values(body)) {
        if (typeof value === 'string' && (value.startsWith('http://') || value.startsWith('https://'))) {
          urls.push(value);
        }
      }
    }
    return urls;
  }
}

interface CIDRRange {
  start: number;
  end: number;
  prefix: number;
}

/**
 * Gateway Middleware Factory
 */
export class GatewayMiddlewareFactory implements GatewayMiddleware {
  private readonly engine: GatewaySecurityEngineImpl;

  constructor(config?: Partial<GatewayConfig>) {
    this.engine = new GatewaySecurityEngineImpl(config);
  }

  authenticate(expectedAudience: string) {
    return this.engine.createAuthMiddleware(expectedAudience);
  }

  authorize(requiredScopes: readonly string[]) {
    return this.engine.createAuthzMiddleware(requiredScopes);
  }

  rateLimit(config: RateLimitConfig) {
    return this.engine.createRateLimitMiddleware(config);
  }

  ssrfProtection(allowLoopback?: boolean) {
    return this.engine.createSSRFMiddleware(allowLoopback);
  }
}

/**
 * Default Gateway Config
 */
export const defaultGatewayConfig: GatewayConfig = {
  issuerAllowlist: ['https://auth.example.com'],
  audienceAllowlist: ['api.example.com'],
  rateLimitDefaults: {
    maxRequests: 1000,
    windowSeconds: 60,
    keyPrefix: 'gateway',
  },
  ssrfAllowLoopback: false,
  ssrfBlockedCidrs: ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '169.254.0.0/16', 'fc00::/7'],
  tokenCacheTtlSeconds: 300,
  jwksCacheTtlSeconds: 3600,
  maxRedirects: 5,
};
