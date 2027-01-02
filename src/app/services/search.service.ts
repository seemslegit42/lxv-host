import { Injectable, inject, signal } from '@angular/core';
import { WindowManagerService } from './window-manager.service';

export interface SearchItem {
  id: string;
  name: string;
  type: 'app' | 'file' | 'command';
  icon: string; // Tabler icon name
  action: () => void;
}

@Injectable({ providedIn: 'root' })
export class SearchService {
  private readonly wm = inject(WindowManagerService);
  readonly isVisible = signal(false);
  readonly items = signal<SearchItem[]>([]);

  constructor() {
    this.items.set([
      {
        id: 'databases',
        name: 'Databases & Tables',
        type: 'app',
        icon: 'database',
        action: () =>
          this.wm.openApp({
            id: 'appwrite-databases',
            name: 'Databases',
            icon: 'database',
            category: 'database',
          }),
      },
      {
        id: 'app-launcher',
        name: 'Applications',
        type: 'app',
        icon: 'apps',
        action: () => this.wm.openApp({ id: 'app-launcher', name: 'Applications', icon: 'apps' }),
      },
      {
        id: 'chat-window',
        name: 'AI Assistant',
        type: 'app',
        icon: 'message',
        action: () =>
          this.wm.openApp({ id: 'chat-window', name: 'AI Assistant', icon: 'chat', category: 'ai' }),
      },
      {
        id: 'avf',
        name: 'Analytics & Insights',
        type: 'app',
        icon: 'network',
        action: () =>
          this.wm.openApp({
            id: 'agentic-value-framework',
            name: 'Analytics & Insights',
            icon: 'insights',
            category: 'ai',
          }),
      },
      {
        id: 'terminal',
        name: 'Terminal Shell',
        type: 'app',
        icon: 'terminal',
        action: () =>
          this.wm.openApp({
            id: 'terminal',
            name: 'Terminal Shell',
            icon: 'terminal',
            category: 'developer',
          }),
      },
      {
        id: 'security-audit',
        name: 'Security & Access Logs',
        type: 'app',
        icon: 'shield',
        action: () =>
          this.wm.openApp({
            id: 'security-audit',
            name: 'Security & Access Logs',
            icon: 'verified_user',
            category: 'security',
          }),
      },
      {
        id: 'architecture-diagram',
        name: 'System Architecture Map',
        type: 'app',
        icon: 'account_tree',
        action: () =>
          this.wm.openApp({
            id: 'architecture-diagram',
            name: 'System Architecture Map',
            icon: 'account_tree',
            category: 'developer',
          }),
      },
      {
        id: 'monitoring-dashboard',
        name: 'Post-Deployment Monitoring',
        type: 'app',
        icon: 'dashboard',
        action: () =>
          this.wm.openApp({
            id: 'monitoring-dashboard',
            name: 'Post-Deployment Monitoring',
            icon: 'dashboard',
            category: 'system',
          }),
      },
      {
        id: 'settings',
        name: 'System Settings',
        type: 'app',
        icon: 'settings',
        action: () =>
          this.wm.openApp({
            id: 'settings',
            name: 'System Settings',
            icon: 'settings',
            category: 'system',
          }),
      },
    ]);
  }

  toggle() {
    this.isVisible.update((v) => !v);
  }
}
