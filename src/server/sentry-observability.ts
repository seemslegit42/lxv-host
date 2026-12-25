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

export class SentryObservabilityService {
  private readonly records = new Map<string, CapturedErrorRecord>();
  private readonly listeners = new Set<ObservabilityListener>();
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
