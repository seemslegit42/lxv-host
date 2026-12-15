/**
 * Native Federation Application DTOs
 * Data Transfer Objects for federation orchestration API
 */

import type {
  RemoteEntryManifest,
  SharedDependencyConfig,
  ImportMapConfig,
  RemoteMountState,
  VersionResolutionResult,
  DependencyPool,
  FederationEvent,
} from '../../../domain/federation/index.js';

export type RegisterRemoteRequest = Readonly<{
  readonly name: string;
  readonly version: string;
  readonly entryModuleUrl: string;
  readonly integrityDigest: string;
  readonly sharedDependencies: Readonly<Record<string, SharedDependencyConfig>>;
  readonly exposedModules: Readonly<Record<string, string>>;
}>;

export type FederationImportMapResponse = ImportMapConfig;

export type LoadModuleRequest = Readonly<{
  readonly remoteName: string;
  readonly exposedKey: string;
}>;

export type LoadModuleResponse<TModule = unknown> = Readonly<{
  readonly module: TModule;
  readonly remoteName: string;
  readonly exposedKey: string;
}>;

export type RemoteMountStateResponse = RemoteMountState;

export type VersionResolutionResponse = VersionResolutionResult;

export type DependencyPoolResponse = DependencyPool;

export type FederationEventSubscription = Readonly<{
  readonly eventTypes: readonly FederationEvent['type'][];
  readonly callbackUrl: string;
  readonly secret?: string;
}>;

export type FederationEventResponse = FederationEvent;

// DTO mappers
export function toRemoteEntryManifestDto(manifest: RemoteEntryManifest): RemoteEntryManifest {
  return manifest;
}

export function toImportMapConfigDto(config: ImportMapConfig): ImportMapConfig {
  return config;
}

export function toRemoteMountStateDto(state: RemoteMountState): RemoteMountState {
  return state;
}

export function toVersionResolutionResultDto(result: VersionResolutionResult): VersionResolutionResult {
  return result;
}

export function toDependencyPoolDto(pool: DependencyPool): DependencyPool {
  return pool;
}
