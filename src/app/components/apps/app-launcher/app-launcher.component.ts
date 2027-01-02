import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  Input,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ProcessDescriptor } from '../../../models/host.models';
import { NativeFederationService, RemoteDefinition } from '../../../services/native-federation.service';
import { WindowManagerService } from '../../../services/window-manager.service';
import { TablerIconComponent } from '../../common/tabler-icon.component';

export interface AppLauncherItem {
  id: string;
  name: string;
  category: 'productivity' | 'system' | 'database' | 'security' | 'developer' | 'ai' | 'federated';
  icon: string;
  description: string;
  version: string;
  componentName: string;
  isFederated?: boolean;
  federatedConfig?: unknown;
}

@Component({
  selector: 'app-app-launcher',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, TablerIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col h-full space-y-5 font-['Lexend'] text-[#F5FFFA]">
      <!-- Header -->
      <header class="flex flex-col md:flex-row md:items-center justify-between pb-4 border-b border-white/10 gap-3">
        <div>
          <h2 class="font-['Comfortaa'] text-2xl font-bold text-[#F5FFFA] flex items-center space-x-2.5">
            <app-tabler-icon name="apps" size="24" class="text-[#3EB991]" />
            <span>Applications</span>
          </h2>
          <p class="text-xs text-[#8C94A8] mt-1 font-light">
            Workspace applications, database studio, files, and system tools.
          </p>
        </div>
      </header>

      <!-- Filter Bar: Search Input -->
      <section aria-label="App Filters" class="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-[#12141A]/80 border border-white/10 rounded-xl p-3">
        <!-- Search Input -->
        <div class="relative flex-1">
          <app-tabler-icon name="search" size="16" class="absolute left-3 top-1/2 -translate-y-1/2 text-[#8C94A8] pointer-events-none" />
          <input
            type="search"
            [formControl]="searchControl"
            placeholder="Search applications, tools, or files..."
            class="w-full pl-9 pr-4 py-2 rounded-lg bg-[#0D0E12] border border-white/10 text-xs text-[#F5FFFA] placeholder-[#8C94A8]/60 focus:outline-none focus:border-[#3EB991] focus:ring-1 focus:ring-[#3EB991]/50 transition-all font-['Lexend']"
          />
        </div>
      </section>

      <!-- Applications Grid -->
      <div class="flex-1 overflow-y-auto pr-1">
        @if (filteredApps().length === 0) {
          <div class="flex flex-col items-center justify-center h-48 rounded-xl border border-dashed border-white/10 p-6 text-center">
            <app-tabler-icon name="search_off" size="32" class="text-[#8C94A8] mb-2" />
            <p class="text-sm font-semibold text-[#F5FFFA]">No matching applications found</p>
            <p class="text-xs text-[#8C94A8] mt-1">Try refining your search keyword.</p>
          </div>
        } @else {
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            @for (app of filteredApps(); track app.id) {
              @let procState = getProcessState(app.id);
              <article 
                class="relative flex flex-col justify-between rounded-xl bg-[rgba(18,20,26,0.72)] backdrop-blur-md border border-white/10 hover:border-[#3EB991] p-4 transition-all duration-200 hover:-translate-y-0.5 shadow-md hover:shadow-[#3EB991]/15 group">
                
                <!-- Card Header -->
                <div>
                  <div class="flex items-start justify-between mb-3">
                    <div class="w-11 h-11 rounded-xl bg-gradient-to-br from-[#1A1D24] to-[#12141A] border border-white/10 flex items-center justify-center text-[#3EB991] group-hover:scale-105 group-hover:border-[#3EB991]/50 group-hover:shadow-[0_0_12px_rgba(62,185,145,0.3)] transition-all">
                      <app-tabler-icon [name]="app.icon" size="20" />
                    </div>

                    <!-- Category & Status Badge -->
                    <div class="flex flex-col items-end space-y-1">
                      <span class="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full border"
                        [class.bg-[#3EB991]/10]="app.category === 'productivity'"
                        [class.text-[#3EB991]]="app.category === 'productivity'"
                        [class.border-[#3EB991]/25]="app.category === 'productivity'"
                        [class.bg-[#20B2AA]/10]="app.category === 'database' || app.category === 'system'"
                        [class.text-[#20B2AA]]="app.category === 'database' || app.category === 'system'"
                        [class.border-[#20B2AA]/25]="app.category === 'database' || app.category === 'system'"
                        [class.bg-[#dfb7ff]/10]="app.category === 'security' || app.category === 'ai'"
                        [class.text-[#dfb7ff]]="app.category === 'security' || app.category === 'ai'"
                        [class.border-[#dfb7ff]/25]="app.category === 'security' || app.category === 'ai'"
                        [class.bg-[#E0218A]/10]="app.category === 'federated' || app.category === 'developer'"
                        [class.text-[#FF2A9D]]="app.category === 'federated' || app.category === 'developer'"
                        [class.border-[#E0218A]/25]="app.category === 'federated' || app.category === 'developer'">
                        {{ app.category }}
                      </span>

                      @if (procState) {
                        <span class="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center space-x-1">
                          <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
                          <span>{{ isProcessMinimized(procState.pid) ? 'MINIMIZED' : 'RUNNING' }}</span>
                        </span>
                      }
                    </div>
                  </div>

                  <!-- Title & Description -->
                  <h3 class="font-['Comfortaa'] font-semibold text-sm text-[#F5FFFA] group-hover:text-[#3EB991] transition-colors flex items-center space-x-1.5">
                    <span>{{ app.name }}</span>
                    @if (app.isFederated) {
                      <span class="text-[9px] font-mono px-1 rounded bg-[#6A0DAD]/30 text-[#dfb7ff] border border-[#dfb7ff]/30">MFE</span>
                    }
                  </h3>
                  <p class="text-xs text-[#8C94A8] mt-1.5 line-clamp-2 leading-relaxed font-light">
                    {{ app.description }}
                  </p>
                </div>

                <!-- Footer with Version & Launch Action -->
                <div class="mt-4 pt-3 border-t border-white/5 flex items-center justify-between">
                  <span class="text-[10px] font-mono text-[#8C94A8]">{{ app.version }}</span>

                  <button
                    type="button"
                    class="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition-all cursor-pointer shadow-sm focus:outline-none"
                    [class.bg-[#3EB991]]="!procState"
                    [class.text-[#0D0E12]]="!procState"
                    [class.hover:bg-[#52caa1]]="!procState"
                    [class.hover:shadow-[0_0_12px_rgba(62,185,145,0.5)]]="!procState"
                    [class.bg-[#20B2AA]/20]="procState"
                    [class.text-[#20B2AA]]="procState"
                    [class.border]="procState"
                    [class.border-[#20B2AA]/50]="procState"
                    [class.hover:bg-[#20B2AA]/30]="procState"
                    (click)="launch(app)">
                    <app-tabler-icon [name]="procState ? 'visibility' : 'launch'" size="16" />
                    <span>{{ procState ? (isProcessMinimized(procState.pid) ? 'Restore' : 'Bring to Front') : 'Launch' }}</span>
                  </button>
                </div>
              </article>
            }
          </div>
        }
      </div>

      <!-- Bottom Quick Launch Toolbar -->
      <footer class="pt-3 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between text-xs text-[#8C94A8] gap-2">
        <div class="flex items-center space-x-3">
          <span class="flex items-center space-x-1">
            <app-tabler-icon name="check_circle" size="16" class="text-[#3EB991]" />
            <span>Host Desktop • Ready</span>
          </span>
          <span class="hidden sm:inline-block">•</span>
          <span class="hidden sm:inline-block font-mono">Port 3000</span>
        </div>
      </footer>
    </div>
  `,
})
export class AppLauncherComponent {
  @Input() pid?: string;

  protected readonly windowManager = inject(WindowManagerService);
  protected readonly federationService = inject(NativeFederationService);

  public readonly searchQuery = signal<string>('');
  public readonly searchControl = new FormControl<string>('', { nonNullable: true });
  public readonly selectedCategory = signal<string>('all');

  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    this.searchControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((val) => {
      this.searchQuery.set(val || '');
    });
  }

  public readonly categories = [
    { id: 'all', label: 'All', icon: 'grid_view' },
    { id: 'productivity', label: 'Productivity', icon: 'work' },
    { id: 'database', label: 'Databases', icon: 'storage' },
    { id: 'security', label: 'Security & Access', icon: 'shield' },
    { id: 'ai', label: 'AI Assistant', icon: 'psychology' },
    { id: 'developer', label: 'Developer Tools', icon: 'code' },
    { id: 'federated', label: 'Extensions', icon: 'hub' },
  ];

  // Base core catalogue
  private readonly coreApps: AppLauncherItem[] = [
    {
      id: 'appwrite-databases',
      name: 'Databases & Tables',
      category: 'database',
      icon: 'storage',
      description:
        'Manage multi-tenant databases, explore table records, run queries, and generate server SDK code.',
      version: 'v2.4.0',
      componentName: 'AppwriteDatabasesComponent',
    },
    {
      id: 'projects-manager',
      name: 'Projects & Workspaces',
      category: 'database',
      icon: 'folder_special',
      description: 'Manage projects, workspace records, team assignees, and delivery milestones.',
      version: 'v1.0.0',
      componentName: 'ProjectsManagerComponent',
    },
    {
      id: 'agentfs-explorer',
      name: 'Files & Documents',
      category: 'productivity',
      icon: 'folder_open',
      description:
        'OS file explorer for viewing, editing, and managing document files, markdown, and assets.',
      version: 'v2.4.0',
      componentName: 'AgentFsExplorerComponent',
    },
    {
      id: 'chat-window',
      name: 'AI Assistant',
      category: 'ai',
      icon: 'chat',
      description:
        'Conversational AI assistant powered by Gemini for writing, code generation, and task automation.',
      version: 'v1.1.0',
      componentName: 'ChatWindowComponent',
    },
    {
      id: 'agentic-value-framework',
      name: 'Analytics & Insights',
      category: 'ai',
      icon: 'insights',
      description: 'Key performance indicators, ROI analytics, and operational efficiency insights.',
      version: 'v1.0.0',
      componentName: 'AgenticValueFrameworkComponent',
    },
    {
      id: 'security-audit',
      name: 'Security & Access Logs',
      category: 'security',
      icon: 'verified_user',
      description: 'System audit trail, role-based access review, and security compliance events.',
      version: 'v2.4.0',
      componentName: 'SecurityAuditComponent',
    },
    {
      id: 'wopi-office',
      name: 'Office Documents',
      category: 'productivity',
      icon: 'description',
      description: 'Collaborative document, spreadsheet, and slide editor with real-time saving.',
      version: 'v2026.4',
      componentName: 'WopiOfficeComponent',
    },
    {
      id: 'gateway-console',
      name: 'Cloud Services & Gateway',
      category: 'system',
      icon: 'dns',
      description: 'Monitor backend API services, routing health, and system connectivity.',
      version: 'v1.8.2',
      componentName: 'GatewayConsoleComponent',
    },
    {
      id: 'terminal',
      name: 'Terminal Shell',
      category: 'developer',
      icon: 'terminal',
      description: 'Interactive command-line terminal and shell environment for system operations.',
      version: 'v3.0.1',
      componentName: 'TerminalComponent',
    },
    {
      id: 'app-store',
      name: 'App Store',
      category: 'system',
      icon: 'storefront',
      description: 'Explore and install additional workspace applications and extensions.',
      version: 'v2.4.0',
      componentName: 'AppStoreComponent',
    },
    {
      id: 'native-federation',
      name: 'App Extensions Studio',
      category: 'developer',
      icon: 'hub',
      description: 'Manage modular applications, remote plugins, and runtime micro-frontends.',
      version: 'v22.2.0',
      componentName: 'RemoteContainerComponent',
    },
    {
      id: 'cicd-pipeline',
      name: 'Deployments & Releases',
      category: 'developer',
      icon: 'alt_route',
      description: 'Continuous integration pipelines, build status, and automated deployment checks.',
      version: 'v2.5.0',
      componentName: 'CicdPipelineComponent',
    },
    {
      id: 'architecture-diagram',
      name: 'System Architecture Map',
      category: 'developer',
      icon: 'account_tree',
      description:
        'Interactive service topology, integration boundaries, protocols, and live health probes across the stack.',
      version: 'v1.0.0',
      componentName: 'ArchitectureDiagramComponent',
    },
    {
      id: 'monitoring-dashboard',
      name: 'Post-Deployment Monitoring',
      category: 'system',
      icon: 'dashboard',
      description:
        'Track CI/CD pipeline runs, unit/integration/e2e test suites, latency percentiles, and live Sentry alerts.',
      version: 'v1.0.0',
      componentName: 'MonitoringDashboardComponent',
    },
    {
      id: 'uat-portal',
      name: 'Release Checklist',
      category: 'productivity',
      icon: 'fact_check',
      description: 'Quality assurance checklist and acceptance verification before release sign-off.',
      version: 'v1.0.0',
      componentName: 'UatPortalComponent',
    },
    {
      id: 'feedback-hub',
      name: 'User Feedback',
      category: 'productivity',
      icon: 'rate_review',
      description: 'Submit ratings, user feedback, and review feature request backlogs.',
      version: 'v1.0.0',
      componentName: 'FeedbackHubComponent',
    },
    {
      id: 'settings',
      name: 'System Settings',
      category: 'system',
      icon: 'settings',
      description: 'Customize appearance, window behavior, audio preferences, and desktop notifications.',
      version: 'v2.4.0',
      componentName: 'SettingsComponent',
    },
  ];

  // Combined apps including dynamic remotes from NativeFederationService
  public readonly allApps = computed<AppLauncherItem[]>(() => {
    const remotes = this.federationService.remotes();
    const federatedItems: AppLauncherItem[] = remotes.map((rem: RemoteDefinition) => ({
      id: `remote-${rem.name}`,
      name: `${rem.name.replace(/^remote-/, '').toUpperCase()} (Micro-Frontend)`,
      category: rem.name.includes('copilot') ? 'ai' : 'federated',
      icon: rem.name.includes('analytics')
        ? 'insights'
        : rem.name.includes('copilot')
          ? 'psychology'
          : 'layers',
      description:
        rem.description || `Dynamic Native Federation remote micro-frontend served from ${rem.url}`,
      version: rem.version || 'v1.0.0',
      componentName: 'RemoteContainerComponent',
      isFederated: true,
      federatedConfig: { url: rem.url, exposedModule: rem.exposedModule },
    }));

    return [...this.coreApps, ...federatedItems];
  });

  // Filtered applications based on category and search query
  public readonly filteredApps = computed<AppLauncherItem[]>(() => {
    const list = this.allApps();
    const category = this.selectedCategory();
    const search = this.searchQuery().trim().toLowerCase();

    return list.filter((item) => {
      const matchCat = category === 'all' || item.category === category;
      const matchSearch =
        !search ||
        item.name.toLowerCase().includes(search) ||
        item.description.toLowerCase().includes(search) ||
        item.id.toLowerCase().includes(search);
      return matchCat && matchSearch;
    });
  });

  public readonly runningProcessesCount = computed(() => {
    return this.windowManager.processes().filter((p) => p.isOpen).length;
  });

  public getProcessState(appId: string): ProcessDescriptor | undefined {
    return this.windowManager
      .processes()
      .find((p) => p.isOpen && (p.appId === appId || p.pid === `proc_${appId}` || p.pid === appId));
  }

  public isProcessMinimized(pid: string): boolean {
    const bounds = this.windowManager.getBounds(pid);
    return bounds ? bounds.isMinimized : false;
  }

  public launch(app: AppLauncherItem): void {
    const existing = this.getProcessState(app.id);
    if (existing) {
      if (this.isProcessMinimized(existing.pid)) {
        this.windowManager.restoreWindow(existing.pid);
      }
      this.windowManager.focusWindow(existing.pid);
      return;
    }

    this.windowManager.openApp({
      id: app.id,
      name: app.name,
      title: app.name,
      icon: app.icon,
      componentName: app.componentName,
      entryComponent: app.componentName,
      category: app.category,
      isFederated: app.isFederated,
      federatedConfig: app.federatedConfig,
    });
  }

  public launchAllEssentials(): void {
    const essentials = ['terminal', 'appwrite-databases', 'wopi-office'];
    for (const id of essentials) {
      const found = this.allApps().find((a) => a.id === id);
      if (found) {
        this.launch(found);
      }
    }
  }
}
