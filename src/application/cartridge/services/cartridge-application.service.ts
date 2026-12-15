/**
 * Cartridge Application Service
 * Orchestrates cartridge lifecycle use cases, bridging domain and infrastructure
 */

import type {
  CartridgeDescriptor,
  CartridgeLifecycleState,
  CartridgeSupervisor,
  CartridgeRegistry,
} from '../../../domain/cartridge/index.js';
import type {
  CreateCartridgeRequest,
  UpdateCartridgeRequest,
  CartridgeQueryParams,
  CartridgeListResponse,
  CartridgeDetailResponse,
  ProvisionCartridgeResponse,
  WakeCartridgeResponse,
  HibernateCartridgesResponse,
  TeardownCartridgeResponse,
  CartridgeHealthResponse,
  CartridgeStateTransitionEvent,
} from '../dtos/cartridge.dtos.js';
import type { Result, ApplicationError } from '../../common/dtos/base.js';

export interface CartridgeApplicationService {
  provisionCartridge(
    request: CreateCartridgeRequest,
  ): Promise<Result<ProvisionCartridgeResponse, ApplicationError>>;
  wakeCartridge(cartridgeId: string): Promise<Result<WakeCartridgeResponse, ApplicationError>>;
  hibernateInactiveCartridges(
    cutoffTimestamp: number,
  ): Promise<Result<HibernateCartridgesResponse, ApplicationError>>;
  teardownCartridge(cartridgeId: string): Promise<Result<TeardownCartridgeResponse, ApplicationError>>;
  getCartridge(cartridgeId: string): Promise<Result<CartridgeDetailResponse, ApplicationError>>;
  listCartridges(params: CartridgeQueryParams): Promise<Result<CartridgeListResponse, ApplicationError>>;
  updateCartridge(
    request: UpdateCartridgeRequest,
  ): Promise<Result<CartridgeDetailResponse, ApplicationError>>;
  getCartridgeHealth(cartridgeId: string): Promise<Result<CartridgeHealthResponse, ApplicationError>>;
  getStateTransitionEvents(
    cartridgeId: string,
  ): Promise<Result<readonly CartridgeStateTransitionEvent[], ApplicationError>>;
}

export class CartridgeApplicationServiceImpl implements CartridgeApplicationService {
  private readonly supervisor: CartridgeSupervisor;
  private readonly registry: CartridgeRegistry;
  private readonly eventLog: CartridgeStateTransitionEvent[] = [];

  constructor(supervisor: CartridgeSupervisor, registry: CartridgeRegistry) {
    this.supervisor = supervisor;
    this.registry = registry;
  }

  async provisionCartridge(
    request: CreateCartridgeRequest,
  ): Promise<Result<ProvisionCartridgeResponse, ApplicationError>> {
    try {
      const descriptor: CartridgeDescriptor = {
        cartridgeId: request.cartridgeId,
        semanticVersion: request.semanticVersion,
        internalOrigin: request.internalOrigin,
        remoteManifestUri: request.remoteManifestUri,
        integrityHash: request.integrityHash,
        quota: {
          cpuCores: request.quota?.cpuCores ?? 1,
          memoryMegabytes: request.quota?.memoryMegabytes ?? 512,
          buildTimeoutSeconds: request.quota?.buildTimeoutSeconds ?? 300,
          executionTimeoutSeconds: request.quota?.executionTimeoutSeconds ?? 60,
          inactiveThresholdSeconds: request.quota?.inactiveThresholdSeconds ?? 300,
        },
      };

      const result = await this.supervisor.provision(descriptor);
      this.logStateTransition(
        request.cartridgeId,
        'provisioning',
        'ready',
        'Cartridge provisioned successfully',
      );

      return { ok: true, value: result };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'PROVISION_FAILED',
          message: `Failed to provision cartridge: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async wakeCartridge(cartridgeId: string): Promise<Result<WakeCartridgeResponse, ApplicationError>> {
    try {
      const result = await this.supervisor.wake(cartridgeId);
      this.logStateTransition(cartridgeId, 'hibernated', 'ready', 'Cartridge woken on demand');

      return { ok: true, value: result };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'WAKE_FAILED',
          message: `Failed to wake cartridge: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async hibernateInactiveCartridges(
    cutoffTimestamp: number,
  ): Promise<Result<HibernateCartridgesResponse, ApplicationError>> {
    try {
      const result = await this.supervisor.hibernateInactive(cutoffTimestamp);

      for (const cartridgeId of result.hibernatedCartridgeIds) {
        this.logStateTransition(
          cartridgeId,
          'ready',
          'hibernated',
          `Inactive beyond threshold (${cutoffTimestamp})`,
        );
      }

      return { ok: true, value: { ...result, cutoffTimestamp } };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'HIBERNATION_FAILED',
          message: `Failed to hibernate inactive cartridges: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async teardownCartridge(cartridgeId: string): Promise<Result<TeardownCartridgeResponse, ApplicationError>> {
    try {
      const result = await this.supervisor.teardown(cartridgeId);
      this.logStateTransition(cartridgeId, 'ready', 'terminated', 'Cartridge torn down');

      return { ok: true, value: result };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'TEARDOWN_FAILED',
          message: `Failed to teardown cartridge: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async getCartridge(cartridgeId: string): Promise<Result<CartridgeDetailResponse, ApplicationError>> {
    try {
      const descriptor = this.registry.get(cartridgeId);
      if (!descriptor) {
        return {
          ok: false,
          error: {
            code: 'CARTRIDGE_NOT_FOUND',
            message: `Cartridge ${cartridgeId} not found`,
            statusCode: 404,
            timestamp: new Date().toISOString(),
          },
        };
      }

      const health = await this.supervisor.inspectHealth(cartridgeId);

      return {
        ok: true,
        value: {
          descriptor,
          health,
          state: health.state,
          lastActive: health.lastActiveMs,
        },
      };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'GET_CARTRIDGE_FAILED',
          message: `Failed to get cartridge: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async listCartridges(
    params: CartridgeQueryParams,
  ): Promise<Result<CartridgeListResponse, ApplicationError>> {
    try {
      const page = params.page ?? 1;
      const pageSize = Math.min(params.pageSize ?? 20, 100);
      const state = params.state;

      let cartridges = this.registry.getAll();
      if (state) {
        cartridges = cartridges.filter((c) => this.inferState(c) === state);
      }

      // Apply sorting
      const sortBy = params.sortBy ?? 'cartridgeId';
      const sortOrder = params.sortOrder ?? 'asc';
      cartridges = this.sortCartridges(cartridges, sortBy, sortOrder);

      // Apply pagination
      const totalItems = cartridges.length;
      const start = (page - 1) * pageSize;
      const paginated = cartridges.slice(start, start + pageSize);

      return {
        ok: true,
        value: {
          data: paginated,
          pagination: {
            page,
            pageSize,
            totalItems,
            totalPages: Math.ceil(totalItems / pageSize),
          },
        },
      };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'LIST_CARTRIDGES_FAILED',
          message: `Failed to list cartridges: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async updateCartridge(
    request: UpdateCartridgeRequest,
  ): Promise<Result<CartridgeDetailResponse, ApplicationError>> {
    try {
      const descriptor = this.registry.get(request.cartridgeId);
      if (!descriptor) {
        return {
          ok: false,
          error: {
            code: 'CARTRIDGE_NOT_FOUND',
            message: `Cartridge ${request.cartridgeId} not found`,
            statusCode: 404,
            timestamp: new Date().toISOString(),
          },
        };
      }

      // Update quota if provided
      if (request.quota) {
        const updatedDescriptor: CartridgeDescriptor = {
          ...descriptor,
          quota: { ...descriptor.quota, ...request.quota },
        };
        this.registry.register(updatedDescriptor);
      }

      // Re-fetch and return updated
      return this.getCartridge(request.cartridgeId);
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'UPDATE_CARTRIDGE_FAILED',
          message: `Failed to update cartridge: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async getCartridgeHealth(cartridgeId: string): Promise<Result<CartridgeHealthResponse, ApplicationError>> {
    try {
      const health = await this.supervisor.inspectHealth(cartridgeId);
      return { ok: true, value: health };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'HEALTH_CHECK_FAILED',
          message: `Failed to check cartridge health: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async getStateTransitionEvents(
    cartridgeId: string,
  ): Promise<Result<readonly CartridgeStateTransitionEvent[], ApplicationError>> {
    const events = this.eventLog.filter((e) => e.cartridgeId === cartridgeId);
    return { ok: true, value: events };
  }

  private logStateTransition(
    cartridgeId: string,
    fromState: CartridgeLifecycleState,
    toState: CartridgeLifecycleState,
    reason: string,
  ): void {
    this.eventLog.push({
      cartridgeId,
      fromState,
      toState,
      timestamp: new Date().toISOString(),
      reason,
    });
  }

  private inferState(descriptor: CartridgeDescriptor): CartridgeLifecycleState {
    return descriptor.cartridgeId ? 'provisioning' : 'provisioning';
  }

  private sortCartridges(
    cartridges: readonly CartridgeDescriptor[],
    sortBy: string,
    sortOrder: 'asc' | 'desc',
  ): CartridgeDescriptor[] {
    return [...cartridges].sort((a, b) => {
      let comparison = 0;
      switch (sortBy) {
        case 'cartridgeId':
          comparison = a.cartridgeId.localeCompare(b.cartridgeId);
          break;
        case 'semanticVersion':
          comparison = a.semanticVersion.localeCompare(b.semanticVersion);
          break;
        default:
          comparison = 0;
      }
      return sortOrder === 'asc' ? comparison : -comparison;
    });
  }
}
