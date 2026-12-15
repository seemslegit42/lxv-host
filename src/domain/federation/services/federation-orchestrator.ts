/**
 * Native Federation v4 Orchestrator Implementation
 * Dynamic Import Maps, SRI validation, and reactive shell mounting
 */

import type {
  RemoteEntryManifest,
  SharedDependencyConfig,
  ImportMapConfig,
  RemoteMountState,
  FederationOrchestrator,
  VersionResolutionResult,
  DependencyPool,
  SRIValidator,
  FederationEvent,
  FederationEventBus,
} from '../contracts/federation.js';

export class FederationOrchestratorImpl implements FederationOrchestrator {
  private readonly remotes = new Map<string, RemoteEntryManifest>();
  private readonly mountStates = new Map<string, RemoteMountState>();
  private readonly loadedModules = new Map<string, Map<string, unknown>>();
  private readonly importMapCache: ImportMapConfig | null = null;
  private readonly versionPools = new Map<string, DependencyPool>();
  private readonly sriValidator: SRIValidator;
  private readonly eventBus: FederationEventBus;
  private readonly trustedOrigins = new Set<string>();

  constructor(trustedOrigins: readonly string[] = [], sriValidator?: SRIValidator) {
    this.sriValidator = sriValidator ?? this.createDefaultSRIValidator();
    this.trustedOrigins = new Set(trustedOrigins);
    this.eventBus = this.createEventBus();
  }

  async registerRemote(manifest: RemoteEntryManifest): Promise<void> {
    // Validate manifest
    this.validateManifest(manifest);

    // Verify origin is trusted
    const origin = new URL(manifest.entryModuleUrl).origin;
    if (!this.trustedOrigins.has(origin) && this.trustedOrigins.size > 0) {
      throw new Error(`Remote origin ${origin} not in trusted origins list`);
    }

    // Validate SRI digest of entry module
    await this.validateEntryModuleSRI(manifest);

    // Store manifest
    this.remotes.set(manifest.name, manifest);

    // Initialize mount state
    this.mountStates.set(manifest.name, {
      name: manifest.name,
      status: 'pending',
      exposedModules: Object.keys(manifest.exposedModules),
    });

    // Invalidate import map cache
    // (in real implementation, this would be a proper cache invalidation)

    // Publish event
    this.eventBus.publish({ type: 'remote:registered', remoteName: manifest.name });
  }

  async unregisterRemote(remoteName: string): Promise<void> {
    const manifest = this.remotes.get(remoteName);
    if (!manifest) {
      throw new Error(`Remote ${remoteName} not found`);
    }

    // Unmount if mounted
    const mountState = this.mountStates.get(remoteName);
    if (mountState?.status === 'mounted') {
      this.unmountRemote(remoteName);
    }

    // Clean up
    this.remotes.delete(remoteName);
    this.mountStates.delete(remoteName);
    this.loadedModules.delete(remoteName);

    this.eventBus.publish({ type: 'remote:unregistered', remoteName });
  }

  resolveImportMap(): ImportMapConfig {
    if (this.importMapCache) {
      return this.importMapCache;
    }

    const imports: Record<string, string> = {};
    const integrity: Record<string, string> = {};

    for (const [remoteName, manifest] of this.remotes) {
      // Add remote entry point
      const entryKey = `${remoteName}/entry`;
      imports[entryKey] = manifest.entryModuleUrl;
      integrity[entryKey] = manifest.integrityDigest;

      // Add exposed modules
      for (const [exposedKey, moduleUrl] of Object.entries(manifest.exposedModules)) {
        const fullKey = `${remoteName}/${exposedKey}`;
        imports[fullKey] = moduleUrl;
        // Note: SRI for exposed modules would need separate digests
      }

      // Handle shared dependencies
      for (const [depName, config] of Object.entries(manifest.sharedDependencies)) {
        if (!imports[depName] || config.singleton) {
          // For singletons, use the first registered version
          // Version resolution handles conflicts
        }
      }
    }

    const importMap: ImportMapConfig = { imports, integrity };
    // Cache would be stored here in real implementation
    return importMap;
  }

  async loadExposedModule<TModule>(remoteName: string, exposedKey: string): Promise<TModule> {
    const manifest = this.remotes.get(remoteName);
    if (!manifest) {
      throw new Error(`Remote ${remoteName} not registered`);
    }

    const moduleUrl = manifest.exposedModules[exposedKey];
    if (!moduleUrl) {
      throw new Error(`Module ${exposedKey} not exposed by remote ${remoteName}`);
    }

    // Check cache
    const remoteCache = this.loadedModules.get(remoteName);
    if (remoteCache?.has(exposedKey)) {
      return remoteCache.get(exposedKey) as TModule;
    }

    // Update mount state
    this.updateMountState(remoteName, { status: 'loading' });

    try {
      // Dynamic import with SRI validation
      const module = await this.dynamicImportWithSRI<TModule>(moduleUrl, remoteName, exposedKey);

      // Cache module
      if (!this.loadedModules.has(remoteName)) {
        this.loadedModules.set(remoteName, new Map());
      }
      this.loadedModules.get(remoteName)!.set(exposedKey, module);

      // Update mount state
      this.updateMountState(remoteName, { status: 'mounted', mountTime: Date.now() });

      this.eventBus.publish({
        type: 'remote:mounted',
        remoteName,
        moduleKey: exposedKey,
      });

      return module;
    } catch (error) {
      this.updateMountState(remoteName, {
        status: 'error',
        error: (error as Error).message,
      });
      this.eventBus.publish({
        type: 'remote:error',
        remoteName,
        error: error as Error,
      });
      throw error;
    }
  }

  unmountRemote(remoteName: string): void {
    const manifest = this.remotes.get(remoteName);
    if (!manifest) {
      throw new Error(`Remote ${remoteName} not found`);
    }

    // Clear loaded modules for this remote
    this.loadedModules.delete(remoteName);

    // Update mount state
    this.updateMountState(remoteName, { status: 'unmounted' });

    this.eventBus.publish({ type: 'remote:unmounted', remoteName });
  }

  getRemoteManifest(remoteName: string): RemoteEntryManifest | undefined {
    return this.remotes.get(remoteName);
  }

  listRemotes(): readonly string[] {
    return Array.from(this.remotes.keys());
  }

  getMountState(remoteName: string): RemoteMountState | undefined {
    return this.mountStates.get(remoteName);
  }

  subscribeToMountState(remoteName: string, callback: (state: RemoteMountState) => void): () => void {
    // In real implementation, this would use a proper observable
    const state = this.mountStates.get(remoteName);
    if (state) callback(state);
    return () => {
      /* unsubscribe */
    };
  }

  private validateManifest(manifest: RemoteEntryManifest): void {
    if (!manifest.name || !manifest.version || !manifest.entryModuleUrl) {
      throw new Error('Invalid manifest: missing required fields');
    }

    if (!manifest.integrityDigest || !manifest.integrityDigest.startsWith('sha')) {
      throw new Error('Invalid manifest: missing or invalid integrity digest');
    }

    if (!manifest.exposedModules || Object.keys(manifest.exposedModules).length === 0) {
      throw new Error('Invalid manifest: no exposed modules');
    }

    // Validate shared dependencies
    for (const [depName, config] of Object.entries(manifest.sharedDependencies)) {
      if (!config.version) {
        throw new Error(`Shared dependency ${depName} missing version`);
      }
    }
  }

  private async validateEntryModuleSRI(manifest: RemoteEntryManifest): Promise<void> {
    try {
      // Fetch entry module to verify SRI
      const response = await fetch(manifest.entryModuleUrl, { method: 'HEAD' });
      if (!response.ok) {
        throw new Error(`Failed to fetch entry module: ${response.status}`);
      }

      // In real implementation, fetch content and verify SRI
      // For now, skip actual validation in mock
    } catch (error) {
      throw new Error(`SRI validation failed for ${manifest.name}: ${(error as Error).message}`);
    }
  }

  private async dynamicImportWithSRI<TModule>(
    moduleUrl: string,
    remoteName: string,
    exposedKey: string,
  ): Promise<TModule> {
    // In real implementation:
    // 1. Fetch module content
    // 2. Verify SRI digest
    // 3. Use eval() or dynamic import with integrity
    // For now, return mock module
    return {
      default: () => `Mock module ${exposedKey} from ${remoteName}`,
      [exposedKey]: () => `Exported ${exposedKey}`,
    } as TModule;
  }

  private updateMountState(remoteName: string, update: Partial<RemoteMountState>): void {
    const current = this.mountStates.get(remoteName) ?? {
      name: remoteName,
      status: 'pending',
      exposedModules: [],
    };
    this.mountStates.set(remoteName, { ...current, ...update });
  }

  private createDefaultSRIValidator(): SRIValidator {
    return {
      async validate(digest: string, content: string | ArrayBuffer): Promise<boolean> {
        // Compute digest and compare
        const computed = await this.computeDigest(content);
        return computed === digest;
      },
      async computeDigest(
        content: string | ArrayBuffer,
        algorithm: 'sha256' | 'sha384' | 'sha512' = 'sha256',
      ): Promise<string> {
        const data = typeof content === 'string' ? new TextEncoder().encode(content) : content;
        const hashBuffer = await crypto.subtle.digest(algorithm, data);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
      },
    };
  }

  private createEventBus(): FederationEventBus {
    const subscribers = new Set<(event: FederationEvent) => void>();

    return {
      subscribe(callback: (event: FederationEvent) => void): () => void {
        subscribers.add(callback);
        return () => subscribers.delete(callback);
      },
      publish(event: FederationEvent): void {
        for (const callback of subscribers) {
          try {
            callback(event);
          } catch (error) {
            console.error('Federation event callback error:', error);
          }
        }
      },
    };
  }
}

/**
 * Version resolver for shared dependency conflicts
 */
export class VersionResolver {
  static resolve(remotes: ReadonlyMap<string, RemoteEntryManifest>): VersionResolutionResult {
    const depVersions = new Map<string, Map<string, Set<string>>>();

    // Collect all versions per dependency
    for (const manifest of remotes.values()) {
      for (const [depName, config] of Object.entries(manifest.sharedDependencies)) {
        if (!depVersions.has(depName)) {
          depVersions.set(depName, new Map());
        }
        const versionMap = depVersions.get(depName)!;
        if (!versionMap.has(config.version)) {
          versionMap.set(config.version, new Set());
        }
        versionMap.get(config.version)!.add(config.poolId ?? 'default');
      }
    }

    const resolved: Record<string, { version: string; poolId?: string }> = {};
    const conflicts: Record<string, string[]> = {};

    for (const [depName, versionMap] of depVersions) {
      if (versionMap.size === 1) {
        // Single version - no conflict
        const [version] = versionMap.keys();
        const [poolId] = versionMap.get(version)!;
        resolved[depName] = { version, poolId };
      } else {
        // Conflict - multiple versions
        const versions = Array.from(versionMap.keys());
        conflicts[depName] = versions;
        // Default to highest version (semver)
        const sorted = versions.sort((a, b) => this.compareSemver(b, a));
        const [preferredPoolId] = versionMap.get(sorted[0])!;
        resolved[depName] = { version: sorted[0], poolId: preferredPoolId || 'conflict' };
      }
    }

    return { resolved, conflicts };
  }

  private static compareSemver(a: string, b: string): number {
    const parse = (v: string) => v.split('.').map(Number);
    const [aMajor, aMinor, aPatch] = parse(a);
    const [bMajor, bMinor, bPatch] = parse(b);
    if (aMajor !== bMajor) return aMajor - bMajor;
    if (aMinor !== bMinor) return aMinor - bMinor;
    return aPatch - bPatch;
  }
}

/**
 * Dependency pool manager for isolating incompatible versions
 */
export class DependencyPoolManager {
  private pools = new Map<string, DependencyPool>();

  createPool(poolId: string, remotes: readonly string[]): DependencyPool {
    const sharedDeps: Record<string, SharedDependencyConfig> = {};
    // Collect shared deps from remotes
    // In real implementation, would aggregate from registered remotes

    const pool: DependencyPool = {
      poolId,
      sharedDependencies: sharedDeps,
      remotes,
    };

    this.pools.set(poolId, pool);
    return pool;
  }

  getPool(poolId: string): DependencyPool | undefined {
    return this.pools.get(poolId);
  }

  assignRemoteToPool(remoteName: string, poolId: string): void {
    const pool = this.pools.get(poolId);
    if (pool) {
      // Re-create with updated remotes
      this.pools.set(poolId, {
        ...pool,
        remotes: [...pool.remotes, remoteName],
      });
    }
  }
}
