/**
 * Native Federation Service
 * Main entry point for Native Federation v4 integration
 * Integrates SRI validation, version resolution, dependency pooling, event registry, and Bun SSR
 */

import { Injectable, inject, signal } from '@angular/core';
import { loadRemoteModule } from '@angular-architects/native-federation';
import { RemoteDefinition } from '../models/host.models';
import { BunFederationSSRService, type SSRRemoteConfig } from './bun-federation-ssr.service';
import { DependencyPoolManager } from './dependency-pool-manager.service';
import { NFEventRegistryService } from './nf-event-registry.service';
import { SRIValidatorService } from './sri-validator.service';
import { VersionResolverService } from './version-resolver.service';

export type { RemoteDefinition } from '../models/host.models';

const STORAGE_KEY_MANIFEST = 'host_federation_manifest_cache';
const STORAGE_KEY_REMOTE_CONFIGS = 'host_federation_remote_configs';

@Injectable({
  providedIn: 'root',
})
export class NativeFederationService {
  // Core services (injected)
  private readonly sriValidator = inject(SRIValidatorService);
  private readonly versionResolver = inject(VersionResolverService);
  private readonly poolManager = inject(DependencyPoolManager);
  private readonly eventRegistry = inject(NFEventRegistryService);
  private readonly bunSSR = inject(BunFederationSSRService);

  // Signals
  public readonly manifestUrl = signal<string>('/federation.manifest.json');
  public readonly manifest = signal<Record<string, string>>({});
  public readonly remotes = signal<RemoteDefinition[]>([
    {
      name: 'remote-analytics',
      url: 'http://localhost:3001/remoteEntry.json',
      status: 'STANDBY',
      description: 'System telemetry and analytics micro-frontend',
      version: 'v1.2.0',
      exposedModule: './Component',
    },
    {
      name: 'remote-copilot',
      url: 'http://localhost:3002/remoteEntry.json',
      status: 'STANDBY',
      description: 'Autonomous copilot and task processing module',
      version: 'v2.0.0',
      exposedModule: './Component',
    },
    {
      name: 'remote-wopi-editor',
      url: 'http://localhost:3003/remoteEntry.json',
      status: 'STANDBY',
      description: 'WOPI document and spreadsheet editor module',
      version: 'v2026.1',
      exposedModule: './Component',
    },
    {
      name: 'remote-genoffice-shell',
      url: '/api/genoffice/remoteEntry.json',
      status: 'STANDBY',
      description: 'GenOffice remote office suite (docs, sheets, slides, pdf, markdown, html, whiteboard)',
      version: '0.1.0',
      exposedModule: './Shell',
    },
  ]);

  public readonly isInitialized = signal<boolean>(true);
  public readonly isOffline = signal<boolean>(typeof navigator !== 'undefined' ? !navigator.onLine : false);
  public readonly loadLog = signal<string[]>([
    '[Native Federation] Host adapter initialized for Angular ApplicationBuilder',
  ]);

  // Cache for ETag-based remote entry caching
  private etagCache = new Map<string, { etag: string; timestamp: number }>();

  constructor() {
    this.hydrateFromStorage();
    this.refreshManifest();
    this.initializeEventRegistry();

    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        this.isOffline.set(false);
        this.addLog('[Network] Connection restored. Refreshing federation manifest...');
        this.refreshManifest();
      });
      window.addEventListener('offline', () => {
        this.isOffline.set(true);
        this.addLog('[Network] Switched to offline mode. Using cached federation manifest.');
      });
    }
  }

  /**
   * Initialize the event registry with registered remotes
   */
  private async initializeEventRegistry(): Promise<void> {
    // Register existing remotes with event registry
    for (const remote of this.remotes()) {
      await this.registerRemoteWithEventRegistry(remote);
    }

    // Listen for remote registration/unregistration events
    this.eventRegistry.onEvent((event) => {
      if (event.type === 'remote:registered') {
        this.addLog(`[Event Registry] Remote registered: ${event.remote.name}`);
      } else if (event.type === 'remote:unregistered') {
        this.addLog(`[Event Registry] Remote unregistered: ${event.remoteName}`);
      }
    });
  }

  /**
   * Register a remote with the event registry
   */
  private async registerRemoteWithEventRegistry(remote: RemoteDefinition): Promise<void> {
    const registration = {
      name: remote.name,
      eventChannels: ['remote:status', 'remote:update', 'remote:error', 'data:updated'] as const,
      exposedModules: [remote.exposedModule],
    };

    try {
      await this.eventRegistry.registerRemote(registration);
      this.eventRegistry.resolveInitialization(remote.name);
    } catch (error) {
      this.addLog(`[Event Registry] Failed to register ${remote.name}: ${(error as Error).message}`);
    }
  }

  private hydrateFromStorage(): void {
    if (typeof window === 'undefined') return;
    try {
      const cached = localStorage.getItem(STORAGE_KEY_MANIFEST);
      if (cached) {
        const parsed = JSON.parse(cached) as Record<string, string>;
        this.manifest.set(parsed);
        this.addLog(
          `[Offline Cache] Hydrated ${Object.keys(parsed).length} remote route(s) from local cache`,
        );
      }

      // Hydrate remote configs
      const remoteConfigs = localStorage.getItem(STORAGE_KEY_REMOTE_CONFIGS);
      if (remoteConfigs) {
        const parsed = JSON.parse(remoteConfigs) as Record<
          string,
          Partial<RemoteDefinition> & { remoteEntry?: string }
        >;
        for (const [name, config] of Object.entries(parsed)) {
          this.registerRemote({
            remoteName: name,
            remoteEntry: config.url || config.remoteEntry,
            remoteEntryUrl: config.remoteEntryUrl,
            ...config,
          });
        }
      }
    } catch {
      // Storage hydration failed silently
    }
  }

  public async refreshManifest(): Promise<Record<string, string>> {
    if (typeof window === 'undefined') return {};

    // Use ETag-based caching for manifest
    try {
      const cached = this.etagCache.get('/federation.manifest.json');
      const headers: Record<string, string> = { 'Cache-Control': 'no-cache' };

      if (cached && Date.now() - cached.timestamp < 60000) {
        // 1 minute cache
        headers['If-None-Match'] = cached.etag;
      }

      const response = await fetch('/federation.manifest.json', {
        headers,
        signal: AbortSignal.timeout(5000),
      });

      if (response.status === 304) {
        this.addLog('[Manifest] Not modified (304), using cached version');
        return this.manifest();
      }

      if (response.ok) {
        const data = (await response.json()) as Record<string, string>;
        const etag = response.headers.get('etag');

        if (etag) {
          this.etagCache.set('/federation.manifest.json', { etag, timestamp: Date.now() });
        }

        this.manifest.set(data);
        localStorage.setItem(STORAGE_KEY_MANIFEST, JSON.stringify(data));
        this.addLog(`[Manifest] Loaded federation.manifest.json with ${Object.keys(data).length} remote(s)`);

        // Update statuses
        this.remotes.update((items) => {
          return items.map((item) => ({
            ...item,
            url: data[item.name] || item.url,
          }));
        });

        // Update remote configs in localStorage
        this.persistRemoteConfigs();

        return data;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.addLog(`[Manifest Warning] Could not fetch remote manifest: ${msg}. Retaining local cache.`);
    }
    return this.manifest();
  }

  /**
   * Persist remote configurations to localStorage
   */
  private persistRemoteConfigs(): void {
    if (typeof window === 'undefined') return;

    const configs: Record<string, Partial<RemoteDefinition>> = {};
    for (const remote of this.remotes()) {
      configs[remote.name] = {
        name: remote.name,
        url: remote.url,
        exposedModule: remote.exposedModule,
        description: remote.description,
        version: remote.version,
        integrityDigest: remote.integrityDigest,
        sharedDependencies: remote.sharedDependencies,
      };
    }

    localStorage.setItem(STORAGE_KEY_REMOTE_CONFIGS, JSON.stringify(configs));
  }

  public addLog(entry: string): void {
    const timestamp = new Date().toLocaleTimeString();
    this.loadLog.update((prev) => [`[${timestamp}] ${entry}`, ...prev.slice(0, 49)]);
  }

  public async probeRemote(
    remote: RemoteDefinition,
  ): Promise<{ success: boolean; latencyMs: number; error?: string }> {
    const startTime = performance.now();
    try {
      this.updateRemoteStatus(remote.name, 'CONNECTING');
      this.addLog(`[Probe] Testing remote entrypoint at ${remote.url}...`);

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const res = await fetch(remote.url, {
        method: 'HEAD',
        mode: 'no-cors',
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      const latencyMs = Math.round(performance.now() - startTime);
      const probeDetails = res.type ? ` (${res.type})` : '';

      this.updateRemoteStatus(remote.name, 'ONLINE', latencyMs);
      this.addLog(`[Probe Success] Remote '${remote.name}' is reachable (${latencyMs}ms)${probeDetails}`);
      return { success: true, latencyMs };
    } catch (err: unknown) {
      const latencyMs = Math.round(performance.now() - startTime);
      const msg = err instanceof Error ? err.message : 'Connection timed out';
      this.updateRemoteStatus(remote.name, 'ERROR', latencyMs);
      this.addLog(`[Probe Error] Remote '${remote.name}' failed: ${msg}. Encapsulated fallback enabled.`);
      return { success: false, latencyMs, error: msg };
    }
  }

  /**
   * Load a remote component with SRI validation
   */
  public async loadRemoteComponent<T = unknown>(options: {
    remoteName: string;
    exposedModule: string;
    remoteEntry?: string;
  }): Promise<{ component?: T; error?: string }> {
    this.addLog(
      `[Dynamic Loading] Requesting '${options.exposedModule}' from remote '${options.remoteName}'...`,
    );

    // Get remote config for SRI validation
    const remoteConfig = this.getRemoteConfig(options.remoteName);

    try {
      // Validate SRI before loading if integrity provided
      if (remoteConfig?.integrityDigest && remoteConfig.remoteEntry) {
        const sriResult = await this.sriValidator.validateRemoteEntry(remoteConfig.remoteEntry);
        if (!sriResult.valid) {
          const error = `SRI validation failed for ${options.remoteName}: ${sriResult.error}`;
          this.addLog(`[SRI Validation Failed] ${error}`);
          return { error };
        }
      }

      const mod = await loadRemoteModule<T>({
        remoteName: options.remoteName,
        exposedModule: options.exposedModule,
        remoteEntry: options.remoteEntry,
      });

      this.addLog(`[Dynamic Load Success] Remote module '${options.remoteName}' loaded cleanly`);
      return { component: mod };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown load exception';
      this.addLog(
        `[Dynamic Load Notice] Remote '${options.remoteName}' offline (${msg}). Activating sandbox container.`,
      );
      return { error: msg };
    }
  }

  /**
   * Get remote configuration by name
   */
  private getRemoteConfig(name: string): RemoteDefinition | undefined {
    return this.remotes().find((r) => r.name === name);
  }

  private updateRemoteStatus(name: string, status: RemoteDefinition['status'], latencyMs?: number): void {
    this.remotes.update((list) =>
      list.map((r) => {
        if (r.name === name) {
          return {
            ...r,
            status,
            latencyMs: latencyMs ?? r.latencyMs,
            lastChecked: Date.now(),
          };
        }
        return r;
      }),
    );
  }

  /**
   * Register a dynamic remote with full config
   */
  public registerDynamicRemote(
    name: string,
    url: string,
    exposedModule = './Component',
    description = 'Dynamic Runtime Micro-Frontend',
    options: {
      version?: string;
      integrityDigest?: string;
      sharedDependencies?: Record<string, { version: string; singleton: boolean; poolId?: string }>;
      exposedModules?: Record<string, string>;
    } = {},
  ): void {
    this.remotes.update((list) => [
      ...list.filter((r) => r.name !== name),
      {
        name,
        url,
        status: 'STANDBY',
        description,
        version: options.version ?? 'dynamic',
        exposedModule,
        ...options,
      },
    ]);

    this.manifest.update((m) => {
      const updated = { ...m, [name]: url };
      if (typeof window !== 'undefined') {
        localStorage.setItem(STORAGE_KEY_MANIFEST, JSON.stringify(updated));
      }
      return updated;
    });

    // Register with Bun SSR service
    this.registerWithBunSSR(name, url, exposedModule, options);

    // Register with event registry
    this.registerWithEventRegistry(
      name,
      options.exposedModules ? Object.values(options.exposedModules)[0] : './Component',
    );

    this.addLog(`[Registry] Registered dynamic remote '${name}' -> ${url}`);
    this.persistRemoteConfigs();
  }

  /**
   * Register remote with Bun SSR service
   */
  private registerWithBunSSR(
    name: string,
    url: string,
    exposedModule: string,
    options: {
      version?: string;
      integrityDigest?: string;
      sharedDependencies?: Record<string, { version: string; singleton: boolean; poolId?: string }>;
      exposedModules?: Record<string, string>;
    } = {},
  ): void {
    const remoteConfig: SSRRemoteConfig = {
      name,
      version: options.version ?? '1.0.0',
      url,
      integrity: options.integrityDigest ?? '',
      exposedModules: options.exposedModules ?? { './Component': exposedModule },
      sharedDependencies: options.sharedDependencies ?? {},
    };

    this.bunSSR.addRemote(remoteConfig);

    // Register with event registry
    this.registerWithEventRegistry(name, exposedModule);
  }

  /**
   * Register remote with event registry
   */
  private async registerWithEventRegistry(name: string, exposedModule: string): Promise<void> {
    const registration = {
      name,
      eventChannels: ['remote:status', 'remote:update', 'remote:error', 'data:updated'] as const,
      exposedModules: [exposedModule],
    };

    try {
      await this.eventRegistry.registerRemote(registration);
      this.eventRegistry.resolveInitialization(name);
    } catch (error) {
      this.addLog(`[Event Registry] Failed to register ${name}: ${(error as Error).message}`);
    }
  }

  public async testRemoteHealth(url: string): Promise<{
    success: boolean;
    latencyMs: number;
    status: 'ONLINE' | 'STANDBY' | 'CONNECTING' | 'ERROR';
    error?: string;
  }> {
    const res = await this.probeRemote({
      name: 'dynamic',
      url,
      status: 'CONNECTING',
      description: '',
      version: '',
      exposedModule: '',
    });
    return {
      success: res.success,
      latencyMs: res.latencyMs,
      status: res.success ? 'ONLINE' : 'ERROR',
      error: res.error,
    };
  }

  public registerRemote(
    remote: Partial<RemoteDefinition> & {
      remoteName?: string;
      remoteEntry?: string;
      remoteEntryUrl?: string;
    },
  ): void {
    const name = remote.remoteName || remote.name || 'dynamic-remote';
    const url = remote.remoteEntry || remote.remoteEntryUrl || remote.url || '';
    this.registerDynamicRemote(
      name,
      url,
      remote.exposedModule || './Component',
      remote.description || 'Dynamic Remote Micro-Frontend',
      {
        version: remote.version,
        integrityDigest: remote.integrityDigest,
        sharedDependencies: remote.sharedDependencies,
        exposedModules: remote.exposedModules,
      },
    );
  }

  public knownRemotes(): RemoteDefinition[] {
    return this.remotes().map((r) => ({
      ...r,
      remoteName: r.remoteName || r.name,
      remoteEntry: r.remoteEntry || r.url,
      remoteEntryUrl: r.remoteEntryUrl || r.url,
    }));
  }

  /**
   * Get the Bun SSR service for server-side rendering
   */
  getBunSSRService() {
    return this.bunSSR;
  }

  /**
   * Get the event registry for cross-MFE communication
   */
  getEventRegistry() {
    return this.eventRegistry;
  }

  /**
   * Get the version resolver
   */
  getVersionResolver() {
    return this.versionResolver;
  }

  /**
   * Get the dependency pool manager
   */
  getPoolManager() {
    return this.poolManager;
  }

  /**
   * Get the SRI validator
   */
  getSRIValidator() {
    return this.sriValidator;
  }

  /**
   * Get all registered remotes for Bun SSR
   */
  getBunSSRRemotes(): SSRRemoteConfig[] {
    return this.remotes().map((r) => {
      return {
        name: r.name,
        version: r.version ?? '1.0.0',
        url: r.url,
        integrity: r.integrityDigest ?? '',
        exposedModules: { './Component': r.exposedModule },
        sharedDependencies: r.sharedDependencies ?? {},
      };
    });
  }

  /**
   * Initialize Bun SSR service (call during server startup)
   */
  async initializeBunSSR(): Promise<void> {
    const sharedDeps: Record<string, { version: string; singleton: boolean }> = {};

    // Collect all shared dependencies
    for (const remote of this.remotes()) {
      const deps = remote.sharedDependencies;
      if (deps) {
        for (const [name, config] of Object.entries(deps)) {
          if (!sharedDeps[name]) {
            sharedDeps[name] = { version: config.version, singleton: config.singleton };
          }
        }
      }

      await this.bunSSR.initialize({
        remotes: this.getBunSSRRemotes(),
        sharedDependencies: sharedDeps,
        trustedOrigins: [
          'http://localhost:3000',
          'http://localhost:3001',
          'http://localhost:3002',
          'http://localhost:3003',
        ],
        sriValidation: true,
      });
    }

    // Initialize event registry
    await this.initializeEventRegistry();
  }

  /**
   * Subscribe to events from a remote
   */
  async subscribeToRemoteEvents(
    remoteName: string,
    eventType: string,
    callback: (payload: unknown) => void | Promise<void>,
  ): Promise<() => void> {
    return this.eventRegistry.subscribe(remoteName, eventType, callback);
  }

  /**
   * Publish event to a remote
   */
  async publishToRemote(remoteName: string, eventType: string, payload: unknown): Promise<void> {
    await this.eventRegistry.publish(remoteName, eventType, payload);
  }

  /**
   * Get event registry for direct access
   */
  getEventRegistryInstance() {
    return this.eventRegistry;
  }

  /**
   * Get import map for SSR
   */
  async getSSRImportMap(): Promise<string> {
    return this.bunSSR.getImportMapHTML();
  }

  /**
   * Validate SRI for a remote
   */
  async validateRemoteSRI(remoteName: string) {
    const remoteConfig = this.getRemoteConfig(remoteName);
    if (!remoteConfig?.integrityDigest) {
      return { valid: true, entryValid: true, chunkResults: [] };
    }

    return this.sriValidator.validateRemoteEntry(remoteConfig.remoteEntry || remoteConfig.url);
  }
}
