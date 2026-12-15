/**
 * Vault Application Service
 * Orchestrates vault operations use cases, bridging domain and infrastructure
 */

import type {
  VaultManager,
  KeyManager,
  VaultOpenOptions,
} from '../../../domain/vault/index.js';
import type {
  CreateVaultRequest,
  OpenVaultRequest,
  ExecuteTransactionRequest,
  ExecuteQueryRequest,
  SearchVectorsRequest,
  CreateTableRequest,
  MigrateVaultRequest,
  CreateEncryptionKeyRequest,
  RotateKeyRequest,
  VaultOpenResponse,
  ExecuteTransactionResponse,
  ExecuteQueryResponse,
  SearchVectorsResponse,
  VaultHealthResponse,
  EncryptionKeyResponse,
} from '../dtos/vault.dtos.js';
import type { Result, ApplicationError } from '../../common/dtos/base.js';

export interface VaultApplicationService {
  createVault(request: CreateVaultRequest): Promise<Result<VaultOpenResponse, ApplicationError>>;
  openVault(request: OpenVaultRequest): Promise<Result<VaultOpenResponse, ApplicationError>>;
  closeVault(vaultId: string): Promise<Result<void, ApplicationError>>;
  executeTransaction(
    vaultId: string,
    request: ExecuteTransactionRequest,
  ): Promise<Result<ExecuteTransactionResponse, ApplicationError>>;
  executeQuery<T>(
    vaultId: string,
    request: ExecuteQueryRequest,
  ): Promise<Result<ExecuteQueryResponse<T>, ApplicationError>>;
  searchVectors(
    vaultId: string,
    request: SearchVectorsRequest,
  ): Promise<Result<SearchVectorsResponse, ApplicationError>>;
  createTable(vaultId: string, request: CreateTableRequest): Promise<Result<void, ApplicationError>>;
  migrateVault(vaultId: string, request: MigrateVaultRequest): Promise<Result<number, ApplicationError>>;
  getVaultHealth(vaultId: string): Promise<Result<VaultHealthResponse, ApplicationError>>;
  createEncryptionKey(
    request: CreateEncryptionKeyRequest,
  ): Promise<Result<EncryptionKeyResponse, ApplicationError>>;
  rotateKey(request: RotateKeyRequest): Promise<Result<void, ApplicationError>>;
  listVaults(): Promise<Result<readonly string[], ApplicationError>>;
}

export class VaultApplicationServiceImpl implements VaultApplicationService {
  private readonly vaultManager: VaultManager;
  private readonly keyManager: KeyManager;

  constructor(vaultManager: VaultManager, keyManager: KeyManager) {
    this.vaultManager = vaultManager;
    this.keyManager = keyManager;
  }

  async createVault(request: CreateVaultRequest): Promise<Result<VaultOpenResponse, ApplicationError>> {
    try {
      const options = this.toVaultOpenOptions(request);
      await this.vaultManager.createVault(request.vaultId, options);
      return { ok: true, value: { vaultId: request.vaultId, status: 'opened' } };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'CREATE_VAULT_FAILED',
          message: `Failed to create vault: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async openVault(request: OpenVaultRequest): Promise<Result<VaultOpenResponse, ApplicationError>> {
    try {
      const options = this.toVaultOpenOptions(request);
      const existing = this.vaultManager.getVault(request.vaultId);
      if (existing) {
        return { ok: true, value: { vaultId: request.vaultId, status: 'opened' } };
      }

      await this.vaultManager.createVault(request.vaultId, options);
      return { ok: true, value: { vaultId: request.vaultId, status: 'opened' } };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'OPEN_VAULT_FAILED',
          message: `Failed to open vault: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async closeVault(vaultId: string): Promise<Result<void, ApplicationError>> {
    try {
      await this.vaultManager.deleteVault(vaultId);
      return { ok: true, value: undefined };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'CLOSE_VAULT_FAILED',
          message: `Failed to close vault: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async executeTransaction(
    vaultId: string,
    request: ExecuteTransactionRequest,
  ): Promise<Result<ExecuteTransactionResponse, ApplicationError>> {
    try {
      const vault = this.vaultManager.getVault(vaultId);
      if (!vault) {
        return {
          ok: false,
          error: {
            code: 'VAULT_NOT_FOUND',
            message: `Vault ${vaultId} not found`,
            statusCode: 404,
            timestamp: new Date().toISOString(),
          },
        };
      }

      const result = await vault.executeTransaction(request.statements);
      if (!result.ok) {
        return { ok: false, error: this.toApplicationError(result.error) };
      }

      return { ok: true, value: { affectedRows: result.value } };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'TRANSACTION_FAILED',
          message: `Transaction failed: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async executeQuery<T>(
    vaultId: string,
    request: ExecuteQueryRequest,
  ): Promise<Result<ExecuteQueryResponse<T>, ApplicationError>> {
    try {
      const vault = this.vaultManager.getVault(vaultId);
      if (!vault) {
        return {
          ok: false,
          error: {
            code: 'VAULT_NOT_FOUND',
            message: `Vault ${vaultId} not found`,
            statusCode: 404,
            timestamp: new Date().toISOString(),
          },
        };
      }

      const result = await vault.executeQuery<T>(request.sql, request.params);
      if (!result.ok) {
        return { ok: false, error: this.toApplicationError(result.error) };
      }

      return { ok: true, value: { data: result.value, rowCount: result.value.length } };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'QUERY_FAILED',
          message: `Query failed: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async searchVectors(
    vaultId: string,
    request: SearchVectorsRequest,
  ): Promise<Result<SearchVectorsResponse, ApplicationError>> {
    try {
      const vault = this.vaultManager.getVault(vaultId);
      if (!vault) {
        return {
          ok: false,
          error: {
            code: 'VAULT_NOT_FOUND',
            message: `Vault ${vaultId} not found`,
            statusCode: 404,
            timestamp: new Date().toISOString(),
          },
        };
      }

      const startTime = Date.now();
      const result = await vault.searchNearestVectors(
        request.table,
        request.vectorColumn,
        request.queryVectorJson,
        request.topK,
        request.distanceFn,
      );

      if (!result.ok) {
        return { ok: false, error: this.toApplicationError(result.error) };
      }

      return {
        ok: true,
        value: {
          results: result.value,
          queryTimeMs: Date.now() - startTime,
        },
      };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'VECTOR_SEARCH_FAILED',
          message: `Vector search failed: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async createTable(vaultId: string, request: CreateTableRequest): Promise<Result<void, ApplicationError>> {
    try {
      const vault = this.vaultManager.getVault(vaultId);
      if (!vault) {
        return {
          ok: false,
          error: {
            code: 'VAULT_NOT_FOUND',
            message: `Vault ${vaultId} not found`,
            statusCode: 404,
            timestamp: new Date().toISOString(),
          },
        };
      }

      const result = await vault.createTable(request.schema);
      if (!result.ok) {
        return { ok: false, error: this.toApplicationError(result.error) };
      }

      return { ok: true, value: undefined };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'CREATE_TABLE_FAILED',
          message: `Failed to create table: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async migrateVault(
    vaultId: string,
    request: MigrateVaultRequest,
  ): Promise<Result<number, ApplicationError>> {
    try {
      const vault = this.vaultManager.getVault(vaultId);
      if (!vault) {
        return {
          ok: false,
          error: {
            code: 'VAULT_NOT_FOUND',
            message: `Vault ${vaultId} not found`,
            statusCode: 404,
            timestamp: new Date().toISOString(),
          },
        };
      }

      const result = await vault.migrate(request.migrations);
      if (!result.ok) {
        return { ok: false, error: this.toApplicationError(result.error) };
      }

      return { ok: true, value: result.value };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'MIGRATION_FAILED',
          message: `Migration failed: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async getVaultHealth(vaultId: string): Promise<Result<VaultHealthResponse, ApplicationError>> {
    try {
      const vault = this.vaultManager.getVault(vaultId);
      if (!vault) {
        return {
          ok: false,
          error: {
            code: 'VAULT_NOT_FOUND',
            message: `Vault ${vaultId} not found`,
            statusCode: 404,
            timestamp: new Date().toISOString(),
          },
        };
      }

      // In real implementation, would query actual health metrics
      return {
        ok: true,
        value: {
          vaultId,
          status: 'healthy',
          encryption: {
            cipher: 'aes256gcm',
            keyId: `key-${vaultId}`,
          },
          wal: {
            mode: 'enabled',
            sizeBytes: 1024 * 1024, // 1MB mock
          },
          schemaVersion: 1,
        },
      };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'HEALTH_CHECK_FAILED',
          message: `Health check failed: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async createEncryptionKey(
    request: CreateEncryptionKeyRequest,
  ): Promise<Result<EncryptionKeyResponse, ApplicationError>> {
    try {
      const key = await this.keyManager.generateKey(request.cipher);
      return {
        ok: true,
        value: {
          keyId: key.keyId,
          cipher: key.cipher,
          createdAt: key.createdAt,
          rotatedAt: key.rotatedAt,
        },
      };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'KEY_GENERATION_FAILED',
          message: `Failed to generate encryption key: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async rotateKey(request: RotateKeyRequest): Promise<Result<void, ApplicationError>> {
    try {
      await this.keyManager.rotateKey(request.vaultId, request.newKey);
      return { ok: true, value: undefined };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'KEY_ROTATION_FAILED',
          message: `Failed to rotate key: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async listVaults(): Promise<Result<readonly string[], ApplicationError>> {
    try {
      const vaults = this.vaultManager.listVaults();
      return { ok: true, value: vaults };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'LIST_VAULTS_FAILED',
          message: `Failed to list vaults: ${(error as Error).message}`,
          statusCode: 500,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  private toVaultOpenOptions(request: CreateVaultRequest | OpenVaultRequest): VaultOpenOptions {
    return {
      vaultId: request.vaultId,
      cipher: request.cipher,
      hexEncryptionKey: request.hexEncryptionKey,
      enableMultiprocessWal: request.enableMultiprocessWal,
      syncRemoteEndpoint: request.syncRemoteEndpoint,
    };
  }

  private toApplicationError(error: Error): {
    code: string;
    message: string;
    statusCode: number;
    timestamp: string;
  } {
    return {
      code: 'VAULT_OPERATION_FAILED',
      message: error.message,
      statusCode: 500,
      timestamp: new Date().toISOString(),
    };
  }
}
