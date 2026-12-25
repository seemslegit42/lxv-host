import { Injectable, inject, signal } from '@angular/core';
import { SentryErrorTrackingService } from './sentry-error-tracking.service';

export interface SystemMetrics {
  cpu: number;
  gpu: number;
  memory: number;
  iops: number;
  security_events: number;
}

@Injectable({ providedIn: 'root' })
export class TelemetryService {
  public readonly metrics = signal<SystemMetrics>({ cpu: 0, gpu: 0, memory: 0, iops: 0, security_events: 0 });
  private readonly errorTracking = inject(SentryErrorTrackingService, { optional: true });

  constructor() {
    this.initTelemetry();
  }

  private initTelemetry() {
    if (typeof EventSource === 'undefined') return;
    const evtSource = new EventSource('/api/telemetry/sse');
    evtSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        this.metrics.set(data);
      } catch (e) {
        this.errorTracking?.captureException(e, {
          source: 'frontend',
          severity: 'warning',
          tags: { component: 'TelemetryService' },
        });
        console.error('Failed to parse telemetry data', e);
      }
    };
  }
}
