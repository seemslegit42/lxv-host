/**
 * Angular Service Proxies - Public API
 */

export {
  ApiClientService,
  type ApiError,
  type ApiResponse,
  type PaginatedResponse,
} from './api-client.service.js';
export {
  type CartridgeDescriptor,
  type CartridgeDetail,
  type CartridgeHealthReport,
  CartridgeStateService,
} from './cartridge-state.service.js';
export {
  type DependencyPool,
  FederationStateService,
  type ImportMapConfig,
  type RemoteEntryManifest,
  type RemoteMountState,
  type VersionResolutionResult,
} from './federation-state.service.js';
export {
  GatewayStateService,
  type RateLimitInfo,
  type ResourceMetadata,
  type SSRFValidationResult,
  type VerifiedIdentity,
} from './gateway-state.service.js';
export {
  type EncryptionKeyInfo,
  type VaultHealth,
  type VaultInfo,
  VaultStateService,
} from './vault-state.service.js';
