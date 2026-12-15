/**
 * Federation Application Service
 * Orchestrates federation orchestration use cases, bridging domain and infrastructure
 */

import type {
  FederationOrchestrator,
  RemoteEntryManifest,
} from '../../../domain/federation/index.js';
import type {
  RegisterRemoteRequest,
  FederationImportMapResponse,
  LoadModuleRequest,
  LoadModuleResponse,
  RemoteMountStateResponse,
  VersionResolutionResponse,
  DependencyPoolResponse,
  FederationEventSubscription,
} from '../dtos/federation.dtos.js';
import type { Result, ApplicationError } from '../../common/dtos/base.js';
import { SRIValidatorService } from '../../../app/services/sri-validator.service.js';
import { VersionResolverService } from '../../../app/services/version-resolver.service.js';
import { DependencyPoolManager } from '../../../app/services/dependency-pool-manager.service.js';

export interface FederationApplicationService {
  registerRemote(request: RegisterRemoteRequest): Promise<Result<void, ApplicationError>>;
  unregisterRemote(remoteName: string): Promise<Result<void, ApplicationError>>;
  resolveImportMap(): Promise<Result<FederationImportMapResponse, ApplicationError>>;
  loadModule<TModule>(
    request: LoadModuleRequest,
  ): Promise<Result<LoadModuleResponse<TModule>, ApplicationError>>;
  unmountRemote(remoteName: string): Promise<Result<void, ApplicationError>>;
  getMountState(remoteName: string): Promise<Result<RemoteMountStateResponse, ApplicationError>>;
  resolveVersions(): Promise<Result<VersionResolutionResponse, ApplicationError>>;
  getDependencyPool(poolId: string): Promise<Result<DependencyPoolResponse, ApplicationError>>;
  subscribeToEvents(subscription: FederationEventSubscription): Promise<Result<() => void, ApplicationError>>;
}

export class FederationApplicationServiceImpl implements FederationApplicationService {
  private readonly orchestrator: FederationOrchestrator;
  private readonly sriValidator: SRIValidatorService;
  private readonly versionResolver: VersionResolverService;
  private readonly poolManager: DependencyPoolManager;

  constructor(
    orchestrator: FederationOrchestrator,
    sriValidator: SRIValidatorService = new SRIValidatorService(),
    versionResolver: VersionResolverService = new VersionResolverService(),
    poolManager: DependencyPoolManager = new DependencyPoolManager(),
  ) {
    this.orchestrator = orchestrator;
    this.sriValidator = sriValidator;
    this.versionResolver = versionResolver;
    this.poolManager = poolManager;
  }

  async registerRemote(request: RegisterRemoteRequest): Promise<Result<void, ApplicationError>> {
    try {
      // Validate SRI for entry point if provided
      if (request.integrityDigest && request.entryModuleUrl) {
        const sriResult = await this.sriValidator.validateRemoteEntry(request.entryModuleUrl);
        if (!sriResult.valid) {
          return {
            ok: false,
            error: {
              code: 'SRI_VALIDATION_FAILED',
              message: `SRI validation failed for remote entry: ${sriResult.error}`,
              statusCode: 400,
              timestamp: new Date().toISOString(),
            },
          };
        }
      }

      const manifest: RemoteEntryManifest = {
        name: request.name,
        version: request.version,
        entryModuleUrl: request.entryModuleUrl,
        integrityDigest: request.integrityDigest,
        sharedDependencies: request.sharedDependencies,
        exposedModules: request.exposedModules,
      };

      // Resolve versions and detect conflicts
      const resolution = this.versionResolver.resolve([manifest]);
      if (Object.keys(resolution.conflicts).length > 0) {
        // Auto-assign to dependency pool
        this.poolManager.autoAssignRemotes([manifest]);
      } else {
        // Assign to default pool
        this.poolManager.assignRemoteToPool(request.name, 'default');
      }

      await this.orchestrator.registerRemote(manifest);
      return { ok: true, value: undefined };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'REGISTER_REMOTE_FAILED',
          message: `Failed to register remote: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async unregisterRemote(remoteName: string): Promise<Result<void, ApplicationError>> {
    try {
      await this.orchestrator.unregisterRemote(remoteName);
      this.poolManager.removeRemoteFromPool(remoteName, 'default');
      return { ok: true, value: undefined };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'UNREGISTER_REMOTE_FAILED',
          message: `Failed to unregister remote: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async resolveImportMap(): Promise<Result<FederationImportMapResponse, ApplicationError>> {
    try {
      const importMap = this.orchestrator.resolveImportMap();
      return { ok: true, value: importMap };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'RESOLVE_IMPORT_MAP_FAILED',
          message: `Failed to resolve import map: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async loadModule<TModule>(
    request: LoadModuleRequest,
  ): Promise<Result<LoadModuleResponse<TModule>, ApplicationError>> {
    try {
      // Validate SRI before loading if integrity provided
      const manifest = this.orchestrator.getRemoteManifest(request.remoteName);
      if (manifest?.integrityDigest) {
        const sriResult = await this.sriValidator.validateRemoteEntry(manifest.entryModuleUrl);
        if (!sriResult.valid) {
          return {
            ok: false,
            error: {
              code: 'SRI_VALIDATION_FAILED',
              message: `SRI validation failed before module load: ${sriResult.error}`,
              statusCode: 400,
              timestamp: new Date().toISOString(),
            },
          };
        }
      }

      const module = await this.orchestrator.loadExposedModule<TModule>(
        request.remoteName,
        request.exposedKey,
      );
      return {
        ok: true,
        value: {
          module,
          remoteName: request.remoteName,
          exposedKey: request.exposedKey,
        },
      };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'LOAD_MODULE_FAILED',
          message: `Failed to load module: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async unmountRemote(remoteName: string): Promise<Result<void, ApplicationError>> {
    try {
      this.orchestrator.unmountRemote(remoteName);
      return { ok: true, value: undefined };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'UNMOUNT_REMOTE_FAILED',
          message: `Failed to unmount remote: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async getMountState(remoteName: string): Promise<Result<RemoteMountStateResponse, ApplicationError>> {
    try {
      const state = this.orchestrator.getMountState(remoteName);
      if (!state) {
        return {
          ok: false,
          error: {
            code: 'REMOTE_NOT_FOUND',
            message: `Remote ${remoteName} not found`,
            statusCode: 404,
            timestamp: new Date().toISOString(),
          },
        };
      }
      return { ok: true, value: state };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'GET_MOUNT_STATE_FAILED',
          message: `Failed to get mount state: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async resolveVersions(): Promise<Result<VersionResolutionResponse, ApplicationError>> {
    try {
      const remotes = this.orchestrator.listRemotes();
      const manifests = remotes.map(name => this.orchestrator.getRemoteManifest(name)!);
      const resolution = this.versionResolver.resolve(manifests);
      return { ok: true, value: resolution };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'VERSION_RESOLUTION_FAILED',
          message: `Failed to resolve versions: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async getDependencyPool(poolId: string): Promise<Result<DependencyPoolResponse, ApplicationError>> {
    try {
      const pool = this.poolManager.getPool(poolId);
      if (!pool) {
        return {
          ok: false,
          error: {
            code: 'POOL_NOT_FOUND',
            message: `Dependency pool ${poolId} not found`,
            statusCode: 404,
            timestamp: new Date().toISOString(),
          },
        };
      }
      return { ok: true, value: pool };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'GET_POOL_FAILED',
          message: `Failed to get dependency pool: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async subscribeToEvents(subscription: FederationEventSubscription): Promise<Result<() => void, ApplicationError>> {
    void subscription;
    return {
      ok: true,
      value: () => { /* noop */ },
    };
  }
}
