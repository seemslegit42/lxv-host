/**
 * Data Vault Domain - Public API
 */

// Contracts
export type {
  AeadCipher,
  ColumnDef,
  EncryptionKey,
  IndexDef,
  KeyManager,
  SchemaMigration,
  TableSchema,
  VaultEngine,
  VaultManager,
  VaultOpenOptions,
  VaultResult,
  VectorColumnDef,
  VectorDistanceFn,
  VectorEncoding,
} from './contracts/vault.js';

// Services
export { VaultEngineImpl } from './services/vault-engine.js';
export { KeyManagerImpl, VaultManagerImpl } from './services/vault-manager.js';
