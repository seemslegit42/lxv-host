/**
 * Typed API Client Service
 * Provides type-safe HTTP client for gateway API communication
 */

import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams, HttpErrorResponse } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError, retry, timeout } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

export interface ApiError {
  code: string;
  message: string;
  statusCode: number;
  details?: Record<string, unknown>;
  timestamp: string;
  traceId?: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: ApiError;
  meta?: {
    timestamp: string;
    traceId?: string;
    requestId?: string;
  };
}

export interface PaginatedResponse<T> {
  data: readonly T[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
}

@Injectable({ providedIn: 'root' })
export class ApiClientService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl ?? '/api/v1';

  private getHeaders(): HttpHeaders {
    const token = this.getAuthToken();
    return new HttpHeaders({
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'X-Trace-ID': crypto.randomUUID(),
    });
  }

  private getAuthToken(): string | null {
    // In real implementation, get from auth service or storage
    return sessionStorage.getItem('auth_token');
  }

  private handleError(error: HttpErrorResponse): Observable<never> {
    let message = 'An unexpected error occurred';
    if (error.error instanceof ErrorEvent) {
      message = `Client error: ${error.error.message}`;
    } else {
      message = error.error?.error?.message ?? `Server error: ${error.status}`;
    }
    return throwError(() => ({
      code: error.error?.error?.code ?? 'UNKNOWN_ERROR',
      message,
      statusCode: error.status,
      timestamp: new Date().toISOString(),
    }));
  }

  // Generic request methods
  get<T>(path: string, params?: Record<string, string | number | boolean>): Observable<ApiResponse<T>> {
    const httpParams = new HttpParams({ fromObject: params as Record<string, string> });
    return this.http
      .get<ApiResponse<T>>(`${this.baseUrl}${path}`, {
        headers: this.getHeaders(),
        params: httpParams,
      })
      .pipe(timeout(30000), retry({ count: 2, delay: 1000 }), catchError(this.handleError.bind(this)));
  }

  post<T>(path: string, body: unknown, params?: Record<string, string>): Observable<ApiResponse<T>> {
    const httpParams = new HttpParams({ fromObject: params as Record<string, string> });
    return this.http
      .post<ApiResponse<T>>(`${this.baseUrl}${path}`, body, {
        headers: this.getHeaders(),
        params: httpParams,
      })
      .pipe(timeout(60000), catchError(this.handleError.bind(this)));
  }

  put<T>(path: string, body: unknown): Observable<ApiResponse<T>> {
    return this.http
      .put<ApiResponse<T>>(`${this.baseUrl}${path}`, body, {
        headers: this.getHeaders(),
      })
      .pipe(timeout(60000), catchError(this.handleError.bind(this)));
  }

  patch<T>(path: string, body: unknown): Observable<ApiResponse<T>> {
    return this.http
      .patch<ApiResponse<T>>(`${this.baseUrl}${path}`, body, {
        headers: this.getHeaders(),
      })
      .pipe(timeout(60000), catchError(this.handleError.bind(this)));
  }

  delete<T>(path: string): Observable<ApiResponse<T>> {
    return this.http
      .delete<ApiResponse<T>>(`${this.baseUrl}${path}`, {
        headers: this.getHeaders(),
      })
      .pipe(timeout(30000), catchError(this.handleError.bind(this)));
  }

  // Cartridge API
  cartridges = {
    list: <T = Record<string, unknown>>(params?: {
      state?: string;
      page?: number;
      pageSize?: number;
      sortBy?: string;
      sortOrder?: 'asc' | 'desc';
    }) => this.get<PaginatedResponse<T>>('/cartridges', params as Record<string, string>),

    get: <T = Record<string, unknown>>(cartridgeId: string) => this.get<T>(`/cartridges/${cartridgeId}`),

    provision: <T = { cartridgeId: string }>(data: unknown) => this.post<T>('/cartridges', data),

    update: <T = Record<string, unknown>>(cartridgeId: string, data: unknown) =>
      this.patch<T>(`/cartridges/${cartridgeId}`, data),

    wake: <T = Record<string, unknown>>(cartridgeId: string) =>
      this.post<T>(`/cartridges/${cartridgeId}/wake`, {}),

    hibernate: <T = { hibernatedCartridgeIds: string[] }>(cutoffTimestamp: number) =>
      this.post<T>('/cartridges/hibernate', { cutoffTimestamp }),

    teardown: <T = Record<string, unknown>>(cartridgeId: string) => this.delete<T>(`/cartridges/${cartridgeId}`),

    health: <T = Record<string, unknown>>(cartridgeId: string) =>
      this.get<T>(`/cartridges/${cartridgeId}/health`),
  };

  // Vault API
  vaults = {
    list: () => this.get<readonly string[]>('/vaults'),

    create: <T = Record<string, unknown>>(data: unknown) => this.post<T>('/vaults', data),

    open: <T = Record<string, unknown>>(vaultId: string, data: unknown) =>
      this.post<T>(`/vaults/${vaultId}/open`, data),

    close: <T = Record<string, unknown>>(vaultId: string) => this.post<T>(`/vaults/${vaultId}/close`, {}),

    transaction: <T = { affectedRows: number }>(
      vaultId: string,
      statements: readonly { sql: string; params?: readonly unknown[] }[],
    ) => this.post<T>(`/vaults/${vaultId}/transaction`, { statements }),

    query: <T = { data: Record<string, unknown>[] }>(
      vaultId: string,
      sql: string,
      params?: readonly unknown[],
    ) => this.post<T>(`/vaults/${vaultId}/query`, { sql, params }),

    searchVectors: <T = { results: Record<string, unknown>[] }>(
      vaultId: string,
      data: {
        table: string;
        vectorColumn: string;
        queryVectorJson: string;
        topK: number;
        distanceFn?: string;
      },
    ) => this.post<T>(`/vaults/${vaultId}/vectors/search`, data),

    createTable: <T = Record<string, unknown>>(vaultId: string, schema: unknown) =>
      this.post<T>(`/vaults/${vaultId}/tables`, { schema }),

    migrate: <T = number>(vaultId: string, migrations: readonly unknown[]) =>
      this.post<T>(`/vaults/${vaultId}/migrate`, { migrations }),

    health: <T = Record<string, unknown>>(vaultId: string) => this.get<T>(`/vaults/${vaultId}/health`),
  };

  // Federation API
  federation = {
    registerRemote: <T = Record<string, unknown>>(data: unknown) => this.post<T>('/federation/remotes', data),

    unregisterRemote: <T = Record<string, unknown>>(remoteName: string) =>
      this.delete<T>(`/federation/remotes/${remoteName}`),

    getImportMap: <T = Record<string, unknown>>() => this.get<T>('/federation/import-map'),

    loadModule: <T = { module: unknown }>(remoteName: string, exposedKey: string) =>
      this.post<T>('/federation/modules/load', { remoteName, exposedKey }),

    unmountRemote: <T = Record<string, unknown>>(remoteName: string) =>
      this.post<T>(`/federation/remotes/${remoteName}/unmount`, {}),

    getMountState: <T = Record<string, unknown>>(remoteName: string) =>
      this.get<T>(`/federation/remotes/${remoteName}/state`),

    resolveVersions: <T = Record<string, unknown>>() => this.get<T>('/federation/versions/resolve'),
  };

  // Gateway Security API
  gateway = {
    validateToken: <
      T = { ok: boolean; value?: Record<string, unknown>; error?: { code: string; message: string } },
    >(
      token: string,
      expectedAudience: string,
    ) => this.post<T>('/gateway/token/validate', { token, expectedAudience }),

    getMetadata: <T = Record<string, unknown>>(origin: string) =>
      this.get<T>('/gateway/metadata', { origin }),

    checkRateLimit: <T = Record<string, unknown>>(bucketKey: string, config?: unknown) =>
      this.post<T>('/gateway/rate-limit/check', { bucketKey, config }),

    validateUrl: <
      T = { ok: boolean; sanitizedUrl?: string; error?: { code: string; message: string } },
    >(
      targetUrl: string,
      allowLoopback?: boolean,
    ) => this.post<T>('/gateway/ssrf/validate', { targetUrl, allowLoopback }),

    getConfig: <T = Record<string, unknown>>() => this.get<T>('/gateway/config'),

    updateConfig: <T = Record<string, unknown>>(config: unknown) => this.patch<T>('/gateway/config', config),

    getJWKS: <T = Record<string, unknown>>() => this.get<T>('/gateway/jwks'),
  };

  // Utility methods
  setAuthToken(token: string): void {
    sessionStorage.setItem('auth_token', token);
  }

  clearAuthToken(): void {
    sessionStorage.removeItem('auth_token');
  }

  getToken(): string | null {
    return this.getAuthToken();
  }
}
