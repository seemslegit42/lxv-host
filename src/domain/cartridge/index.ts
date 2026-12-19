/**
 * Cartridge Runtime Domain - Public API
 */

// Contracts
export type {
  CartridgeDescriptor,
  CartridgeHealthReport,
  CartridgeHibernationResult,
  CartridgeLifecycleState,
  CartridgeProvisionResult,
  CartridgeRegistry,
  CartridgeSupervisor,
  CartridgeTeardownResult,
  CartridgeWakeResult,
  ResourceQuota,
} from './contracts/cartridge-manifest.js';

// Registry
export {
  type CartridgeStateManager,
  InMemoryCartridgeRegistry,
  InMemoryCartridgeStateManager,
} from './registry/cartridge-registry.js';

// Services
export {
  type CartridgeProcessHandle,
  type CartridgeSupervisorConfig,
  CartridgeSupervisorImpl,
} from './services/cartridge-supervisor.js';
