/**
 * Native Federation v4 Orchestrator Contracts
 * Dynamic Import Maps, SRI validation, and reactive shell mounting
 */

export type RemoteEntryManifest = Readonly<{
  readonly name: string;
  readonly version: string;
  readonly entryModuleUrl: string;
  readonly integrityDigest: string;
  readonly sharedDependencies: Readonly<Record<string, SharedDependencyConfig>>;
  readonly exposedModules: Readonly<Record<string, string>>;
}>;

export type SharedDependencyConfig = Readonly<{
  readonly version: string;
  readonly singleton: boolean;
  readonly poolId?: string;
  readonly required?: boolean;
  readonly eager?: boolean;
}>;

export type ImportMapConfig = Readonly<{
  readonly imports: Readonly<Record<string, string>>;
  readonly integrity: Readonly<Record<string, string>>;
  readonly scopes?: Readonly<Record<string, Record<string, string>>>;
}>;

export type RemoteMountState = Readonly<{
  readonly name: string;
  readonly status: 'pending' | 'loading' | 'mounted' | 'error' | 'unmounted';
  readonly error?: string;
  readonly mountTime?: number;
  readonly exposedModules: readonly string[];
}>;

export interface FederationOrchestrator {
  registerRemote(manifest: RemoteEntryManifest): Promise<void>;
  unregisterRemote(remoteName: string): Promise<void>;
  resolveImportMap(): ImportMapConfig;
  loadExposedModule<TModule>(remoteName: string, exposedKey: string): Promise<TModule>;
  unmountRemote(remoteName: string): void;
  getRemoteManifest(remoteName: string): RemoteEntryManifest | undefined;
  listRemotes(): readonly string[];
  getMountState(remoteName: string): RemoteMountState | undefined;
  subscribeToMountState(remoteName: string, callback: (state: RemoteMountState) => void): () => void;
}

export type VersionResolutionResult = Readonly<{
  readonly resolved: Readonly<Record<string, { version: string; poolId?: string }>>;
  readonly conflicts: Readonly<Record<string, string[]>>;
}>;

export type DependencyPool = Readonly<{
  readonly poolId: string;
  readonly sharedDependencies: Readonly<Record<string, SharedDependencyConfig>>;
  readonly remotes: readonly string[];
}>;

export interface SRIValidator {
  validate(digest: string, content: string | ArrayBuffer): Promise<boolean>;
  computeDigest(content: string | ArrayBuffer, algorithm?: 'sha256' | 'sha384' | 'sha512'): Promise<string>;
}

export type FederationEvent =
  | { readonly type: 'remote:registered'; readonly remoteName: string }
  | { readonly type: 'remote:unregistered'; readonly remoteName: string }
  | { readonly type: 'remote:mounted'; readonly remoteName: string; readonly moduleKey: string }
  | { readonly type: 'remote:unmounted'; readonly remoteName: string }
  | { readonly type: 'remote:error'; readonly remoteName: string; readonly error: Error }
  | { readonly type: 'sri:validation:failed'; readonly remoteName: string; readonly url: string }
  | { readonly type: 'version:conflict'; readonly dependency: string; readonly versions: string[] };

export interface FederationEventBus {
  subscribe(callback: (event: FederationEvent) => void): () => void;
  publish(event: FederationEvent): void;
}
