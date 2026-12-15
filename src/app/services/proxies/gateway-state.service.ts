/**
 * Gateway State Management Service
 * Reactive state management for gateway security in Angular shell
 */

import { Injectable, inject, signal, computed, effect } from '@angular/core';
import { ApiClientService } from './api-client.service';

export interface VerifiedIdentity {
  userId: string;
  sessionId: string;
  scopes: readonly string[];
  audience: readonly string[];
  expiresAtEpochSeconds: number;
  issuedAtEpochSeconds: number;
  tokenType: 'Bearer' | 'DPoP';
  dpopKeyThumbprint?: string;
}

export interface ResourceMetadata {
  resource: string;
  authorizationServers: readonly string[];
  scopesSupported: readonly string[];
  bearerMethodsSupported?: readonly string[];
  resourceDocumentation?: string;
}

export interface RateLimitInfo {
  limit: number;
  remaining: number;
  reset: number;
  retryAfter?: number;
}

export interface SSRFValidationResult {
  ok: boolean;
  sanitizedUrl?: string;
  error?: {
    code: string;
    message: string;
  };
}

@Injectable({ providedIn: 'root' })
export class GatewayStateService {
  private readonly api = inject(ApiClientService);

  private readonly _identity = signal<VerifiedIdentity | null>(null);
  private readonly _resourceMetadata = signal<ResourceMetadata | null>(null);
  private readonly _rateLimit = signal<RateLimitInfo | null>(null);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly identity = computed(() => this._identity());
  readonly resourceMetadata = computed(() => this._resourceMetadata());
  readonly rateLimit = computed(() => this._rateLimit());
  readonly loading = computed(() => this._loading());
  readonly error = computed(() => this._error());

  readonly isAuthenticated = computed(() => this._identity() !== null);
  readonly userId = computed(() => this._identity()?.userId ?? null);
  readonly scopes = computed(() => this._identity()?.scopes ?? []);
  readonly tokenExpiry = computed(() => {
    const exp = this._identity()?.expiresAtEpochSeconds;
    return exp ? exp * 1000 : null;
  });
  readonly isTokenExpired = computed(() => {
    const expiry = this.tokenExpiry();
    return expiry !== null && Date.now() >= expiry;
  });

  async validateToken(token: string, expectedAudience: string): Promise<boolean> {
    this._loading.set(true);
    this._error.set(null);

    try {
      const response = await this.api.gateway
        .validateToken<{ ok: boolean; value?: VerifiedIdentity; error?: { code: string; message: string } }>(
          token,
          expectedAudience,
        )
        .toPromise();
      if (response?.success && response.data?.ok && response.data.value) {
        this._identity.set(response.data.value);
        return true;
      }
      this._error.set(response?.data?.error?.message ?? 'Token validation failed');
      return false;
    } catch (error) {
      this._error.set(error instanceof Error ? error.message : 'Token validation failed');
      return false;
    } finally {
      this._loading.set(false);
    }
  }

  async loadResourceMetadata(origin: string): Promise<void> {
    try {
      const response = await this.api.gateway.getMetadata<ResourceMetadata>(origin).toPromise();
      if (response?.success && response.data) {
        this._resourceMetadata.set(response.data);
      }
    } catch (error) {
      console.error('Failed to load resource metadata:', error);
    }
  }

  async checkRateLimit(
    bucketKey: string,
    config?: Record<string, unknown>,
  ): Promise<RateLimitInfo | null> {
    try {
      const response = await this.api.gateway.checkRateLimit<RateLimitInfo>(bucketKey, config).toPromise();
      if (response?.success && response.data) {
        this._rateLimit.set(response.data);
        return response.data;
      }
      return null;
    } catch (error) {
      console.error('Rate limit check failed:', error);
      return null;
    }
  }

  async validateOutboundUrl(targetUrl: string, allowLoopback = false): Promise<SSRFValidationResult | null> {
    try {
      const response = await this.api.gateway.validateUrl(targetUrl, allowLoopback).toPromise();
      if (response?.success && response.data) {
        return response.data;
      }
      return { ok: false, error: response?.data?.error };
    } catch (error) {
      return {
        ok: false,
        error: { code: 'ERROR', message: error instanceof Error ? error.message : 'Unknown error' },
      };
    }
  }

  async getConfig(): Promise<Record<string, unknown> | null> {
    try {
      const response = await this.api.gateway.getConfig().toPromise();
      if (response?.success && response.data) {
        return response.data;
      }
      return null;
    } catch (error) {
      console.error('Failed to get gateway config:', error);
      return null;
    }
  }

  async getJWKS(): Promise<Record<string, unknown> | null> {
    try {
      const response = await this.api.gateway.getJWKS().toPromise();
      if (response?.success && response.data) {
        return response.data;
      }
      return null;
    } catch (error) {
      console.error('Failed to get JWKS:', error);
      return null;
    }
  }

  setIdentity(identity: VerifiedIdentity | null): void {
    this._identity.set(identity);
  }

  hasScope(scope: string): boolean {
    return this._identity()?.scopes.includes(scope) ?? false;
  }

  hasAllScopes(scopes: string[]): boolean {
    const userScopes = this._identity()?.scopes ?? [];
    return scopes.every((scope) => userScopes.includes(scope));
  }

  hasAnyScope(scopes: string[]): boolean {
    const userScopes = this._identity()?.scopes ?? [];
    return scopes.some((scope) => userScopes.includes(scope));
  }

  clearIdentity(): void {
    this._identity.set(null);
  }

  // Auto-refresh token expiry check
  constructor() {
    effect(() => {
      if (this.isTokenExpired()) {
        // Token expired - could trigger refresh
        console.warn('Authentication token has expired');
      }
    });
  }
}
