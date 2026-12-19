/**
 * Native Federation v4 Domain - Public API
 */

// Contracts
export type {
  DependencyPool,
  FederationEvent,
  FederationEventBus,
  FederationOrchestrator,
  ImportMapConfig,
  RemoteEntryManifest,
  RemoteMountState,
  SharedDependencyConfig,
  SRIValidator,
  VersionResolutionResult,
} from './contracts/federation.js';

// Services
export {
  DependencyPoolManager,
  FederationOrchestratorImpl,
  VersionResolver,
} from './services/federation-orchestrator.js';
