import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { WindowManagerService } from '../../services/window-manager.service';
import { TablerIconComponent } from '../common/tabler-icon.component';

@Component({
  selector: 'app-dock',
  standalone: true,
  imports: [CommonModule, TablerIconComponent],
  template: `
    <nav aria-label="Application Dock" class="absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 bg-[#14161C]/85 backdrop-blur-2xl border border-[rgba(245,255,250,0.18)] p-1.5 sm:p-2 rounded-2xl shadow-2xl flex items-center space-x-2 sm:space-x-3 z-50 overflow-visible">
      <!-- App Launcher Button -->
      <button
        type="button"
        class="relative group w-12 h-12 rounded-xl bg-gradient-to-b from-[#222530]/90 to-[#161820]/90 hover:from-[#2A2E3D] hover:to-[#1A1C24] border border-[#3EB991]/30 hover:border-[#3EB991] flex items-center justify-center text-[#3EB991] transition-all hover:scale-110 shadow-lg shadow-[#3EB991]/10 focus:outline-none overflow-visible"
        (click)="openAppLauncher()"
        title="Applications"
      >
        <app-tabler-icon name="apps" size="28" strokeWidth="1.75" class="text-[#3EB991]" />
        <span class="absolute -top-8 px-2 py-1 rounded bg-[#08090C]/90 backdrop-blur-md text-[10px] font-mono text-[#F5FFFA] opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap shadow border border-white/10">Applications</span>
      </button>

      <!-- App Store Button -->
      <button
        type="button"
        class="relative group w-12 h-12 rounded-xl bg-gradient-to-b from-[#222530]/90 to-[#161820]/90 hover:from-[#2A2E3D] hover:to-[#1A1C24] border border-[#20B2AA]/30 hover:border-[#20B2AA] flex items-center justify-center text-[#20B2AA] transition-all hover:scale-110 shadow-lg shadow-[#20B2AA]/10 focus:outline-none overflow-visible"
        (click)="openAppStore()"
        title="App Store"
      >
        <app-tabler-icon name="building-store" size="28" strokeWidth="1.75" class="text-[#20B2AA]" />
        <span class="absolute -top-8 px-2 py-1 rounded bg-[#08090C]/90 backdrop-blur-md text-[10px] font-mono text-[#F5FFFA] opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap shadow border border-white/10">App Store</span>
      </button>

      <!-- Databases Button -->
      <button
        type="button"
        class="relative group w-12 h-12 rounded-xl bg-gradient-to-b from-[#222530]/90 to-[#161820]/90 hover:from-[#2A2E3D] hover:to-[#1A1C24] border border-[#3EB991]/30 hover:border-[#3EB991] flex items-center justify-center text-[#3EB991] transition-all hover:scale-110 shadow-lg shadow-[#3EB991]/10 focus:outline-none overflow-visible"
        (click)="openDatabases()"
        title="Databases"
      >
        <app-tabler-icon name="database" size="28" strokeWidth="1.75" class="text-[#3EB991]" />
        <span class="absolute -top-8 px-2 py-1 rounded bg-[#08090C]/90 backdrop-blur-md text-[10px] font-mono text-[#F5FFFA] opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap shadow border border-white/10">Databases</span>
      </button>

      <div class="w-px h-8 bg-white/10 mx-1"></div>

      <!-- Active Process Icons -->
      @for (proc of windowManager.processes(); track proc.pid) {
        <button
          type="button"
          class="relative group w-12 h-12 rounded-xl bg-[#1A1C23] hover:bg-[#22252F] border flex flex-col items-center justify-center transition-all hover:scale-110 shadow-md overflow-visible text-[#dfb7ff]"
          [class.border-[#E0218A]]="proc.isOpen"
          [class.border-white/10]="!proc.isOpen"
          (click)="toggleProcess(proc.pid)"
          [title]="proc.title"
        >
          <app-tabler-icon [name]="getTablerIconName(proc.icon)" size="26" strokeWidth="1.75" class="text-[#dfb7ff]" />
          @if (proc.isOpen) {
            <span class="absolute bottom-1 w-1.5 h-1.5 rounded-full bg-[#E0218A]"></span>
          }
          <span class="absolute -top-8 px-2 py-1 rounded bg-[#08090C] text-[10px] font-mono text-[#F5FFFA] opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap shadow">{{ proc.title }}</span>
        </button>
      }
    </nav>
  `,
})
export class DockComponent {
  readonly windowManager = inject(WindowManagerService);

  getTablerIconName(icon: string): string {
    if (icon === 'database' || icon === 'storage' || icon === 'dataset' || icon === 'table_chart')
      return 'database';
    if (icon === 'terminal') return 'terminal';
    if (icon === 'settings') return 'settings';
    if (icon === 'security' || icon === 'shield' || icon === 'verified_user') return 'shield';
    if (icon === 'chat' || icon === 'message') return 'message';
    if (icon === 'storefront' || icon === 'store' || icon === 'building-store') return 'building-store';
    if (icon === 'hub' || icon === 'network') return 'network';
    if (icon === 'account_tree' || icon === 'binary-tree') return 'binary-tree';
    if (icon === 'dashboard' || icon === 'layout-dashboard') return 'layout-dashboard';
    if (icon === 'alt_route' || icon === 'route') return 'git-branch';
    if (icon === 'clipboard-check' || icon === 'fact_check') return 'clipboard-check';
    if (icon === 'message-report' || icon === 'rate_review') return 'message-report';
    if (icon === 'folder' || icon === 'folder_open' || icon === 'folder_special') return 'folder-open';
    if (icon === 'star') return 'star';
    return 'apps';
  }

  openAppLauncher() {
    this.windowManager.openApp({
      id: 'app-launcher',
      name: 'Applications',
      icon: 'apps',
    });
  }

  openAppStore() {
    this.windowManager.openApp({
      id: 'app-store',
      name: 'App Store',
      icon: 'storefront',
    });
  }

  openDatabases() {
    this.windowManager.spawnProcess(
      'appwrite-databases',
      'Databases',
      'database',
      'AppwriteDatabasesComponent',
      'database',
    );
  }

  openStudio() {
    this.windowManager.openApp({
      id: 'native-federation',
      name: 'App Extensions',
      icon: 'hub',
    });
  }

  toggleProcess(pid: string) {
    const proc = this.windowManager.processes().find((p) => p.pid === pid);
    if (!proc) return;
    if (!proc.isOpen) {
      this.windowManager.openApp({
        id: proc.appId,
        name: proc.title,
        icon: proc.icon,
        isFederated: proc.isFederated,
        federatedConfig: proc.federatedConfig,
      });
    } else if (proc.isMinimized) {
      this.windowManager.focusWindow(pid);
    } else {
      this.windowManager.focusWindow(pid);
    }
  }
}
