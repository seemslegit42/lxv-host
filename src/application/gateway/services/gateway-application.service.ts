/**
 * Gateway Application Service
 * Orchestrates gateway security use cases, bridging domain and infrastructure
 */

import type {
  GatewaySecurityEngine,
  GatewayConfig,
} from '../../../domain/gateway/index.js';
import type {
  TokenValidationRequest,
  TokenValidationResponse,
  ResourceMetadataResponse,
  RateLimitCheckRequest,
  RateLimitCheckResponse,
  SSRFValidationRequest,
  SSRFValidationResponse,
  GatewayConfigUpdateRequest,
  GatewayConfigResponse,
  JWKSResponse,
} from '../dtos/gateway.dtos.js';
import type { Result, ApplicationError } from '../../common/dtos/base.js';

export interface GatewayApplicationService {
  validateToken(request: TokenValidationRequest): Promise<Result<TokenValidationResponse, ApplicationError>>;
  getResourceMetadata(resourceOrigin: string): Promise<Result<ResourceMetadataResponse, ApplicationError>>;
  checkRateLimit(request: RateLimitCheckRequest): Promise<Result<RateLimitCheckResponse, ApplicationError>>;
  validateOutboundUrl(
    request: SSRFValidationRequest,
  ): Promise<Result<SSRFValidationResponse, ApplicationError>>;
  getConfig(): Promise<Result<GatewayConfigResponse, ApplicationError>>;
  updateConfig(request: GatewayConfigUpdateRequest): Promise<Result<GatewayConfigResponse, ApplicationError>>;
  getJWKS(): Promise<Result<JWKSResponse, ApplicationError>>;
}

export class GatewayApplicationServiceImpl implements GatewayApplicationService {
  private readonly engine: GatewaySecurityEngine;
  private config: GatewayConfig;

  constructor(engine: GatewaySecurityEngine, initialConfig: GatewayConfig) {
    this.engine = engine;
    this.config = initialConfig;
  }

  async validateToken(
    request: TokenValidationRequest,
  ): Promise<Result<TokenValidationResponse, ApplicationError>> {
    try {
      const result = await this.engine.verifyBearerToken(request.token, request.expectedAudience);
      return { ok: true, value: result };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'TOKEN_VALIDATION_FAILED',
          message: `Token validation failed: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async getResourceMetadata(
    resourceOrigin: string,
  ): Promise<Result<ResourceMetadataResponse, ApplicationError>> {
    try {
      const metadata = await this.engine.discoverResourceMetadata(resourceOrigin);
      return { ok: true, value: metadata };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'METADATA_DISCOVERY_FAILED',
          message: `Failed to discover resource metadata: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async checkRateLimit(
    request: RateLimitCheckRequest,
  ): Promise<Result<RateLimitCheckResponse, ApplicationError>> {
    try {
      const result = await this.engine.checkRateLimit(request.bucketKey, request.config);
      return { ok: true, value: result };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'RATE_LIMIT_CHECK_FAILED',
          message: `Rate limit check failed: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async validateOutboundUrl(
    request: SSRFValidationRequest,
  ): Promise<Result<SSRFValidationResponse, ApplicationError>> {
    try {
      const result = this.engine.validateOutboundUrl(request.targetUrl, request.allowLoopback ?? false);
      return { ok: true, value: result };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'SSRF_VALIDATION_FAILED',
          message: `SSRF validation failed: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async getConfig(): Promise<Result<GatewayConfigResponse, ApplicationError>> {
    return { ok: true, value: this.config };
  }

  async updateConfig(
    request: GatewayConfigUpdateRequest,
  ): Promise<Result<GatewayConfigResponse, ApplicationError>> {
    this.config = { ...this.config, ...request };
    return { ok: true, value: this.config };
  }

  async getJWKS(): Promise<Result<JWKSResponse, ApplicationError>> {
    // In real implementation, would fetch from JWKS provider
    // For now, return mock JWKS
    return {
      ok: true,
      value: {
        keys: [
          {
            kty: 'RSA',
            use: 'sig',
            kid: 'key-1',
            alg: 'RS256',
            n: 'mock-modulus',
            e: 'AQAB',
          },
        ],
      },
    };
  }
}
