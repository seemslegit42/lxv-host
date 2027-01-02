import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import type { Server } from 'bun';
import { validateAlertWebhookUrl } from '../../src/server/sentry-observability';
import { app } from '../../src/server.hono';

describe('Integration: Sentry Observability & Real-Time Error Tracking', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(() => {
    server = Bun.serve({
      fetch: app.fetch,
      port: 0,
    });
    baseUrl = `http://127.0.0.1:${server.port}`;
  });

  afterAll(() => {
    server.stop();
  });

  it('GET /api/observability/config returns safe public metadata without exposing private DSNs', async () => {
    const res = await fetch(`${baseUrl}/api/observability/config`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      enabled: boolean;
      environment: string;
      release: string;
      ingestEndpoint: string;
      streamEndpoint: string;
      dsn?: string;
    };
    expect(body.enabled).toBe(true);
    expect(body.ingestEndpoint).toBe('/api/observability/errors');
    expect(body.streamEndpoint).toBe('/api/observability/stream');
    expect(body.dsn).toBeUndefined();
  });

  it('POST /api/observability/errors validates input, captures, deduplicates, and resolves errors', async () => {
    const badRes = await fetch(`${baseUrl}/api/observability/errors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '' }),
    });
    expect(badRes.status).toBe(400);

    const uniqueMsg = `Unhandled widget crash ${Date.now()}`;
    const createRes = await fetch(`${baseUrl}/api/observability/errors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'RenderException',
        message: uniqueMsg,
        severity: 'error',
        source: 'frontend',
        route: '/apps/projects',
        tags: { component: 'ProjectListComponent' },
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      captured: boolean;
      record: { id: string; eventId: string; count: number; resolved: boolean };
    };
    expect(created.captured).toBe(true);
    expect(created.record.count).toBe(1);
    expect(created.record.resolved).toBe(false);

    // Second identical report increments occurrence count via fingerprint deduplication
    const dupRes = await fetch(`${baseUrl}/api/observability/errors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'RenderException',
        message: uniqueMsg,
        severity: 'error',
        source: 'frontend',
        route: '/apps/projects',
      }),
    });
    expect(dupRes.status).toBe(201);
    const dupBody = (await dupRes.json()) as { record: { id: string; count: number } };
    expect(dupBody.record.id).toBe(created.record.id);
    expect(dupBody.record.count).toBe(2);

    const listRes = await fetch(`${baseUrl}/api/observability/errors?source=frontend&unresolvedOnly=true`);
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      errors: Array<{ id: string }>;
      summary: { total: number; unresolved: number };
    };
    expect(listBody.errors.some((e) => e.id === created.record.id)).toBe(true);

    const resolveRes = await fetch(`${baseUrl}/api/observability/errors/${created.record.id}/resolve`, {
      method: 'POST',
    });
    expect(resolveRes.status).toBe(200);
    const resolvedBody = (await resolveRes.json()) as { resolved: boolean; record: { resolved: boolean } };
    expect(resolvedBody.resolved).toBe(true);
    expect(resolvedBody.record.resolved).toBe(true);
  });

  it('POST /api/observability/test-alert triggers a verification event and GET /api/observability/stream emits SSE', async () => {
    const controller = new AbortController();
    const sseRes = await fetch(`${baseUrl}/api/observability/stream`, { signal: controller.signal });
    expect(sseRes.status).toBe(200);
    expect(sseRes.headers.get('content-type')).toContain('text/event-stream');

    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();
    const firstChunk = await reader.read();
    const initialText = decoder.decode(firstChunk.value);
    expect(initialText).toContain('event: connected');

    const alertRes = await fetch(`${baseUrl}/api/observability/test-alert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: 'Real-time SSE alert check' }),
    });
    expect(alertRes.status).toBe(201);

    const alertChunk = await reader.read();
    const alertText = decoder.decode(alertChunk.value);
    expect(alertText).toContain('event: runtime_error');
    expect(alertText).toContain('Real-time SSE alert check');

    controller.abort();
  });

  it('GET /api/observability/metrics records request timings and returns performance snapshot', async () => {
    // Generate at least one timed request so route metrics are populated
    await fetch(`${baseUrl}/api/observability/config`);

    const res = await fetch(`${baseUrl}/api/observability/metrics`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      uptimeSeconds: number;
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
      routes: Array<{ route: string; count: number; avgMs: number; p95Ms: number; errorCount: number }>;
      series: Array<{ timestamp: number; avgLatencyMs: number; p95LatencyMs: number; requests: number }>;
      capturedAt: number;
    };
    expect(body.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(body.totalRequests).toBeGreaterThanOrEqual(1);
    expect(body.totalErrors).toBeGreaterThanOrEqual(0);
    expect(body.memoryRssMb).toBeGreaterThan(0);
    expect(body.heapUsedMb).toBeGreaterThan(0);
    expect(body.heapTotalMb).toBeGreaterThan(0);
    expect(Array.isArray(body.routes)).toBe(true);
    expect(body.routes.length).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(body.series)).toBe(true);
    expect(body.series.length).toBeGreaterThanOrEqual(1);
    expect(typeof body.series[0].timestamp).toBe('number');
    expect(body.series[0].requests).toBeGreaterThanOrEqual(1);
    expect(typeof body.p95LatencyMs).toBe('number');
    expect(typeof body.p50LatencyMs).toBe('number');
    expect(typeof body.p99LatencyMs).toBe('number');
    expect(body.capturedAt).toBeGreaterThan(0);
  });

  it('validateAlertWebhookUrl enforces HTTPS and rejects internal/private targets (SSRF guard)', () => {
    expect(validateAlertWebhookUrl('https://hooks.slack.com/services/T000/B000/XXXX')).not.toBeNull();
    expect(validateAlertWebhookUrl('http://hooks.slack.com/services/insecure')).toBeNull();
    expect(validateAlertWebhookUrl('https://127.0.0.1/internal')).toBeNull();
    expect(validateAlertWebhookUrl('https://169.254.169.254/latest/meta-data')).toBeNull();
    expect(validateAlertWebhookUrl('https://10.0.0.5/webhook')).toBeNull();
  });
});
