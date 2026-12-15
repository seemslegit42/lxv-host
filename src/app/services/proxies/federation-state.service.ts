/**
 * Federation State Management Service
 * Reactive state management for Native Federation v4 in Angular shell
 */

import { Injectable, inject, signal, computed } from '@angular/core';
import { ApiClientService } from './api-client.service';

export interface RemoteEntryManifest {
  name: string;
  version: string;
  entryModuleUrl: string;
  integrityDigest: string;
  sharedDependencies: Record<
    string,
    {
      version: string;
      singleton: boolean;
      poolId?: string;
      required?: boolean;
      eager?: boolean;
    }
  >;
  exposedModules: Record<string, string>;
}

export interface RemoteMountState {
  name: string;
  status: 'pending' | 'loading' | 'mounted' | 'error' | 'unmounted';
  error?: string;
  mountTime?: number;
  exposedModules: readonly string[];
}

export interface ImportMapConfig {
  imports: Record<string, string>;
  integrity: Record<string, string>;
  scopes?: Record<string, Record<string, string>>;
}

export interface VersionResolutionResult {
  resolved: Record<string, { version: string; poolId?: string }>;
  conflicts: Record<string, string[]>;
}

export interface DependencyPool {
  poolId: string;
  sharedDependencies: Record<string, unknown>;
  remotes: readonly string[];
}

@Injectable({ providedIn: 'root' })
export class FederationStateService {
  private readonly api = inject(ApiClientService);

  private readonly _remotes = signal<readonly RemoteEntryManifest[]>([]);
  private readonly _mountStates = signal<Map<string, RemoteMountState>>(new Map());
  private readonly _loadedModules = signal<Map<string, Map<string, unknown>>>(new Map());
  private readonly _importMap = signal<ImportMapConfig | null>(null);
  private readonly _versionResolution = signal<VersionResolutionResult | null>(null);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly remotes = computed(() => this._remotes());
  readonly mountStates = computed(() => this._mountStates());
  readonly loadedModules = computed(() => this._loadedModules());
  readonly importMap = computed(() => this._importMap());
  readonly versionResolution = computed(() => this._versionResolution());
  readonly loading = computed(() => this._loading());
  readonly error = computed(() => this._error());

  readonly mountedRemotes = computed(() =>
    this._remotes().filter((r) => this._mountStates().get(r.name)?.status === 'mounted'),
  );

  readonly pendingRemotes = computed(() =>
    this._remotes().filter((r) => {
      const state = this._mountStates().get(r.name);
      return state?.status === 'loading' || state?.status === 'pending';
    }),
  );

  async loadRemotes(): Promise<void> {
    // In real implementation, would load from config or API
    // For now, remotes are registered via registerRemote()
  }

  async registerRemote(manifest: RemoteEntryManifest): Promise<boolean> {
    try {
      const response = await this.api.federation.registerRemote(manifest).toPromise();
      if (response?.success) {
        const remotes = [...this._remotes(), manifest];
        this._remotes.set(remotes);
        return true;
      }
      return false;
    } catch (error) {
      console.error('Failed to register remote:', error);
      return false;
    }
  }

  async unregisterRemote(remoteName: string): Promise<boolean> {
    try {
      const response = await this.api.federation.unregisterRemote(remoteName).toPromise();
      if (response?.success) {
        this._remotes.set(this._remotes().filter((r) => r.name !== remoteName));
        this._mountStates.update((map) => {
          const newMap = new Map(map);
          newMap.delete(remoteName);
          return newMap;
        });
        this._loadedModules.update((map) => {
          const newMap = new Map(map);
          newMap.delete(remoteName);
          return newMap;
        });
        return true;
      }
      return false;
    } catch (error) {
      console.error('Failed to unregister remote:', error);
      return false;
    }
  }

  async resolveImportMap(): Promise<ImportMapConfig | null> {
    try {
      const response = await this.api.federation.getImportMap<ImportMapConfig>().toPromise();
      if (response?.success && response.data) {
        this._importMap.set(response.data);
        return response.data;
      }
      return null;
    } catch (error) {
      console.error('Failed to resolve import map:', error);
      return null;
    }
  }

  async loadModule<TModule = unknown>(remoteName: string, exposedKey: string): Promise<TModule | null> {
    try {
      // Update mount state
      this.updateMountState(remoteName, { status: 'loading' });

      const response = await this.api.federation.loadModule<{ module: TModule }>(remoteName, exposedKey).toPromise();
      if (response?.success && response.data) {
        const module = response.data.module;

        // Cache loaded module
        this._loadedModules.update((map) => {
          const newMap = new Map(map);
          let remoteMap = newMap.get(remoteName);
          if (!remoteMap) {
            remoteMap = new Map();
            newMap.set(remoteName, remoteMap);
          }
          remoteMap.set(exposedKey, module);
          return newMap;
        });

        // Update mount state
        this.updateMountState(remoteName, { status: 'mounted', mountTime: Date.now() });

        return module;
      }
      return null;
    } catch (error) {
      this.updateMountState(remoteName, {
        status: 'error',
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return null;
    }
  }

  async unmountRemote(remoteName: string): Promise<boolean> {
    try {
      const response = await this.api.federation.unmountRemote(remoteName).toPromise();
      if (response?.success) {
        this._loadedModules.update((map) => {
          const newMap = new Map(map);
          newMap.delete(remoteName);
          return newMap;
        });
        this.updateMountState(remoteName, { status: 'unmounted' });
        return true;
      }
      return false;
    } catch (error) {
      console.error('Failed to unmount remote:', error);
      return false;
    }
  }

  async getMountState(remoteName: string): Promise<RemoteMountState | null> {
    const state = this._mountStates().get(remoteName);
    if (!state) return null;

    // Also fetch from API for real-time state
    try {
      const response = await this.api.federation.getMountState<RemoteMountState>(remoteName).toPromise();
      if (response?.success && response.data) {
        return response.data;
      }
    } catch {
      // Ignore API errors, return cached state
    }
    return state;
  }

  async resolveVersions(): Promise<VersionResolutionResult | null> {
    try {
      const response = await this.api.federation.resolveVersions<VersionResolutionResult>().toPromise();
      if (response?.success && response.data) {
        this._versionResolution.set(response.data);
        return response.data;
      }
      return null;
    } catch (error) {
      console.error('Failed to resolve versions:', error);
      return null;
    }
  }

  async loadAllModules(remoteName: string): Promise<Map<string, unknown> | null> {
    const manifest = this._remotes().find((r) => r.name === remoteName);
    if (!manifest) return null;

    const results = new Map<string, unknown>();
    for (const exposedKey of Object.keys(manifest.exposedModules)) {
      const module = await this.loadModule(remoteName, exposedKey);
      if (module) {
        results.set(exposedKey, module);
      }
    }
    return results;
  }

  private updateMountState(remoteName: string, update: Partial<RemoteMountState>): void {
    const current = this._mountStates().get(remoteName) ?? {
      name: remoteName,
      status: 'pending',
      exposedModules: [],
    };
    this._mountStates.update((map) => {
      const newMap = new Map(map);
      newMap.set(remoteName, { ...current, ...update });
      return newMap;
    });
  }

  getModule<T = unknown>(remoteName: string, exposedKey: string): T | undefined {
    return this._loadedModules().get(remoteName)?.get(exposedKey) as T | undefined;
  }

  isRemoteMounted(remoteName: string): boolean {
    return this._mountStates().get(remoteName)?.status === 'mounted';
  }

  isRemoteLoading(remoteName: string): boolean {
    const state = this._mountStates().get(remoteName);
    return state?.status === 'loading';
  }

  getRemoteError(remoteName: string): string | undefined {
    return this._mountStates().get(remoteName)?.error;
  }

  // Apply import map to document
  applyImportMap(): void {
    const importMap = this._importMap();
    if (!importMap) return;

    let script = document.querySelector('script[type="importmap"]') as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.type = 'importmap';
      document.head.appendChild(script);
    }
    script.textContent = JSON.stringify(importMap, null, 2);
  }
}
