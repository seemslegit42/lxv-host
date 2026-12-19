/**
 * Cartridge Application DTOs
 * Data Transfer Objects for cartridge lifecycle management API
 */

import type {
  CartridgeDescriptor,
  CartridgeHealthReport,
  CartridgeLifecycleState,
  CartridgeProvisionResult,
  CartridgeTeardownResult,
  CartridgeWakeResult,
  ResourceQuota,
} from '../../../domain/cartridge/index.js';
import type { PaginatedResponse } from '../../common/dtos/base.js';

export type CreateCartridgeRequest = Readonly<{
  readonly cartridgeId: string;
  readonly semanticVersion: string;
  readonly internalOrigin: string;
  readonly remoteManifestUri: string;
  readonly integrityHash: string;
  readonly quota?: Partial<ResourceQuota>;
}>;

export type UpdateCartridgeRequest = Readonly<{
  readonly cartridgeId: string;
  readonly quota?: Partial<ResourceQuota>;
  readonly remoteManifestUri?: string;
  readonly integrityHash?: string;
}>;

export type CartridgeQueryParams = Readonly<{
  readonly state?: CartridgeLifecycleState;
  readonly page?: number;
  readonly pageSize?: number;
  readonly sortBy?: 'cartridgeId' | 'semanticVersion' | 'createdAt' | 'lastActive';
  readonly sortOrder?: 'asc' | 'desc';
}>;

export type CartridgeListResponse = PaginatedResponse<CartridgeDescriptor>;

export type CartridgeDetailResponse = Readonly<{
  readonly descriptor: CartridgeDescriptor;
  readonly health: CartridgeHealthReport;
  readonly state: CartridgeLifecycleState;
  readonly lastActive: number;
}>;

export type ProvisionCartridgeResponse = CartridgeProvisionResult;

export type WakeCartridgeResponse = CartridgeWakeResult;

export type HibernateCartridgesResponse = Readonly<{
  readonly hibernatedCartridgeIds: readonly string[];
  readonly reclaimedResources: {
    readonly cpuCores: number;
    readonly memoryMegabytes: number;
  };
  readonly cutoffTimestamp: number;
}>;

export type TeardownCartridgeResponse = CartridgeTeardownResult;

export type CartridgeHealthResponse = CartridgeHealthReport;

export type CartridgeStateTransitionEvent = Readonly<{
  readonly cartridgeId: string;
  readonly fromState: CartridgeLifecycleState;
  readonly toState: CartridgeLifecycleState;
  readonly timestamp: string;
  readonly reason?: string;
}>;

// DTO mappers
export function toCartridgeDescriptorDto(descriptor: CartridgeDescriptor): CartridgeDescriptor {
  return descriptor;
}

export function toCartridgeHealthReportDto(health: CartridgeHealthReport): CartridgeHealthReport {
  return health;
}

export function toCartridgeProvisionResultDto(result: CartridgeProvisionResult): CartridgeProvisionResult {
  return result;
}

export function toCartridgeWakeResultDto(result: CartridgeWakeResult): CartridgeWakeResult {
  return result;
}

export function toCartridgeTeardownResultDto(result: CartridgeTeardownResult): CartridgeTeardownResult {
  return result;
}
