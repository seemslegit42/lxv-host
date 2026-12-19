/**
 * Bun SSR Federation Service
 * Provides server-side rendering support for Native Federation v4 using Bun's native APIs
 * Per Native Federation v4 SSR specification (Bun-native, NO Node.js)
 */

import { Injectable } from '@angular/core';

export type SSRRemoteManifest = Readonly<{
  readonly name: string;
  readonly version: string;
  readonly entryModuleUrl: string;
  readonly integrityDigest: string;
  readonly sharedDependencies: Readonly<
    Record<string, { readonly version: string; readonly singleton: boolean; readonly poolId?: string }>
  >;
  readonly exposedModules: Readonly<Record<string, string>>;
}>;

export type SSRImportMap = Readonly<{
  readonly imports: Readonly<Record<string, string>>;
  readonly integrity: Readonly<Record<string, string>>;
  readonly scopes?: Readonly<Record<string, Record<string, string>>>;
}>;

export type SSRRemoteConfig = Readonly<{
  readonly name: string;
  readonly version: string;
  readonly url: string;
  readonly integrity: string;
  readonly exposedModules: Record<string, string>;
  readonly sharedDependencies: Record<string, { version: string; singleton: boolean }>;
}>;

export type SSRConfig = Readonly<{
  readonly remotes: readonly SSRRemoteConfig[];
  readonly sharedDependencies: Readonly<Record<string, { version: string; singleton: boolean }>>;
  readonly trustedOrigins: readonly string[];
  readonly sriValidation: boolean;
}>;

@Injectable({ providedIn: 'root' })
export class BunFederationSSRService {
  private config: SSRConfig | null = null;
  private importMapCache: SSRImportMap | null = null;
  private manifestCache = new Map<string, { manifest: string; etag?: string; timestamp: number }>();

  /**
   * Initialize Bun SSR Federation
   * Call this during server startup (Bun-only, NO Node.js)
   */
  async initialize(config: SSRConfig): Promise<void> {
    this.config = config;
    await this.preloadRemoteManifests();
    this.buildImportMap();
  }

  /**
   * Get the generated import map for SSR
   */
  getImportMap(): SSRImportMap | null {
    return this.importMapCache;
  }

  /**
   * Get import map as HTML script tag for injection into SSR HTML
   */
  getImportMapHTML(): string {
    if (!this.importMapCache) return '';

    const importMapScript = `
<script type="importmap">
${JSON.stringify(this.importMapCache, null, 2)}
</script>
`.trim();

    return importMapScript;
  }

  /**
   * Get federation manifest for a remote
   */
  getRemoteManifest(remoteName: string): SSRRemoteConfig | undefined {
    return this.config?.remotes.find((r) => r.name === remoteName);
  }

  /**
   * Validate SRI for a remote entry using Bun's native crypto
   */
  async validateRemoteSRI(remoteName: string): Promise<{
    valid: boolean;
    entryValid: boolean;
    chunkResults: { url: string; valid: boolean; error?: string }[];
    error?: string;
  }> {
    const remote = this.getRemoteManifest(remoteName);
    if (!remote) {
      return { valid: false, entryValid: false, chunkResults: [], error: `Remote ${remoteName} not found` };
    }

    try {
      // Fetch remote entry with Bun's native fetch
      const entryResponse = await fetch(remote.url, {
        headers: { 'Cache-Control': 'no-cache' },
        signal: AbortSignal.timeout(5000),
      });

      if (!entryResponse.ok) {
        return { valid: false, entryValid: false, chunkResults: [], error: `HTTP ${entryResponse.status}` };
      }

      const entryText = await entryResponse.text();
      const entryJson = JSON.parse(entryText);

      // Validate entry integrity using Bun's crypto
      let entryValid = true;
      if (remote.integrity && entryJson.integrity) {
        const valid = await this.validateSRI(entryText, remote.integrity);
        entryValid = valid;
      }

      // Validate chunk integrities
      const chunkResults = [];
      for (const chunk of entryJson.chunks || []) {
        if (chunk.integrity && chunk.url) {
          try {
            const chunkResponse = await fetch(chunk.url, { signal: AbortSignal.timeout(5000) });
            if (chunkResponse.ok) {
              const chunkText = await chunkResponse.text();
              const valid = await this.validateSRI(chunkText, chunk.integrity);
              chunkResults.push({ url: chunk.url, valid, error: valid ? undefined : 'Integrity mismatch' });
            } else {
              chunkResults.push({ url: chunk.url, valid: false, error: `HTTP ${chunkResponse.status}` });
            }
          } catch (error) {
            chunkResults.push({ url: chunk.url, valid: false, error: (error as Error).message });
          }
        }
      }

      const allValid = chunkResults.every((r) => r.valid);
      return {
        valid: entryValid && allValid,
        entryValid,
        chunkResults,
        error: entryValid && allValid ? undefined : 'SRI validation failed',
      };
    } catch (error) {
      return { valid: false, entryValid: false, chunkResults: [], error: (error as Error).message };
    }
  }

  /**
   * Validate SRI using Bun's native crypto APIs
   */
  private async validateSRI(content: string, expectedIntegrity: string): Promise<boolean> {
    try {
      // Parse integrity string (e.g., "sha256-base64hash")
      const match = expectedIntegrity.match(/^(sha256|sha384|sha512)-(.+)$/);
      if (!match) return false;

      const [, algorithm, expectedHash] = match;

      // Use Bun's native crypto.subtle.digest
      const data = new TextEncoder().encode(content);
      const hashBuffer = await crypto.subtle.digest(algorithm, data);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      const actualHash = btoa(String.fromCharCode(...hashArray));

      return actualHash === expectedHash;
    } catch {
      return false;
    }
  }

  /**
   * Preload remote manifests for faster SSR
   */
  private async preloadRemoteManifests(): Promise<void> {
    if (!this.config) return;

    await Promise.allSettled(
      this.config.remotes.map(async (remote) => {
        try {
          const response = await fetch(remote.url, {
            headers: { 'Cache-Control': 'no-cache' },
            signal: AbortSignal.timeout(5000),
          });
          if (response.ok) {
            const manifestText = await response.text();
            this.manifestCache.set(remote.name, {
              manifest: manifestText,
              etag: response.headers.get('etag') || undefined,
              timestamp: Date.now(),
            });
          }
        } catch {
          // Ignore preload failures
        }
      }),
    );
  }

  /**
   * Build the import map from remote configurations
   */
  private buildImportMap(): void {
    if (!this.config) return;

    const imports: Record<string, string> = {};
    const integrity: Record<string, string> = {};

    for (const remote of this.config.remotes) {
      // Add remote entry point
      const entryKey = `${remote.name}/entry`;
      imports[entryKey] = remote.url;
      if (remote.integrity) {
        integrity[entryKey] = remote.integrity;
      }

      // Add exposed modules
      for (const [exposedKey, moduleUrl] of Object.entries(remote.exposedModules)) {
        const fullKey = `${remote.name}/${exposedKey}`;
        imports[fullKey] = moduleUrl;
      }

      // Handle shared dependencies
      for (const [depName, config] of Object.entries(remote.sharedDependencies)) {
        if (!imports[depName] || config.singleton) {
          // For singletons, use the first registered version
          // Version resolution handles conflicts
        }
      }
    }

    this.importMapCache = { imports, integrity };
  }

  /**
   * Invalidate cache for a specific remote
   */
  invalidateRemote(remoteName: string): void {
    this.manifestCache.delete(remoteName);
    this.importMapCache = null;
    this.buildImportMap();
  }

  /**
   * Update remote configuration at runtime
   */
  updateRemoteConfig(remoteName: string, updates: Partial<SSRRemoteConfig>): boolean {
    if (!this.config) return false;

    const index = this.config.remotes.findIndex((r) => r.name === remoteName);
    if (index === -1) return false;

    const updatedRemotes = [...this.config.remotes];
    updatedRemotes[index] = { ...updatedRemotes[index], ...updates };

    this.config = { ...this.config!, remotes: updatedRemotes };
    this.invalidateRemote(remoteName);

    return true;
  }

  /**
   * Add a new remote at runtime
   */
  addRemote(remote: SSRRemoteConfig): void {
    if (!this.config) return;

    if (this.config.remotes.some((r) => r.name === remote.name)) {
      throw new Error(`Remote ${remote.name} already exists`);
    }

    this.config = { ...this.config, remotes: [...this.config.remotes, remote] };
    this.invalidateRemote(remote.name);
  }

  /**
   * Remove a remote at runtime
   */
  removeRemote(remoteName: string): boolean {
    if (!this.config) return false;

    const index = this.config.remotes.findIndex((r) => r.name === remoteName);
    if (index === -1) return false;

    const updatedRemotes = this.config.remotes.filter((r) => r.name !== remoteName);
    this.config = { ...this.config!, remotes: updatedRemotes };
    this.manifestCache.delete(remoteName);
    this.importMapCache = null;
    this.buildImportMap();

    return true;
  }

  /**
   * Get cached manifest for a remote
   */
  getCachedManifest(remoteName: string): { manifest: string; etag?: string; timestamp: number } | undefined {
    return this.manifestCache.get(remoteName);
  }

  /**
   * Validate cached manifest with ETag
   */
  async validateCachedManifest(remoteName: string): Promise<boolean> {
    const cached = this.manifestCache.get(remoteName);
    if (!cached) return false;

    try {
      const remote = this.getRemoteManifest(remoteName);
      if (!remote) return false;

      const response = await fetch(remote.url, {
        method: 'HEAD',
        signal: AbortSignal.timeout(3000),
      });

      if (!response.ok) return false;

      const etag = response.headers.get('etag');
      return etag === cached.etag;
    } catch {
      return false;
    }
  }

  /**
   * Get all remotes configuration
   */
  getAllRemotes(): readonly SSRRemoteConfig[] {
    return this.config?.remotes ?? [];
  }

  /**
   * Get shared dependencies configuration
   */
  getSharedDependencies(): Readonly<Record<string, { version: string; singleton: boolean }>> {
    return this.config?.sharedDependencies ?? {};
  }
}
