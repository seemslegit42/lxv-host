import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { TestBed } from '@angular/core/testing';
import { MonitoringDashboardComponent } from '../../src/app/components/apps/monitoring-dashboard/monitoring-dashboard.component';
import { WindowManagerService } from '../../src/app/services/window-manager.service';

describe('MonitoringDashboardComponent', () => {
  let component: MonitoringDashboardComponent;
  let windowManager: WindowManagerService;
  let fetchSpy: ReturnType<typeof spyOn<typeof globalThis, 'fetch'>> | null = null;

  beforeEach(() => {
    windowManager = TestBed.inject(WindowManagerService);
    component = TestBed.runInInjectionContext(() => new MonitoringDashboardComponent());
  });

  afterEach(() => {
    fetchSpy?.mockRestore();
    fetchSpy = null;
  });

  it('computes test suite totals and tier summaries from baseline CI suites', () => {
    expect(component.totalPassedTests()).toBe(177);
    expect(component.totalFailedTests()).toBe(0);
    expect(component.testPassRate()).toBe(100);
    expect(component.totalAssertions()).toBeGreaterThan(800);

    const tiers = component.tierSummaries();
    expect(tiers.map((t) => t.tier)).toEqual(['unit', 'integration', 'e2e', 'go']);
    expect(tiers.find((t) => t.tier === 'unit')?.passed).toBe(142);
    expect(tiers.find((t) => t.tier === 'integration')?.passed).toBe(18);
    expect(tiers.find((t) => t.tier === 'e2e')?.passed).toBe(9);
    expect(tiers.find((t) => t.tier === 'go')?.passed).toBe(8);
  });

  it('filters test suites by tier and search keyword', () => {
    const total = component.filteredTestSuites().length;
    component.selectedTestTier.set('integration');
    const intSuites = component.filteredTestSuites();
    expect(intSuites.length).toBeGreaterThan(0);
    expect(intSuites.length).toBeLessThan(total);
    expect(intSuites.every((s) => s.tier === 'integration')).toBe(true);

    component.selectedTestTier.set('all');
    component.testSearch.set('sentry');
    const sentrySuites = component.filteredTestSuites();
    expect(sentrySuites.length).toBe(3);
  });

  it('builds SVG polyline points for latency series and formats uptime/clocks', () => {
    component.metrics.update((m) => ({
      ...m,
      heapUsedMb: 50,
      heapTotalMb: 200,
      series: [
        { timestamp: 1700000000000, requests: 12, errors: 0, avgLatencyMs: 14, p95LatencyMs: 32 },
        { timestamp: 1700000060000, requests: 18, errors: 1, avgLatencyMs: 20, p95LatencyMs: 48 },
      ],
    }));

    expect(component.heapUsedPercent()).toBe(25);
    const p95Points = component.buildLinePoints('p95LatencyMs');
    const avgPoints = component.buildLinePoints('avgLatencyMs');
    expect(p95Points.split(' ').length).toBe(2);
    expect(avgPoints.split(' ').length).toBe(2);
    expect(p95Points).not.toBe(avgPoints);

    expect(component.formatUptime(45)).toBe('45s');
    expect(component.formatUptime(125)).toBe('2m 5s');
    expect(component.formatUptime(3665)).toBe('1h 1m');
    expect(component.formatClock(0)).toBe('—');
  });

  it('filters errors by source and resolves captured error rows', async () => {
    component.capturedErrors.set([
      {
        id: 'err_1',
        eventId: 'ev1',
        name: 'TypeError',
        message: 'Frontend null ref',
        severity: 'error',
        source: 'frontend',
        count: 2,
        lastSeenAt: Date.now(),
        resolved: false,
        sentryForwarded: false,
      },
      {
        id: 'err_2',
        eventId: 'ev2',
        name: 'Panic',
        message: 'Go handler panic',
        severity: 'fatal',
        source: 'go-backend',
        count: 1,
        lastSeenAt: Date.now(),
        resolved: false,
        sentryForwarded: true,
      },
    ]);

    expect(component.unresolvedErrorCount()).toBe(2);
    component.selectedErrorSource.set('go-backend');
    expect(component.filteredErrors().length).toBe(1);
    expect(component.filteredErrors()[0].id).toBe('err_2');

    fetchSpy = spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ resolved: true }), { status: 200 }),
    );
    await component.resolveError('err_1');
    expect(component.unresolvedErrorCount()).toBe(1);
    expect(component.capturedErrors().find((e) => e.id === 'err_1')?.resolved).toBe(true);
  });

  it('opens the System Architecture Map via WindowManagerService', () => {
    component.openArchitectureMap();
    const proc = windowManager.processes().find((p) => p.appId === 'architecture-diagram');
    expect(proc).toBeDefined();
    expect(proc?.entryComponent).toBe('ArchitectureDiagramComponent');
  });
});
