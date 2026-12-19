/**
 * Zero-Trust Gateway Application DTOs
 * Data Transfer Objects for gateway security API
 */

import type {
  GatewayConfig,
  JWKS,
  ProtectedResourceMetadata,
  RateLimitConfig,
  RateLimitResult,
  SSRFCheckResult,
  TokenValidationResult,
} from '../../../domain/gateway/index.js';

export type TokenValidationRequest = Readonly<{
  readonly token: string;
  readonly expectedAudience: string;
}>;

export type TokenValidationResponse = TokenValidationResult;

export type ResourceMetadataResponse = ProtectedResourceMetadata;

export type RateLimitCheckRequest = Readonly<{
  readonly bucketKey: string;
  readonly config?: RateLimitConfig;
}>;

export type RateLimitCheckResponse = RateLimitResult;

export type SSRFValidationRequest = Readonly<{
  readonly targetUrl: string;
  readonly allowLoopback?: boolean;
}>;

export type SSRFValidationResponse = SSRFCheckResult;

export type GatewayConfigUpdateRequest = Partial<GatewayConfig>;

export type GatewayConfigResponse = GatewayConfig;

export type JWKSResponse = JWKS;

// DTO mappers
export function toTokenValidationRequest(dto: TokenValidationRequest): Readonly<{
  readonly token: string;
  readonly expectedAudience: string;
}> {
  return dto;
}

export function toRateLimitConfigDto(config: RateLimitConfig): RateLimitConfig {
  return config;
}

export function toSSRFValidationRequest(dto: SSRFValidationRequest): Readonly<{
  readonly targetUrl: string;
  readonly allowLoopback?: boolean;
}> {
  return dto;
}
