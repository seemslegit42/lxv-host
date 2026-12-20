/**
 * Global Error Handler Middleware for Hono
 * Centralized error handling with structured responses
 */

import type { Context, Next } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ApplicationError } from '../../common/dtos/base.js';
import { createErrorResponse } from '../../common/dtos/base.js';

export class ApplicationErrorClass extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly details?: Record<string, unknown>;

  constructor(error: ApplicationError) {
    super(error.message);
    this.name = 'ApplicationError';
    this.code = error.code;
    this.statusCode = error.statusCode;
    this.details = error.details;
  }
}

export function createErrorMiddleware() {
  return async (c: Context, next: Next) => {
    try {
      await next();
      return;
    } catch (error) {
      // Log error with trace ID
      const traceId = c.get('traceId') ?? crypto.randomUUID();
      console.error(`[${traceId}] Error:`, error);

      // Handle known application errors
      if (error instanceof ApplicationErrorClass) {
        return c.json(
          createErrorResponse({
            code: error.code,
            message: error.message,
            statusCode: error.statusCode,
            details: error.details,
            timestamp: new Date().toISOString(),
            traceId,
          }),
          error.statusCode as ContentfulStatusCode,
        );
      }

      // Handle Hono validation errors
      if (error instanceof Error && error.name === 'ValidationError') {
        return c.json(
          createErrorResponse({
            code: 'VALIDATION_ERROR',
            message: error.message,
            statusCode: 400,
            timestamp: new Date().toISOString(),
            traceId,
          }),
          400,
        );
      }

      // Handle JWT errors
      if (
        error instanceof Error &&
        (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError')
      ) {
        return c.json(
          createErrorResponse({
            code: 'UNAUTHORIZED',
            message: 'Invalid or expired token',
            statusCode: 401,
            timestamp: new Date().toISOString(),
            traceId,
          }),
          401,
          { 'WWW-Authenticate': 'Bearer' },
        );
      }

      // Malformed JSON request bodies surface as SyntaxError from c.req.json()
      if (error instanceof SyntaxError) {
        return c.json(
          createErrorResponse({
            code: 'BAD_REQUEST',
            message: 'Malformed JSON request body',
            statusCode: 400,
            timestamp: new Date().toISOString(),
            traceId,
          }),
          400,
        );
      }

      // Handle unknown errors
      return c.json(
        createErrorResponse({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'An unexpected error occurred',
          statusCode: 500,
          timestamp: new Date().toISOString(),
          traceId,
        }),
        500,
      );
    }
  };
}

export function createNotFoundMiddleware() {
  return (c: Context) => {
    return c.json(
      {
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: `Route ${c.req.method} ${c.req.path} not found`,
          statusCode: 404,
          timestamp: new Date().toISOString(),
        },
      },
      404,
    );
  };
}

export function createRequestIdMiddleware() {
  return async (c: Context, next: Next) => {
    const traceId = c.req.header('x-trace-id') ?? crypto.randomUUID();
    c.set('traceId', traceId);
    c.res.headers.set('x-trace-id', traceId);
    await next();
  };
}
