import { beforeEach, describe, expect, it } from 'bun:test';
import { TestBed } from '@angular/core/testing';
import { ArchitectureDiagramComponent } from '../../src/app/components/apps/architecture-diagram/architecture-diagram.component';
import { WindowManagerService } from '../../src/app/services/window-manager.service';

describe('ArchitectureDiagramComponent', () => {
  let component: ArchitectureDiagramComponent;
  let windowManager: WindowManagerService;

  beforeEach(() => {
    windowManager = TestBed.inject(WindowManagerService);
    component = TestBed.runInInjectionContext(() => new ArchitectureDiagramComponent());
  });

  it('initializes with all runtime layers, nodes, edges, and default selected gateway node', () => {
    expect(component.layers.length).toBeGreaterThanOrEqual(5);
    expect(component.nodes.length).toBeGreaterThanOrEqual(10);
    expect(component.edges.length).toBeGreaterThanOrEqual(10);
    expect(component.selectedNodeId()).toBe('hono-gateway');
    expect(component.selectedNode()?.id).toBe('hono-gateway');
    expect(component.inboundEdges().length).toBeGreaterThan(0);
    expect(component.outboundEdges().length).toBeGreaterThan(0);
  });

  it('filters matrix edges by layer and search query', () => {
    const allCount = component.filteredMatrixEdges().length;
    expect(allCount).toBe(component.edges.length);

    component.selectedLayer.set('data');
    const dataEdges = component.filteredMatrixEdges();
    expect(dataEdges.length).toBeGreaterThan(0);
    expect(dataEdges.length).toBeLessThan(allCount);

    component.selectedLayer.set('all');
    component.searchQuery.set('sentry');
    const sentryEdges = component.filteredMatrixEdges();
    expect(sentryEdges.length).toBeGreaterThan(0);
    expect(sentryEdges.length).toBeLessThan(allCount);
  });

  it('switches between node selection, edge selection, and topology/matrix views', () => {
    const firstEdge = component.edges[0];
    component.viewMode.set('matrix');
    component.inspectEdgeInTopology(firstEdge);

    expect(component.viewMode()).toBe('topology');
    expect(component.selectedEdgeId()).toBe(firstEdge.id);
    expect(component.selectedNodeId()).toBeNull();
    expect(component.isEdgeHighlighted(firstEdge)).toBe(true);

    component.selectNodeById(firstEdge.to);
    expect(component.selectedNodeId()).toBe(firstEdge.to);
    expect(component.selectedEdgeId()).toBeNull();

    component.clearSelection();
    expect(component.selectedNodeId()).toBeNull();
    expect(component.selectedEdgeId()).toBeNull();
  });

  it('clamps zoom level within bounds and resets pan/zoom cleanly', () => {
    component.zoom.set(1.75);
    component.zoomIn();
    expect(component.zoom()).toBe(1.8);

    component.zoom.set(0.7);
    component.zoomOut();
    expect(component.zoom()).toBe(0.65);

    component.panX.set(120);
    component.panY.set(-80);
    component.resetView();
    expect(component.zoom()).toBe(1);
    expect(component.panX()).toBe(0);
    expect(component.panY()).toBe(0);
  });

  it('builds valid SVG paths for both same-column and cross-column edges', () => {
    for (const edge of component.edges) {
      const path = component.buildEdgePath(edge);
      expect(path.startsWith('M ')).toBe(true);
      expect(path.length).toBeGreaterThan(10);
    }
  });

  it('launches related desktop apps via WindowManagerService when node has appLauncherId', () => {
    const launchable = component.nodes.find((n) => n.appLauncherId && n.appComponentName);
    expect(launchable).toBeDefined();
    if (!launchable) return;

    component.openRelatedApp(launchable);
    const proc = windowManager.processes().find((p) => p.appId === launchable.appLauncherId);
    expect(proc).toBeDefined();
    expect(proc?.entryComponent).toBe(launchable.appComponentName);
  });
});
