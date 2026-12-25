import { DOCUMENT } from '@angular/common';
import { ErrorHandler, Injectable, inject, signal } from '@angular/core';
import * as Sentry from '@sentry/angular';
import { AuditCategory, AuditSeverity } from '../models/host.models';
import { AuditService } from './audit.service';
import { NotificationService } from './notification.service';

export interface FrontendErrorContext {
  source?: 'frontend' | 'ssr';
  severity?: 'fatal' | 'error' | 'warning' | 'info';
  route?: string;
  tags?: Record<string, string>;
}

export interface RuntimeErrorSummary {
  id: string;
  eventId: string;
  name: string;
  message: string;
  severity: 'fatal' | 'error' | 'warning' | 'info';
  source: string;
  route?: string;
  lastSeenAt: number;
  count: number;
}

@Injectable({ providedIn: 'root' })
export class SentryErrorTrackingService {
  private auditService: AuditService;
  private notificationService: NotificationService;
  private doc: Document | null;

  public readonly initialized = signal<boolean>(false);
  public readonly sentrySdkActive = signal<boolean>(false);
  public readonly recentErrors = signal<RuntimeErrorSummary[]>([]);
  public readonly activeEnvironment = signal<string>('development');

  private streamSource: EventSource | null = null;
  private isReporting = false;
  private readonly recentFingerprints = new Map<string, number>();

  constructor() {
    let resolvedAudit: AuditService | null = null;
    let resolvedNotif: NotificationService | null = null;
    let resolvedDoc: Document | null = null;
    try {
      resolvedAudit = inject(AuditService, { optional: true });
      resolvedNotif = inject(NotificationService, { optional: true });
      resolvedDoc = inject(DOCUMENT, { optional: true });
    } catch {
      resolvedAudit = null;
      resolvedNotif = null;
      resolvedDoc = null;
    }
    this.auditService = resolvedAudit ?? new AuditService();
    this.notificationService = resolvedNotif ?? new NotificationService();
    this.doc = resolvedDoc;
  }

  public setDependenciesForTesting(audit: AuditService, notif: NotificationService): void {
    this.auditService = audit;
    this.notificationService = notif;
  }

  public async initialize(): Promise<void> {
    if (this.initialized()) return;
    this.initialized.set(true);

    if (typeof window === 'undefined' || typeof fetch === 'undefined') {
      return;
    }

    try {
      const res = await fetch('/api/observability/config');
      if (res.ok) {
        const cfg = (await res.json()) as {
          publicDsn?: string | null;
          environment?: string;
          release?: string;
          tracesSampleRate?: number;
        };
        if (cfg.environment) {
          this.activeEnvironment.set(cfg.environment);
        }
        if (cfg.publicDsn) {
          Sentry.init({
            dsn: cfg.publicDsn,
            environment: cfg.environment || 'development',
            release: cfg.release || 'lxvos-host@2.5.0',
            integrations: [Sentry.browserTracingIntegration()],
            tracesSampleRate: typeof cfg.tracesSampleRate === 'number' ? cfg.tracesSampleRate : 0.2,
            beforeSend(event) {
              if (event.request?.headers) {
                const scrubbed: Record<string, string> = {};
                for (const [k, v] of Object.entries(event.request.headers)) {
                  const lower = k.toLowerCase();
                  scrubbed[k] = lower === 'authorization' || lower === 'cookie' ? '[REDACTED]' : String(v);
                }
                event.request.headers = scrubbed;
              }
              return event;
            },
          });
          this.sentrySdkActive.set(true);
        }
      }
    } catch {
      // Observability config fetch is best-effort during offline startup
    }

    this.connectAlertStream();
  }

  private connectAlertStream(): void {
    if (typeof EventSource === 'undefined' || this.streamSource) return;
    try {
      const es = new EventSource('/api/observability/stream');
      es.addEventListener('runtime_error', (evt: MessageEvent) => {
        try {
          const rec = JSON.parse(evt.data) as RuntimeErrorSummary;
          this.recordLocalSummary(rec);
          if (rec.source !== 'frontend' && (rec.severity === 'error' || rec.severity === 'fatal')) {
            this.notificationService.notify({
              title: `Backend Runtime Alert (${rec.source})`,
              message: `${rec.name}: ${rec.message}`,
              category: 'security',
              priority: 'high',
              sourceApp: 'Sentry Observability',
            });
          }
        } catch {
          // Ignore malformed SSE payload
        }
      });
      this.streamSource = es;
    } catch {
      // Ignore SSE errors in unsupported environments
    }
  }

  public captureException(error: unknown, context: FrontendErrorContext = {}): string {
    const errObj =
      error instanceof Error
        ? error
        : new Error(typeof error === 'string' ? error : 'Unhandled client runtime exception');
    const severity = context.severity || 'error';
    const source = context.source || 'frontend';
    const route = context.route || this.doc?.location?.pathname || '/';
    const fingerprint = `${errObj.name}:${errObj.message}:${route}`;
    const now = Date.now();
    const lastSent = this.recentFingerprints.get(fingerprint) || 0;

    // Deduplicate identical exceptions within 2 seconds to avoid alert storms
    if (now - lastSent < 2000) {
      return '';
    }
    this.recentFingerprints.set(fingerprint, now);

    let eventId = `cli_${crypto.randomUUID().slice(0, 12)}`;
    if (this.sentrySdkActive()) {
      try {
        const sentryId = Sentry.withScope((scope) => {
          scope.setLevel(severity === 'fatal' ? 'fatal' : severity);
          scope.setTag('source', source);
          scope.setTag('route', route);
          if (context.tags) {
            for (const [k, v] of Object.entries(context.tags)) {
              scope.setTag(k, v);
            }
          }
          return Sentry.captureException(errObj);
        });
        if (sentryId) {
          eventId = sentryId;
        }
      } catch {
        // Fallback to backend ingestion even if browser Sentry SDK fails
      }
    }

    const summary: RuntimeErrorSummary = {
      id: eventId,
      eventId,
      name: errObj.name || 'Error',
      message: errObj.message || 'Unhandled exception',
      severity,
      source,
      route,
      lastSeenAt: now,
      count: 1,
    };
    this.recordLocalSummary(summary);

    this.auditService.logEvent({
      action: 'RUNTIME_EXCEPTION_CAPTURED',
      category: AuditCategory.SYSTEM,
      severity: severity === 'fatal' || severity === 'error' ? AuditSeverity.CRITICAL : AuditSeverity.WARNING,
      targetEntity: `route:${route}`,
      status: 'failure',
      details: `[${source}] ${summary.name}: ${summary.message} (eventId=${eventId})`,
    });

    if (severity === 'error' || severity === 'fatal') {
      this.notificationService.notify({
        title: `Runtime Exception Captured`,
        message: `${summary.name}: ${summary.message}`,
        category: 'security',
        priority: 'high',
        sourceApp: 'Sentry Error Monitor',
      });
    }

    if (!this.isReporting && typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      this.isReporting = true;
      void fetch('/api/observability/errors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          name: summary.name,
          message: summary.message,
          stack: errObj.stack,
          severity,
          source,
          route,
          tags: context.tags,
        }),
      })
        .catch(() => undefined)
        .finally(() => {
          this.isReporting = false;
        });
    }

    return eventId;
  }

  private recordLocalSummary(summary: RuntimeErrorSummary): void {
    this.recentErrors.update((prev) => {
      const filtered = prev.filter((item) => item.eventId !== summary.eventId);
      return [summary, ...filtered].slice(0, 50);
    });
  }

  public dispose(): void {
    if (this.streamSource) {
      this.streamSource.close();
      this.streamSource = null;
    }
  }
}

@Injectable()
export class SentryGlobalErrorHandler implements ErrorHandler {
  private readonly errorTracking = inject(SentryErrorTrackingService);

  public handleError(error: unknown): void {
    this.errorTracking.captureException(error, {
      source: 'frontend',
      severity: 'error',
      tags: { handler: 'AngularErrorHandler' },
    });
    console.error('[SentryGlobalErrorHandler]', error);
  }
}
