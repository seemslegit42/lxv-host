import { describe, expect, it } from 'bun:test';
import { TestBed } from '@angular/core/testing';
import { AuditService } from '../../src/app/services/audit.service';
import { NotificationService } from '../../src/app/services/notification.service';
import {
  SentryErrorTrackingService,
  SentryGlobalErrorHandler,
} from '../../src/app/services/sentry-error-tracking.service';

describe('SentryErrorTrackingService & SentryGlobalErrorHandler', () => {
  it('captures runtime exceptions, logs to AuditService, and triggers high-priority alert notification', () => {
    const audit = new AuditService();
    const notifications = new NotificationService();
    const tracking = new SentryErrorTrackingService();
    tracking.setDependenciesForTesting(audit, notifications);

    const initialAuditCount = audit.totalCount();
    const initialNotifCount = notifications.allNotifications().length;

    const eventId = tracking.captureException(new TypeError('Cannot read properties of undefined'), {
      source: 'frontend',
      severity: 'error',
      route: '/workspace/projects',
      tags: { feature: 'projects' },
    });

    expect(eventId).toStartWith('cli_');
    expect(tracking.recentErrors().length).toBe(1);
    expect(tracking.recentErrors()[0].name).toBe('TypeError');
    expect(tracking.recentErrors()[0].message).toBe('Cannot read properties of undefined');
    expect(audit.totalCount()).toBe(initialAuditCount + 1);
    expect(audit.allLogs()[0].action).toBe('RUNTIME_EXCEPTION_CAPTURED');
    expect(notifications.allNotifications().length).toBe(initialNotifCount + 1);
    expect(notifications.allNotifications()[0].priority).toBe('high');
  });

  it('deduplicates identical rapid exceptions within the suppression window', () => {
    const audit = new AuditService();
    const notifications = new NotificationService();
    const tracking = new SentryErrorTrackingService();
    tracking.setDependenciesForTesting(audit, notifications);

    const first = tracking.captureException(new Error('Duplicate failure'), { route: '/dup' });
    const second = tracking.captureException(new Error('Duplicate failure'), { route: '/dup' });

    expect(first).not.toBe('');
    expect(second).toBe('');
    expect(tracking.recentErrors().length).toBe(1);
  });

  it('resolves SentryGlobalErrorHandler through Angular DI and forwards handleError', () => {
    TestBed.configureTestingModule({
      providers: [SentryGlobalErrorHandler, SentryErrorTrackingService],
    });

    const handler = TestBed.inject(SentryGlobalErrorHandler);
    const tracking = TestBed.inject(SentryErrorTrackingService);

    const originalConsoleError = console.error;
    console.error = () => undefined;
    try {
      handler.handleError(new Error('DI Template Exception'));
    } finally {
      console.error = originalConsoleError;
    }

    const captured = tracking.recentErrors();
    expect(captured.length).toBeGreaterThanOrEqual(1);
    expect(captured[0].message).toBe('DI Template Exception');
  });
});
