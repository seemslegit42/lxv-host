import * as Sentry from '@sentry/bun';

export type ErrorSeverity = 'fatal' | 'error' | 'warning' | 'info';
export type ErrorSource = 'frontend' | 'hono-backend' | 'go-backend' | 'ssr';

export interface CapturedErrorRecord {
  id: string;
  eventId: string;
  fingerprint: string;
  message: string;
  name: string;
  stack?: string;
  severity: ErrorSeverity;
  source: ErrorSource;
  environment: string;
  release: string;
  route?: string;
  method?: string;
  statusCode?: number;
  userAgent?: string;
  tags: Record<string, string>;
  count: number;
  firstSeenAt: number;
  lastSeenAt: number;
  resolved: boolean;
  sentryForwarded: boolean;
}

export interface ObservabilityPublicConfig {
  enabled: boolean;
  sentryDsnConfigured: boolean;
  publicDsn: string | null;
  environment: string;
  release: string;
  tracesSampleRate: number;
  alertWebhookConfigured: boolean;
  ingestEndpoint: string;
  streamEndpoint: string;
}

export interface CaptureContext {
  source?: ErrorSource;
  severity?: ErrorSeverity;
  route?: string;
  method?: string;
  statusCode?: number;
  userAgent?: string;
  tags?: Record<string, string>;
  extra?: Record<string, unknown>;
}

type ObservabilityListener = (event: {
  type: 'runtime_error' | 'error_resolved';
  record: CapturedErrorRecord;
}) => void;

const MAX_RECORDS = 250;
const SENSITIVE_HEADER_KEYS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'x-appwrite-key',
  'x-api-key',
  'x-sentry-auth',
]);

function scrubRecordValues(obj: Record<string, string> | undefined): Record<string, string> | undefined {
  if (!obj) return obj;
  const cleaned: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    cleaned[k] = SENSITIVE_HEADER_KEYS.has(k.toLowerCase()) ? '[REDACTED]' : v;
  }
  return cleaned;
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (/^10\./.test(lower) || /^192\.168\./.test(lower) || /^169\.254\./.test(lower)) {
    return true;
  }
  const match172 = /^172\.(\d+)\./.exec(lower);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function validateAlertWebhookUrl(rawUrl: string): URL | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (isPrivateOrLocalHostname(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export interface RoutePerformanceStat {
  route: string;
  count: number;
  errorCount: number;
  errorRatePercent: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  lastStatus: number;
  lastSeenAt: number;
}

export interface LatencyTimeSeriesPoint {
  timestamp: number;
  requests: number;
  errors: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
}

export interface PerformanceMetricsSnapshot {
  uptimeSeconds: number;
  environment: string;
  release: string;
  totalRequests: number;
  totalErrors: number;
  errorRatePercent: number;
  avgLatencyMs: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  p99LatencyMs: number;
  memoryRssMb: number;
  heapUsedMb: number;
  heapTotalMb: number;
  routes: RoutePerformanceStat[];
  series: LatencyTimeSeriesPoint[];
  capturedAt: number;
}

interface RouteMetricInternal {
  route: string;
  samples: number[];
  count: number;
  errorCount: number;
  lastStatus: number;
  lastSeenAt: number;
}

const MAX_ROUTE_SAMPLES = 200;
const MAX_ROUTES_TRACKED = 60;
const MAX_SERIES_BUCKETS = 24;

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(1));
}

export class SentryObservabilityService {
  private readonly records = new Map<string, CapturedErrorRecord>();
  private readonly listeners = new Set<ObservabilityListener>();
  private readonly routeMetrics = new Map<string, RouteMetricInternal>();
  private readonly allSamples: number[] = [];
  private readonly seriesBuckets = new Map<number, { requests: number; errors: number; samples: number[] }>();
  private totalRequests = 0;
  private totalErrors = 0;
  private sentryInitialized = false;
  private processHooksRegistered = false;

  public getEnvironment(): string {
    return (process.env['SENTRY_ENVIRONMENT'] || process.env['NODE_ENV'] || 'development').trim();
  }

  public getRelease(): string {
    return (process.env['SENTRY_RELEASE'] || 'lxvos-host@2.5.0').trim();
  }

  public getTracesSampleRate(): number {
    const raw = Number(process.env['SENTRY_TRACES_SAMPLE_RATE'] || '0.2');
    if (Number.isNaN(raw) || raw < 0 || raw > 1) return 0.2;
    return raw;
  }

  public isBackendSentryConfigured(): boolean {
    return Boolean((process.env['SENTRY_DSN'] || '').trim());
  }

  public initBackendSentry(): boolean {
    if (this.sentryInitialized) return true;
    const dsn = (process.env['SENTRY_DSN'] || '').trim();
    if (!dsn) return false;

    try {
      Sentry.init({
        dsn,
        environment: this.getEnvironment(),
        release: this.getRelease(),
        tracesSampleRate: this.getTracesSampleRate(),
        beforeSend(event) {
          if (event.request?.headers) {
            event.request.headers = scrubRecordValues(event.request.headers);
          }
          if (event.request?.cookies) {
            event.request.cookies = { redacted: '[REDACTED]' };
          }
          return event;
        },
      });
      this.sentryInitialized = true;
      return true;
    } catch (err) {
      console.error('[sentry] Failed to initialize backend Sentry SDK:', err);
      return false;
    }
  }

  public registerProcessExceptionHooks(): void {
    if (this.processHooksRegistered) return;
    this.processHooksRegistered = true;

    process.on('uncaughtException', (err) => {
      this.captureException(err, {
        source: 'hono-backend',
        severity: 'fatal',
        tags: { mechanism: 'uncaughtException' },
      });
    });

    process.on('unhandledRejection', (reason) => {
      const err = reason instanceof Error ? reason : new Error(String(reason));
      this.captureException(err, {
        source: 'hono-backend',
        severity: 'error',
        tags: { mechanism: 'unhandledRejection' },
      });
    });
  }

  public getPublicConfig(): ObservabilityPublicConfig {
    const publicDsn = (process.env['SENTRY_PUBLIC_DSN'] || '').trim() || null;
    const alertUrl = validateAlertWebhookUrl(process.env['SENTRY_ALERT_WEBHOOK_URL'] || '');
    return {
      enabled: true,
      sentryDsnConfigured: this.isBackendSentryConfigured() || Boolean(publicDsn),
      publicDsn,
      environment: this.getEnvironment(),
      release: this.getRelease(),
      tracesSampleRate: this.getTracesSampleRate(),
      alertWebhookConfigured: Boolean(alertUrl),
      ingestEndpoint: '/api/observability/errors',
      streamEndpoint: '/api/observability/stream',
    };
  }

  public captureException(error: unknown, context: CaptureContext = {}): CapturedErrorRecord {
    const errObj =
      error instanceof Error ? error : new Error(typeof error === 'string' ? error : 'Unknown runtime error');
    const source: ErrorSource = context.source || 'hono-backend';
    const severity: ErrorSeverity = context.severity || 'error';
    const message = (errObj.message || 'Unknown error').slice(0, 1000);
    const name = (errObj.name || 'Error').slice(0, 120);
    const stack = errObj.stack ? errObj.stack.slice(0, 4000) : undefined;
    const route = context.route ? context.route.slice(0, 300) : undefined;
    const method = context.method ? context.method.slice(0, 16) : undefined;

    let sentryEventId = crypto.randomUUID().replace(/-/g, '');
    let sentryForwarded = false;

    if (this.isBackendSentryConfigured()) {
      this.initBackendSentry();
      if (this.sentryInitialized) {
        try {
          const capturedId = Sentry.withScope((scope) => {
            scope.setLevel(severity === 'fatal' ? 'fatal' : severity);
            scope.setTag('source', source);
            if (route) scope.setTag('route', route);
            if (method) scope.setTag('method', method);
            if (context.statusCode) scope.setTag('status_code', String(context.statusCode));
            if (context.tags) {
              for (const [k, v] of Object.entries(context.tags)) {
                scope.setTag(k.slice(0, 64), String(v).slice(0, 200));
              }
            }
            if (context.extra) {
              scope.setExtras(context.extra);
            }
            return Sentry.captureException(errObj);
          });
          if (capturedId) {
            sentryEventId = capturedId;
            sentryForwarded = true;
          }
        } catch (sdkErr) {
          console.error('[sentry] SDK captureException failed:', sdkErr);
        }
      }
    }

    const fingerprint = `${source}:${name}:${message.slice(0, 140)}:${route || ''}`;
    const now = Date.now();
    const existing = this.records.get(fingerprint);

    let record: CapturedErrorRecord;
    if (existing) {
      record = {
        ...existing,
        eventId: sentryEventId,
        stack: stack ?? existing.stack,
        severity,
        count: existing.count + 1,
        lastSeenAt: now,
        resolved: false,
        sentryForwarded: existing.sentryForwarded || sentryForwarded,
      };
      this.records.delete(fingerprint);
    } else {
      record = {
        id: `err_${crypto.randomUUID().slice(0, 12)}`,
        eventId: sentryEventId,
        fingerprint,
        message,
        name,
        stack,
        severity,
        source,
        environment: this.getEnvironment(),
        release: this.getRelease(),
        route,
        method,
        statusCode: context.statusCode,
        userAgent: context.userAgent?.slice(0, 250),
        tags: context.tags || {},
        count: 1,
        firstSeenAt: now,
        lastSeenAt: now,
        resolved: false,
        sentryForwarded,
      };
    }

    this.records.set(fingerprint, record);
    this.trimRecords();

    console.error(
      JSON.stringify({
        timestamp: new Date(now).toISOString(),
        level: severity,
        service: 'lxvos-observability',
        source,
        eventId: record.eventId,
        name: record.name,
        message: record.message,
        route: record.route,
        statusCode: record.statusCode,
        count: record.count,
        sentryForwarded,
      }),
    );

    this.broadcast({ type: 'runtime_error', record });

    if (severity === 'error' || severity === 'fatal') {
      void this.dispatchAlertWebhook(record);
    }

    return record;
  }

  public captureClientReport(payload: {
    message: string;
    name?: string;
    stack?: string;
    severity?: ErrorSeverity;
    source?: ErrorSource;
    route?: string;
    userAgent?: string;
    tags?: Record<string, string>;
  }): CapturedErrorRecord {
    const err = new Error(payload.message);
    err.name = payload.name || 'ClientRuntimeError';
    if (payload.stack) {
      err.stack = payload.stack;
    }
    return this.captureException(err, {
      source: payload.source || 'frontend',
      severity: payload.severity || 'error',
      route: payload.route,
      userAgent: payload.userAgent,
      tags: payload.tags,
    });
  }

  public listErrors(filters?: { source?: ErrorSource; unresolvedOnly?: boolean }): {
    errors: CapturedErrorRecord[];
    summary: {
      total: number;
      unresolved: number;
      criticalCount: number;
      sentryConfigured: boolean;
    };
  } {
    let list = Array.from(this.records.values()).sort((a, b) => b.lastSeenAt - a.lastSeenAt);
    if (filters?.source) {
      list = list.filter((r) => r.source === filters.source);
    }
    if (filters?.unresolvedOnly) {
      list = list.filter((r) => !r.resolved);
    }
    const all = Array.from(this.records.values());
    return {
      errors: list,
      summary: {
        total: all.length,
        unresolved: all.filter((r) => !r.resolved).length,
        criticalCount: all.filter((r) => !r.resolved && (r.severity === 'fatal' || r.severity === 'error'))
          .length,
        sentryConfigured:
          this.isBackendSentryConfigured() || Boolean((process.env['SENTRY_PUBLIC_DSN'] || '').trim()),
      },
    };
  }

  public resolveError(id: string): CapturedErrorRecord | null {
    for (const [key, record] of this.records.entries()) {
      if (record.id === id) {
        const updated: CapturedErrorRecord = { ...record, resolved: true };
        this.records.set(key, updated);
        this.broadcast({ type: 'error_resolved', record: updated });
        return updated;
      }
    }
    return null;
  }

  public subscribe(listener: ObservabilityListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public recordRequestMetric(route: string, durationMs: number, statusCode: number): void {
    const cleanRoute = route
      .split('?')[0]
      .replace(/\/[a-f0-9-]{8,}(?=\/|$)/gi, '/:id')
      .slice(0, 120);
    const boundedDuration = Math.max(0.1, Math.min(60_000, Number(durationMs.toFixed(2))));
    const now = Date.now();
    const isError = statusCode >= 500;

    this.totalRequests += 1;
    if (isError) this.totalErrors += 1;

    this.allSamples.push(boundedDuration);
    if (this.allSamples.length > 500) {
      this.allSamples.shift();
    }

    let routeEntry = this.routeMetrics.get(cleanRoute);
    if (!routeEntry) {
      if (this.routeMetrics.size >= MAX_ROUTES_TRACKED) {
        const oldestKey = this.routeMetrics.keys().next().value;
        if (oldestKey) this.routeMetrics.delete(oldestKey);
      }
      routeEntry = {
        route: cleanRoute,
        samples: [],
        count: 0,
        errorCount: 0,
        lastStatus: statusCode,
        lastSeenAt: now,
      };
      this.routeMetrics.set(cleanRoute, routeEntry);
    }

    routeEntry.count += 1;
    if (isError) routeEntry.errorCount += 1;
    routeEntry.lastStatus = statusCode;
    routeEntry.lastSeenAt = now;
    routeEntry.samples.push(boundedDuration);
    if (routeEntry.samples.length > MAX_ROUTE_SAMPLES) {
      routeEntry.samples.shift();
    }

    // 1-minute bucket for latency/error time-series
    const bucketKey = Math.floor(now / 60_000) * 60_000;
    let bucket = this.seriesBuckets.get(bucketKey);
    if (!bucket) {
      bucket = { requests: 0, errors: 0, samples: [] };
      this.seriesBuckets.set(bucketKey, bucket);
      while (this.seriesBuckets.size > MAX_SERIES_BUCKETS) {
        const oldestBucket = this.seriesBuckets.keys().next().value;
        if (oldestBucket === undefined) break;
        this.seriesBuckets.delete(oldestBucket);
      }
    }
    bucket.requests += 1;
    if (isError) bucket.errors += 1;
    bucket.samples.push(boundedDuration);
    if (bucket.samples.length > 200) bucket.samples.shift();
  }

  public getPerformanceMetrics(): PerformanceMetricsSnapshot {
    const sortedAll = [...this.allSamples].sort((a, b) => a - b);
    const avgAll =
      sortedAll.length > 0
        ? Number((sortedAll.reduce((sum, v) => sum + v, 0) / sortedAll.length).toFixed(1))
        : 0;

    const routes: RoutePerformanceStat[] = Array.from(this.routeMetrics.values())
      .map((entry) => {
        const sorted = [...entry.samples].sort((a, b) => a - b);
        const avg =
          sorted.length > 0 ? Number((sorted.reduce((sum, v) => sum + v, 0) / sorted.length).toFixed(1)) : 0;
        return {
          route: entry.route,
          count: entry.count,
          errorCount: entry.errorCount,
          errorRatePercent: entry.count > 0 ? Number(((entry.errorCount / entry.count) * 100).toFixed(2)) : 0,
          avgMs: avg,
          p50Ms: percentile(sorted, 50),
          p95Ms: percentile(sorted, 95),
          p99Ms: percentile(sorted, 99),
          lastStatus: entry.lastStatus,
          lastSeenAt: entry.lastSeenAt,
        };
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 20);

    const series: LatencyTimeSeriesPoint[] = Array.from(this.seriesBuckets.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([timestamp, bucket]) => {
        const sorted = [...bucket.samples].sort((a, b) => a - b);
        const avg =
          sorted.length > 0 ? Number((sorted.reduce((sum, v) => sum + v, 0) / sorted.length).toFixed(1)) : 0;
        return {
          timestamp,
          requests: bucket.requests,
          errors: bucket.errors,
          avgLatencyMs: avg,
          p95LatencyMs: percentile(sorted, 95),
        };
      });

    const mem = process.memoryUsage();
    return {
      uptimeSeconds: Math.round(process.uptime()),
      environment: this.getEnvironment(),
      release: this.getRelease(),
      totalRequests: this.totalRequests,
      totalErrors: this.totalErrors,
      errorRatePercent:
        this.totalRequests > 0 ? Number(((this.totalErrors / this.totalRequests) * 100).toFixed(2)) : 0,
      avgLatencyMs: avgAll,
      p50LatencyMs: percentile(sortedAll, 50),
      p95LatencyMs: percentile(sortedAll, 95),
      p99LatencyMs: percentile(sortedAll, 99),
      memoryRssMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
      heapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
      heapTotalMb: Number((mem.heapTotal / (1024 * 1024)).toFixed(1)),
      routes,
      series,
      capturedAt: Date.now(),
    };
  }

  private broadcast(event: { type: 'runtime_error' | 'error_resolved'; record: CapturedErrorRecord }): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Ignore disconnected stream listeners
      }
    }
  }

  private trimRecords(): void {
    while (this.records.size > MAX_RECORDS) {
      const oldestKey = this.records.keys().next().value;
      if (!oldestKey) break;
      this.records.delete(oldestKey);
    }
  }

  private async dispatchAlertWebhook(record: CapturedErrorRecord): Promise<void> {
    const webhookUrl = validateAlertWebhookUrl(process.env['SENTRY_ALERT_WEBHOOK_URL'] || '');
    if (!webhookUrl) return;

    try {
      await fetch(webhookUrl.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(3000),
        body: JSON.stringify({
          text: `[${record.severity.toUpperCase()}] ${record.source}: ${record.name} - ${record.message}`,
          eventId: record.eventId,
          environment: record.environment,
          release: record.release,
          route: record.route,
          count: record.count,
          timestamp: new Date(record.lastSeenAt).toISOString(),
        }),
      });
    } catch {
      // Alert delivery failure must never trigger recursive exception loops
    }
  }
}

export const observabilityService = new SentryObservabilityService();
