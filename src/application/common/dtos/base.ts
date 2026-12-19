/**
 * Base DTOs and Common Types
 * Shared across all application services for consistent API contracts
 */

export type Result<T, E = ApplicationError> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

export type ApplicationError = Readonly<{
  readonly code: string;
  readonly message: string;
  readonly statusCode: number;
  readonly details?: Record<string, unknown>;
  readonly timestamp: string;
  readonly traceId?: string;
}>;

export type PaginatedResponse<T> = Readonly<{
  readonly data: readonly T[];
  readonly pagination: {
    readonly page: number;
    readonly pageSize: number;
    readonly totalItems: number;
    readonly totalPages: number;
  };
}>;

export type CursorPaginationResponse<T> = Readonly<{
  readonly data: readonly T[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}>;

export type HealthCheckResponse = Readonly<{
  readonly status: 'healthy' | 'degraded' | 'unhealthy';
  readonly timestamp: string;
  readonly version: string;
  readonly uptimeMs: number;
  readonly dependencies: Readonly<Record<string, DependencyHealth>>;
}>;

export type DependencyHealth = Readonly<{
  readonly status: 'healthy' | 'degraded' | 'unhealthy';
  readonly latencyMs?: number;
  readonly message?: string;
}>;

export type ApiResponse<T> = Readonly<{
  readonly success: boolean;
  readonly data?: T;
  readonly error?: ApplicationError;
  readonly meta?: ResponseMeta;
}>;

export type ResponseMeta = Readonly<{
  readonly timestamp: string;
  readonly traceId?: string;
  readonly requestId?: string;
  readonly rateLimit?: {
    readonly limit: number;
    readonly remaining: number;
    readonly reset: number;
  };
}>;

export function createSuccessResponse<T>(data: T, meta?: ResponseMeta): ApiResponse<T> {
  return {
    success: true,
    data,
    meta: meta ?? { timestamp: new Date().toISOString() },
  };
}

export function createErrorResponse(error: ApplicationError, meta?: ResponseMeta): ApiResponse<never> {
  return {
    success: false,
    error,
    meta: meta ?? { timestamp: new Date().toISOString() },
  };
}

export function createPaginatedResponse<T>(
  data: readonly T[],
  page: number,
  pageSize: number,
  totalItems: number,
): PaginatedResponse<T> {
  return {
    data,
    pagination: {
      page,
      pageSize,
      totalItems,
      totalPages: Math.ceil(totalItems / pageSize),
    },
  };
}

export function createCursorResponse<T>(
  data: readonly T[],
  nextCursor: string | null,
): CursorPaginationResponse<T> {
  return {
    data,
    nextCursor,
    hasMore: nextCursor !== null,
  };
}
