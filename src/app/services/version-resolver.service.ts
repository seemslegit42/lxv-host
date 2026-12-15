/**
 * Version Resolver Service
 * Resolves semantic version conflicts across remotes for shared dependencies
 * Per Native Federation v4 Version Resolver specification
 */

import { Injectable } from '@angular/core';
import type {
  DependencyPool,
  RemoteEntryManifest,
  VersionResolutionResult,
} from '../../domain/federation/index.js';

@Injectable({ providedIn: 'root' })
export class VersionResolverService {

  /**
   * Resolve shared dependency versions across all registered remotes
   * Returns resolved versions and any conflicts detected
   */
  resolve(remotes: readonly RemoteEntryManifest[]): VersionResolutionResult {
    const depVersions = new Map<string, Map<string, Set<string>>>();

    // Collect all versions per dependency
    for (const manifest of remotes) {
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
        resolved[depName] = { version: sorted[0], poolId: 'conflict' };
      }
    }

    return { resolved, conflicts };
  }

  /**
   * Compare semantic versions (returns positive if a > b)
   */
  private compareSemver(a: string, b: string): number {
    const parse = (v: string) => v.split('.').map(Number);
    const [aMajor, aMinor, aPatch] = parse(a);
    const [bMajor, bMinor, bPatch] = parse(b);
    if (aMajor !== bMajor) return aMajor - bMajor;
    if (aMinor !== bMinor) return aMinor - bMinor;
    return aPatch - bPatch;
  }

  /**
   * Assign remotes to dependency pools based on version compatibility
   */
  createPools(remotes: readonly RemoteEntryManifest[]): DependencyPool[] {
    const pools = new Map<string, DependencyPool>();
    const resolution = this.resolve(remotes);

    for (const manifest of remotes) {
      const poolId = this.determinePoolId(manifest, resolution);
      
      if (!pools.has(poolId)) {
        pools.set(poolId, {
          poolId,
          sharedDependencies: {},
          remotes: [],
        });
      }
      
      const pool = pools.get(poolId)!;
      if (!pool.remotes.includes(manifest.name)) {
        pools.set(poolId, {
          ...pool,
          remotes: [...pool.remotes, manifest.name],
        });
      }
    }

    return Array.from(pools.values());
  }

  private determinePoolId(manifest: RemoteEntryManifest, resolution: VersionResolutionResult): string {
    // If this remote has no conflicts, use default pool
    const hasConflicts = Object.entries(manifest.sharedDependencies).some(
      ([depName, config]) => resolution.conflicts[depName]?.includes(config.version)
    );
    
    if (!hasConflicts) {
      return 'default';
    }

    // For conflicting deps, use conflict-specific pool
    const conflictDeps = Object.entries(manifest.sharedDependencies)
      .filter(([depName, config]) => resolution.conflicts[depName]?.includes(config.version))
      .map(([depName, config]) => `${depName}@${config.version}`)
      .sort()
      .join(',');

    return `conflict-${conflictDeps}`;
  }
}

/**
 * Dependency Pool Manager
 * Manages isolated pools for incompatible shared dependency versions
 */
export class DependencyPoolManager {
  private pools = new Map<string, DependencyPool>();

  createPool(poolId: string, remotes: readonly string[]): DependencyPool {
    const pool: DependencyPool = {
      poolId,
      sharedDependencies: {},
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
      this.pools.set(poolId, {
        ...pool,
        remotes: [...pool.remotes, remoteName],
      });
    }
  }

  getAllPools(): DependencyPool[] {
    return Array.from(this.pools.values());
  }

  clear(): void {
    this.pools.clear();
  }
}
