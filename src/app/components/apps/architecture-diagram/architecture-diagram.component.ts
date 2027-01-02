import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import {
  ARCH_EDGES,
  ARCH_LAYERS,
  ARCH_NODES,
  type ArchEdge,
  type ArchLayerId,
  type ArchNode,
  type ArchProtocol,
} from '../../../models/architecture.models';
import { WindowManagerService } from '../../../services/window-manager.service';
import { TablerIconComponent } from '../../common/tabler-icon.component';

interface ProbeResult {
  status: 'ok' | 'error' | 'checking';
  httpCode?: number;
  latencyMs?: number;
  message: string;
  checkedAt: number;
}

@Component({
  selector: 'app-architecture-diagram',
  standalone: true,
  imports: [CommonModule, TablerIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    @keyframes archFlow {
      to {
        stroke-dashoffset: -28;
      }
    }
    .arch-flow-active {
      stroke-dasharray: 7 7;
      animation: archFlow 1.1s linear infinite;
    }
    @media (prefers-reduced-motion: reduce) {
      .arch-flow-active {
        animation: none;
      }
    }
  `,
  template: `
    <div class="flex flex-col h-full gap-4 font-['Lexend'] text-[#F5FFFA] min-h-0">
      <!-- Header -->
      <header class="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-white/10">
        <div>
          <h2 class="font-['Comfortaa'] text-lg font-bold text-[#F5FFFA]">
            System Architecture Map
          </h2>
          <p class="text-xs text-[#8C94A8] mt-0.5">
            <span>{{ nodes.length }} services</span>
            <span aria-hidden="true"> · </span>
            <span>{{ edges.length }} integration points</span>
            <span aria-hidden="true"> · </span>
            <span>{{ layers.length }} runtime layers</span>
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <!-- View Toggle -->
          <div class="flex items-center gap-1 p-1 bg-[#14161C] border border-white/10 rounded-lg" role="group" aria-label="Diagram View Mode">
            <button
              type="button"
              (click)="viewMode.set('topology')"
              class="px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              [class.bg-[#22252F]]="viewMode() === 'topology'"
              [class.text-[#3EB991]]="viewMode() === 'topology'"
              [class.text-[#8C94A8]]="viewMode() !== 'topology'"
            >
              Topology
            </button>
            <button
              type="button"
              (click)="viewMode.set('matrix')"
              class="px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              [class.bg-[#22252F]]="viewMode() === 'matrix'"
              [class.text-[#3EB991]]="viewMode() === 'matrix'"
              [class.text-[#8C94A8]]="viewMode() !== 'matrix'"
            >
              Integration Matrix
            </button>
          </div>

          <button
            type="button"
            (click)="animateFlow.set(!animateFlow())"
            class="px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
            [class.bg-[#3EB991]/15]="animateFlow()"
            [class.border-[#3EB991]/40]="animateFlow()"
            [class.text-[#3EB991]]="animateFlow()"
            [class.bg-[#14161C]]="!animateFlow()"
            [class.border-white/10]="!animateFlow()"
            [class.text-[#8C94A8]]="!animateFlow()"
          >
            {{ animateFlow() ? 'Flow: Active' : 'Flow: Paused' }}
          </button>

          <button
            type="button"
            (click)="probeAllHealth()"
            [disabled]="probingAll()"
            class="px-3.5 py-1.5 rounded-lg bg-[#3EB991] hover:bg-[#52caa1] text-[#0E1015] text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {{ probingAll() ? 'Probing Endpoints...' : 'Probe Health' }}
          </button>
        </div>
      </header>

      <!-- Filter & Search Bar -->
      <div class="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
        <nav class="flex items-center gap-1 overflow-x-auto p-1 bg-[#14161C] border border-white/10 rounded-lg" aria-label="Architecture Layer Filter">
          <button
            type="button"
            (click)="selectedLayer.set('all')"
            class="px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
            [class.bg-[#22252F]]="selectedLayer() === 'all'"
            [class.text-[#F5FFFA]]="selectedLayer() === 'all'"
            [class.text-[#8C94A8]]="selectedLayer() !== 'all'"
          >
            All Layers
          </button>
          @for (layer of layers; track layer.id) {
            <button
              type="button"
              (click)="selectedLayer.set(layer.id)"
              class="px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
              [class.bg-[#22252F]]="selectedLayer() === layer.id"
              [class.text-[#F5FFFA]]="selectedLayer() === layer.id"
              [class.text-[#8C94A8]]="selectedLayer() !== layer.id"
            >
              {{ layer.shortLabel }}
            </button>
          }
        </nav>

        <div class="flex items-center gap-2">
          <div class="relative flex-1 xl:w-64">
            <app-tabler-icon name="search" size="14" class="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8C94A8] pointer-events-none" />
            <input
              type="search"
              [value]="searchQuery()"
              (input)="onSearchInput($event)"
              placeholder="Filter services, ports, or protocols..."
              class="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#14161C] border border-white/10 text-xs text-[#F5FFFA] placeholder-[#8C94A8]/70 focus:outline-none focus:border-[#3EB991]"
            />
          </div>

          @if (viewMode() === 'topology') {
            <div class="flex items-center gap-1 bg-[#14161C] border border-white/10 rounded-lg p-0.5 shrink-0">
              <button
                type="button"
                (click)="zoomOut()"
                aria-label="Zoom out"
                class="w-7 h-7 rounded flex items-center justify-center text-[#8C94A8] hover:text-white hover:bg-white/5 cursor-pointer text-sm font-mono"
              >
                -
              </button>
              <span class="px-1.5 text-[11px] font-mono tabular-nums text-[#F5FFFA] min-w-[44px] text-center">
                {{ Math.round(zoom() * 100) }}%
              </span>
              <button
                type="button"
                (click)="zoomIn()"
                aria-label="Zoom in"
                class="w-7 h-7 rounded flex items-center justify-center text-[#8C94A8] hover:text-white hover:bg-white/5 cursor-pointer text-sm font-mono"
              >
                +
              </button>
              <button
                type="button"
                (click)="resetView()"
                class="px-2 h-7 rounded text-[11px] text-[#8C94A8] hover:text-white hover:bg-white/5 cursor-pointer whitespace-nowrap"
              >
                Reset
              </button>
            </div>
          }
        </div>
      </div>

      <!-- Main Split Workspace -->
      @if (viewMode() === 'topology') {
        <div class="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-4">
          <!-- Interactive SVG Canvas -->
          <div
            class="xl:col-span-8 bg-[#0A0C10] border border-white/10 rounded-xl relative overflow-hidden min-h-[380px] select-none"
            [class.cursor-grabbing]="isPanning()"
            [class.cursor-grab]="!isPanning()"
            (mousedown)="startPan($event)"
            (mousemove)="onPanMove($event)"
            (mouseup)="endPan()"
            (mouseleave)="endPan()"
          >
            <svg
              class="w-full h-full block"
              viewBox="0 0 1230 540"
              preserveAspectRatio="xMidYMid meet"
              role="img"
              aria-label="Interactive system architecture diagram"
            >
              <defs>
                <pattern id="arch-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                  <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(255,255,255,0.035)" stroke-width="1" />
                </pattern>
                <marker id="arrow-muted" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="rgba(140,148,168,0.55)" />
                </marker>
                <marker id="arrow-active" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#3EB991" />
                </marker>
              </defs>

              <rect width="1230" height="540" fill="url(#arch-grid)" />

              <g [attr.transform]="'translate(' + panX() + ' ' + panY() + ') scale(' + zoom() + ')'">
                <!-- Layer Columns -->
                @for (layer of layers; track layer.id) {
                  <g [attr.opacity]="isLayerActive(layer.id) ? 1 : 0.28" class="transition-opacity duration-200">
                    <rect
                      [attr.x]="layer.x"
                      y="24"
                      [attr.width]="layer.width"
                      height="492"
                      rx="12"
                      fill="rgba(20,22,28,0.55)"
                      stroke="rgba(255,255,255,0.08)"
                      stroke-width="1"
                    />
                    <text
                      [attr.x]="layer.x + 16"
                      y="52"
                      [attr.fill]="layer.accentHex"
                      font-size="11.5"
                      font-weight="600"
                      font-family="Comfortaa, sans-serif"
                    >
                      {{ layer.shortLabel }}
                    </text>
                    <text
                      [attr.x]="layer.x + 16"
                      y="68"
                      fill="#8C94A8"
                      font-size="9.5"
                      font-family="Lexend, sans-serif"
                    >
                      {{ layer.label }}
                    </text>
                    <line
                      [attr.x1]="layer.x + 14"
                      y1="78"
                      [attr.x2]="layer.x + layer.width - 14"
                      y2="78"
                      stroke="rgba(255,255,255,0.08)"
                      stroke-width="1"
                    />
                  </g>
                }

                <!-- Integration Edges -->
                @for (edge of edges; track edge.id) {
                  @let active = isEdgeHighlighted(edge);
                  @let path = buildEdgePath(edge);
                  <g
                    class="cursor-pointer"
                    (click)="selectEdge(edge, $event)"
                    [attr.opacity]="isEdgeVisible(edge) ? (active ? 1 : 0.45) : 0.1"
                  >
                    <!-- Wider invisible hit area for comfortable clicking -->
                    <path [attr.d]="path" fill="none" stroke="transparent" stroke-width="14" />
                    <path
                      [attr.d]="path"
                      fill="none"
                      [attr.stroke]="active ? '#3EB991' : 'rgba(140,148,168,0.55)'"
                      [attr.stroke-width]="active ? 2.2 : 1.3"
                      [attr.stroke-dasharray]="edge.dashed && !(animateFlow() && active) ? '5 4' : null"
                      [class.arch-flow-active]="animateFlow() && active"
                      [attr.marker-end]="active ? 'url(#arrow-active)' : 'url(#arrow-muted)'"
                    />
                  </g>
                }

                <!-- Service Nodes -->
                @for (node of nodes; track node.id) {
                  @let selected = selectedNodeId() === node.id;
                  @let related = isNodeHighlighted(node);
                  @let probe = probeResults()[node.id];
                  @let layerColor = getLayerColor(node.layer);
                  <g
                    class="cursor-pointer outline-none"
                    tabindex="0"
                    role="button"
                    [attr.aria-label]="node.label + ' — ' + node.subtitle"
                    [attr.opacity]="related ? 1 : 0.25"
                    (click)="selectNode(node, $event)"
                    (keydown.enter)="selectNode(node, $event)"
                    (keydown.space)="selectNode(node, $event)"
                  >
                    <rect
                      [attr.x]="node.x"
                      [attr.y]="node.y"
                      [attr.width]="node.width"
                      [attr.height]="node.height"
                      rx="10"
                      [attr.fill]="selected ? '#1D222D' : '#14161C'"
                      [attr.stroke]="selected ? '#3EB991' : 'rgba(255,255,255,0.14)'"
                      [attr.stroke-width]="selected ? 2 : 1"
                    />
                    <text
                      [attr.x]="node.x + 12"
                      [attr.y]="node.y + 24"
                      fill="#F5FFFA"
                      font-size="11.5"
                      font-weight="600"
                      font-family="Comfortaa, sans-serif"
                    >
                      {{ node.label }}
                    </text>
                    <text
                      [attr.x]="node.x + 12"
                      [attr.y]="node.y + 41"
                      fill="#8C94A8"
                      font-size="9.5"
                      font-family="Lexend, sans-serif"
                    >
                      {{ node.subtitle }}
                    </text>
                    <text
                      [attr.x]="node.x + 12"
                      [attr.y]="node.y + 60"
                      [attr.fill]="layerColor"
                      font-size="9"
                      font-family="monospace"
                    >
                      {{ node.port ? ':' + node.port : node.runtime.split('·')[0].trim() }}
                    </text>
                    @if (probe) {
                      <text
                        [attr.x]="node.x + node.width - 12"
                        [attr.y]="node.y + 60"
                        text-anchor="end"
                        [attr.fill]="probe.status === 'ok' ? '#3EB991' : (probe.status === 'checking' ? '#F59E0B' : '#FFB4AB')"
                        font-size="9"
                        font-family="monospace"
                      >
                        {{ probe.status === 'ok' ? probe.latencyMs + 'ms OK' : (probe.status === 'checking' ? '...' : 'Offline') }}
                      </text>
                    }
                  </g>
                }
              </g>
            </svg>

            <!-- Quiet Canvas Legend -->
            <div class="absolute bottom-2.5 left-3 right-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8C94A8] pointer-events-none">
              <div class="flex flex-wrap items-center gap-3 bg-[#0A0C10]/90 px-2.5 py-1 rounded border border-white/10">
                <span>Solid line: synchronous HTTP / SDK</span>
                <span aria-hidden="true">·</span>
                <span>Dashed line: async proxy / federation / CI</span>
              </div>
              <div class="bg-[#0A0C10]/90 px-2.5 py-1 rounded border border-white/10">
                Click any node or line to inspect · Drag to pan
              </div>
            </div>
          </div>

          <!-- Right Inspector Panel -->
          <aside class="xl:col-span-4 bg-[#14161C] border border-white/10 rounded-xl p-4 overflow-y-auto space-y-4">
            @if (selectedEdge(); as edge) {
              <div class="space-y-3">
                <div class="flex items-start justify-between gap-2 pb-3 border-b border-white/10">
                  <div>
                    <p class="text-[11px] font-medium text-[#20B2AA]">Integration Contract</p>
                    <h3 class="font-['Comfortaa'] text-base font-bold text-[#F5FFFA] mt-0.5">
                      {{ edge.label }}
                    </h3>
                    <p class="text-xs text-[#8C94A8] mt-1 font-mono">{{ edge.protocol }}</p>
                  </div>
                  <button
                    type="button"
                    (click)="clearSelection()"
                    class="px-2 py-1 rounded text-xs text-[#8C94A8] hover:text-white hover:bg-white/5 cursor-pointer"
                  >
                    Clear
                  </button>
                </div>

                <div class="space-y-2 text-xs">
                  <div class="flex items-center justify-between py-1.5 border-b border-white/5">
                    <span class="text-[#8C94A8]">Source</span>
                    <button
                      type="button"
                      (click)="selectNodeById(edge.from)"
                      class="font-medium text-[#3EB991] hover:underline cursor-pointer"
                    >
                      {{ getNodeLabel(edge.from) }}
                    </button>
                  </div>
                  <div class="flex items-center justify-between py-1.5 border-b border-white/5">
                    <span class="text-[#8C94A8]">Target</span>
                    <button
                      type="button"
                      (click)="selectNodeById(edge.to)"
                      class="font-medium text-[#3EB991] hover:underline cursor-pointer"
                    >
                      {{ getNodeLabel(edge.to) }}
                    </button>
                  </div>
                  <div class="flex items-center justify-between py-1.5 border-b border-white/5 gap-2">
                    <span class="text-[#8C94A8] shrink-0">Endpoint</span>
                    <span class="font-mono text-[#F5FFFA] text-right truncate">{{ edge.endpoint }}</span>
                  </div>
                  <div class="flex items-center justify-between py-1.5 border-b border-white/5">
                    <span class="text-[#8C94A8]">Flow Direction</span>
                    <span class="text-[#F5FFFA]">{{ edge.direction === 'bi' ? 'Bidirectional' : 'Unidirectional' }}</span>
                  </div>
                </div>

                <div class="pt-1">
                  <h4 class="text-xs font-semibold text-[#F5FFFA] mb-1">Security & Boundary</h4>
                  <p class="text-xs text-[#8C94A8] leading-relaxed">{{ edge.securityNote }}</p>
                </div>
              </div>
            } @else if (selectedNode(); as node) {
              <div class="space-y-4">
                <div class="pb-3 border-b border-white/10">
                  <p class="text-[11px] font-medium" [style.color]="getLayerColor(node.layer)">
                    {{ getLayerLabel(node.layer) }}
                  </p>
                  <h3 class="font-['Comfortaa'] text-base font-bold text-[#F5FFFA] mt-0.5">
                    {{ node.label }}
                  </h3>
                  <p class="text-xs text-[#8C94A8] mt-1 leading-relaxed">{{ node.summary }}</p>
                </div>

                <!-- Metadata Rows (Zero-Pill) -->
                <div class="space-y-1.5 text-xs">
                  <div class="flex items-center justify-between py-1 border-b border-white/5 gap-2">
                    <span class="text-[#8C94A8]">Runtime</span>
                    <span class="text-[#F5FFFA] text-right">{{ node.runtime }}</span>
                  </div>
                  @if (node.port) {
                    <div class="flex items-center justify-between py-1 border-b border-white/5">
                      <span class="text-[#8C94A8]">Port</span>
                      <span class="font-mono tabular-nums text-[#F5FFFA]">{{ node.port }}</span>
                    </div>
                  }
                  <div class="flex items-center justify-between py-1 border-b border-white/5 gap-2">
                    <span class="text-[#8C94A8] shrink-0">Entry File</span>
                    <span class="font-mono text-[#F5FFFA] truncate">{{ node.sourcePath }}</span>
                  </div>
                  <div class="flex items-start justify-between py-1 border-b border-white/5 gap-3">
                    <span class="text-[#8C94A8] shrink-0">Security</span>
                    <span class="text-[#F5FFFA] text-right">{{ node.securityBoundary }}</span>
                  </div>
                </div>

                <!-- Exposed Endpoints -->
                <div>
                  <h4 class="text-xs font-semibold text-[#F5FFFA] mb-1.5">Contracts & Endpoints</h4>
                  <ul class="space-y-1">
                    @for (ep of node.endpoints; track ep) {
                      <li class="font-mono text-[11px] text-[#3EB991] py-1 px-2 rounded bg-[#0E1015] truncate">
                        {{ ep }}
                      </li>
                    }
                  </ul>
                </div>

                <!-- Connected Nodes -->
                <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-3">
                  <div>
                    <h4 class="text-xs font-semibold text-[#F5FFFA] mb-1.5">
                      Upstream Callers ({{ inboundEdges().length }})
                    </h4>
                    @if (inboundEdges().length === 0) {
                      <p class="text-[11px] text-[#8C94A8]">Entry point or standalone subsystem.</p>
                    } @else {
                      <div class="space-y-1">
                        @for (inEdge of inboundEdges(); track inEdge.id) {
                          <button
                            type="button"
                            (click)="selectNodeById(inEdge.from)"
                            class="w-full text-left px-2.5 py-1.5 rounded bg-[#0E1015] hover:bg-[#1C202A] text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors"
                          >
                            <span class="text-[#F5FFFA] truncate">{{ getNodeLabel(inEdge.from) }}</span>
                            <span class="text-[10px] font-mono text-[#8C94A8] shrink-0">{{ inEdge.label }}</span>
                          </button>
                        }
                      </div>
                    }
                  </div>

                  <div>
                    <h4 class="text-xs font-semibold text-[#F5FFFA] mb-1.5">
                      Downstream Dependencies ({{ outboundEdges().length }})
                    </h4>
                    @if (outboundEdges().length === 0) {
                      <p class="text-[11px] text-[#8C94A8]">Terminal persistence or runtime target.</p>
                    } @else {
                      <div class="space-y-1">
                        @for (outEdge of outboundEdges(); track outEdge.id) {
                          <button
                            type="button"
                            (click)="selectNodeById(outEdge.to)"
                            class="w-full text-left px-2.5 py-1.5 rounded bg-[#0E1015] hover:bg-[#1C202A] text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors"
                          >
                            <span class="text-[#F5FFFA] truncate">{{ getNodeLabel(outEdge.to) }}</span>
                            <span class="text-[10px] font-mono text-[#8C94A8] shrink-0">{{ outEdge.label }}</span>
                          </button>
                        }
                      </div>
                    }
                  </div>
                </div>

                <!-- Live Health Result & Actions -->
                @if (probeResults()[node.id]; as probe) {
                  <div class="p-2.5 rounded-lg bg-[#0E1015] border border-white/10 text-xs flex items-center justify-between gap-2">
                    <span [class.text-[#3EB991]]="probe.status === 'ok'" [class.text-[#FFB4AB]]="probe.status === 'error'" [class.text-[#F59E0B]]="probe.status === 'checking'">
                      {{ probe.status === 'ok' ? 'Reachable' : (probe.status === 'checking' ? 'Probing...' : 'Unreachable') }}
                    </span>
                    <span class="font-mono tabular-nums text-[#8C94A8]">{{ probe.message }}</span>
                  </div>
                }

                <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                  @if (node.healthProbeUrl) {
                    <button
                      type="button"
                      (click)="probeNodeHealth(node)"
                      class="px-3 py-1.5 rounded-lg bg-[#22252F] hover:bg-[#2B303E] border border-white/10 text-xs font-medium text-[#F5FFFA] cursor-pointer whitespace-nowrap"
                    >
                      Check Endpoint
                    </button>
                  }
                  @if (node.appLauncherId && node.appComponentName) {
                    <button
                      type="button"
                      (click)="openRelatedApp(node)"
                      class="px-3 py-1.5 rounded-lg bg-[#3EB991] hover:bg-[#52caa1] text-[#0E1015] text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Open {{ node.appDisplayName }}
                    </button>
                  }
                </div>
              </div>
            } @else {
              <div class="py-12 text-center space-y-2">
                <p class="text-sm font-medium text-[#F5FFFA]">Select a service or connection</p>
                <p class="text-xs text-[#8C94A8]">
                  Click any node in the architecture map to inspect endpoints, security boundaries, and live health checks.
                </p>
              </div>
            }
          </aside>
        </div>
      } @else {
        <!-- Integration Matrix Table View -->
        <div class="flex-1 min-h-0 overflow-auto bg-[#14161C] border border-white/10 rounded-xl">
          <table class="w-full text-left border-collapse text-xs">
            <thead class="sticky top-0 bg-[#1A1D26] border-b border-white/10 text-[#8C94A8]">
              <tr>
                <th class="py-2.5 px-4 font-medium">Source Service</th>
                <th class="py-2.5 px-4 font-medium">Target Service</th>
                <th class="py-2.5 px-4 font-medium">Protocol</th>
                <th class="py-2.5 px-4 font-medium">Contract / Endpoint</th>
                <th class="py-2.5 px-4 font-medium">Security Boundary</th>
                <th class="py-2.5 px-4 font-medium text-right">Direction</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-white/5">
              @for (edge of filteredMatrixEdges(); track edge.id) {
                <tr
                  class="hover:bg-white/5 transition-colors cursor-pointer"
                  (click)="inspectEdgeInTopology(edge)"
                >
                  <td class="py-2.5 px-4 font-medium text-[#F5FFFA] whitespace-nowrap">{{ getNodeLabel(edge.from) }}</td>
                  <td class="py-2.5 px-4 font-medium text-[#3EB991] whitespace-nowrap">{{ getNodeLabel(edge.to) }}</td>
                  <td class="py-2.5 px-4 font-mono text-[#8C94A8] whitespace-nowrap">{{ edge.protocol }}</td>
                  <td class="py-2.5 px-4 font-mono text-[#F5FFFA]">{{ edge.endpoint }}</td>
                  <td class="py-2.5 px-4 text-[#8C94A8]">{{ edge.securityNote }}</td>
                  <td class="py-2.5 px-4 text-right font-mono text-[#8C94A8] whitespace-nowrap">
                    {{ edge.direction === 'bi' ? 'Bi-dir' : 'Uni-dir' }}
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="6" class="py-10 text-center text-[#8C94A8]">
                    No integration contracts match the current filter.
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </div>
  `,
})
export class ArchitectureDiagramComponent {
  readonly pid = input<string>();
  private readonly windowManager = inject(WindowManagerService);

  public readonly Math = Math;
  public readonly layers = ARCH_LAYERS;
  public readonly nodes = ARCH_NODES;
  public readonly edges = ARCH_EDGES;

  public readonly viewMode = signal<'topology' | 'matrix'>('topology');
  public readonly selectedLayer = signal<ArchLayerId | 'all'>('all');
  public readonly searchQuery = signal<string>('');
  public readonly selectedNodeId = signal<string | null>('hono-gateway');
  public readonly selectedEdgeId = signal<string | null>(null);
  public readonly animateFlow = signal<boolean>(true);
  public readonly zoom = signal<number>(1);
  public readonly panX = signal<number>(0);
  public readonly panY = signal<number>(0);
  public readonly isPanning = signal<boolean>(false);
  public readonly probingAll = signal<boolean>(false);
  public readonly probeResults = signal<Record<string, ProbeResult>>({});

  private panStartX = 0;
  private panStartY = 0;
  private panOriginX = 0;
  private panOriginY = 0;

  public readonly selectedNode = computed<ArchNode | null>(() => {
    const id = this.selectedNodeId();
    return id ? (this.nodes.find((n) => n.id === id) ?? null) : null;
  });

  public readonly selectedEdge = computed<ArchEdge | null>(() => {
    const id = this.selectedEdgeId();
    return id ? (this.edges.find((e) => e.id === id) ?? null) : null;
  });

  public readonly inboundEdges = computed<ArchEdge[]>(() => {
    const id = this.selectedNodeId();
    if (!id) return [];
    return this.edges.filter((e) => e.to === id);
  });

  public readonly outboundEdges = computed<ArchEdge[]>(() => {
    const id = this.selectedNodeId();
    if (!id) return [];
    return this.edges.filter((e) => e.from === id);
  });

  public readonly filteredMatrixEdges = computed<ArchEdge[]>(() => {
    const layer = this.selectedLayer();
    const query = this.searchQuery().trim().toLowerCase();
    return this.edges.filter((edge) => {
      const fromNode = this.nodes.find((n) => n.id === edge.from);
      const toNode = this.nodes.find((n) => n.id === edge.to);
      const layerMatch = layer === 'all' || fromNode?.layer === layer || toNode?.layer === layer;
      if (!layerMatch) return false;
      if (!query) return true;
      return (
        edge.label.toLowerCase().includes(query) ||
        edge.protocol.toLowerCase().includes(query) ||
        edge.endpoint.toLowerCase().includes(query) ||
        (fromNode?.label.toLowerCase().includes(query) ?? false) ||
        (toNode?.label.toLowerCase().includes(query) ?? false)
      );
    });
  });

  public onSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement | null)?.value ?? '';
    this.searchQuery.set(value);
  }

  public getLayerColor(layerId: ArchLayerId): string {
    return this.layers.find((l) => l.id === layerId)?.accentHex ?? '#8C94A8';
  }

  public getLayerLabel(layerId: ArchLayerId): string {
    return this.layers.find((l) => l.id === layerId)?.label ?? layerId;
  }

  public getNodeLabel(nodeId: string): string {
    return this.nodes.find((n) => n.id === nodeId)?.label ?? nodeId;
  }

  public isLayerActive(layerId: ArchLayerId): boolean {
    const active = this.selectedLayer();
    return active === 'all' || active === layerId;
  }

  public isNodeHighlighted(node: ArchNode): boolean {
    const layer = this.selectedLayer();
    const query = this.searchQuery().trim().toLowerCase();
    if (layer !== 'all' && node.layer !== layer) {
      return false;
    }
    if (query) {
      const matches =
        node.label.toLowerCase().includes(query) ||
        node.subtitle.toLowerCase().includes(query) ||
        node.runtime.toLowerCase().includes(query) ||
        node.sourcePath.toLowerCase().includes(query) ||
        node.endpoints.some((e) => e.toLowerCase().includes(query)) ||
        (node.port?.includes(query) ?? false);
      if (!matches) return false;
    }
    const selEdge = this.selectedEdge();
    if (selEdge) {
      return node.id === selEdge.from || node.id === selEdge.to;
    }
    const selNodeId = this.selectedNodeId();
    if (!selNodeId) return true;
    if (node.id === selNodeId) return true;
    return this.edges.some(
      (e) => (e.from === selNodeId && e.to === node.id) || (e.to === selNodeId && e.from === node.id),
    );
  }

  public isEdgeVisible(edge: ArchEdge): boolean {
    const layer = this.selectedLayer();
    if (layer === 'all') return true;
    const fromNode = this.nodes.find((n) => n.id === edge.from);
    const toNode = this.nodes.find((n) => n.id === edge.to);
    return fromNode?.layer === layer || toNode?.layer === layer;
  }

  public isEdgeHighlighted(edge: ArchEdge): boolean {
    if (this.selectedEdgeId() === edge.id) return true;
    const selNodeId = this.selectedNodeId();
    if (!selNodeId) return false;
    return edge.from === selNodeId || edge.to === selNodeId;
  }

  public buildEdgePath(edge: ArchEdge): string {
    const from = this.nodes.find((n) => n.id === edge.from);
    const to = this.nodes.find((n) => n.id === edge.to);
    if (!from || !to) return '';

    // Same column vertical connector
    if (Math.abs(from.x - to.x) < 10) {
      const startX = from.x + from.width / 2;
      const startY = from.y < to.y ? from.y + from.height : from.y;
      const endY = from.y < to.y ? to.y : to.y + to.height;
      return `M ${startX} ${startY} L ${startX} ${endY}`;
    }

    const forward = from.x < to.x;
    const startX = forward ? from.x + from.width : from.x;
    const startY = from.y + from.height / 2;
    const endX = forward ? to.x : to.x + to.width;
    const endY = to.y + to.height / 2;
    const dx = Math.abs(endX - startX);
    const ctrlOffset = Math.max(44, dx * 0.45);
    const c1x = forward ? startX + ctrlOffset : startX - ctrlOffset;
    const c2x = forward ? endX - ctrlOffset : endX + ctrlOffset;

    return `M ${startX} ${startY} C ${c1x} ${startY}, ${c2x} ${endY}, ${endX} ${endY}`;
  }

  public selectNode(node: ArchNode, event?: Event): void {
    event?.stopPropagation();
    this.selectedEdgeId.set(null);
    this.selectedNodeId.set(node.id);
  }

  public selectNodeById(nodeId: string): void {
    const node = this.nodes.find((n) => n.id === nodeId);
    if (node) {
      this.selectedEdgeId.set(null);
      this.selectedNodeId.set(node.id);
      this.viewMode.set('topology');
    }
  }

  public selectEdge(edge: ArchEdge, event?: Event): void {
    event?.stopPropagation();
    this.selectedNodeId.set(null);
    this.selectedEdgeId.set(edge.id);
  }

  public inspectEdgeInTopology(edge: ArchEdge): void {
    this.selectedNodeId.set(null);
    this.selectedEdgeId.set(edge.id);
    this.viewMode.set('topology');
  }

  public clearSelection(): void {
    this.selectedNodeId.set(null);
    this.selectedEdgeId.set(null);
  }

  public zoomIn(): void {
    this.zoom.update((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))));
  }

  public zoomOut(): void {
    this.zoom.update((z) => Math.max(0.65, Number((z - 0.15).toFixed(2))));
  }

  public resetView(): void {
    this.zoom.set(1);
    this.panX.set(0);
    this.panY.set(0);
  }

  public startPan(event: MouseEvent): void {
    if (event.button !== 0) return;
    this.isPanning.set(true);
    this.panStartX = event.clientX;
    this.panStartY = event.clientY;
    this.panOriginX = this.panX();
    this.panOriginY = this.panY();
  }

  public onPanMove(event: MouseEvent): void {
    if (!this.isPanning()) return;
    this.panX.set(this.panOriginX + (event.clientX - this.panStartX));
    this.panY.set(this.panOriginY + (event.clientY - this.panStartY));
  }

  public endPan(): void {
    this.isPanning.set(false);
  }

  public async probeNodeHealth(node: ArchNode): Promise<void> {
    if (!node.healthProbeUrl || typeof fetch === 'undefined') return;
    this.probeResults.update((curr) => ({
      ...curr,
      [node.id]: { status: 'checking', message: 'Probing...', checkedAt: Date.now() },
    }));

    const start = performance.now();
    try {
      const res = await fetch(node.healthProbeUrl, { signal: AbortSignal.timeout(4000) });
      const latencyMs = Math.max(1, Math.round(performance.now() - start));
      this.probeResults.update((curr) => ({
        ...curr,
        [node.id]: {
          status: res.ok ? 'ok' : 'error',
          httpCode: res.status,
          latencyMs,
          message: `HTTP ${res.status} · ${latencyMs} ms`,
          checkedAt: Date.now(),
        },
      }));
    } catch {
      this.probeResults.update((curr) => ({
        ...curr,
        [node.id]: {
          status: 'error',
          message: 'Request unreachable',
          checkedAt: Date.now(),
        },
      }));
    }
  }

  public async probeAllHealth(): Promise<void> {
    if (this.probingAll()) return;
    this.probingAll.set(true);
    try {
      const probeable = this.nodes.filter((n) => Boolean(n.healthProbeUrl));
      await Promise.all(probeable.map((node) => this.probeNodeHealth(node)));
    } finally {
      this.probingAll.set(false);
    }
  }

  public openRelatedApp(node: ArchNode): void {
    if (!node.appLauncherId || !node.appComponentName) return;
    this.windowManager.openApp({
      id: node.appLauncherId,
      name: node.appDisplayName || node.label,
      icon: 'apps',
      componentName: node.appComponentName,
      entryComponent: node.appComponentName,
      category: 'developer',
    });
  }

  public getProtocolSummary(protocol: ArchProtocol): number {
    return this.edges.filter((e) => e.protocol === protocol).length;
  }
}
