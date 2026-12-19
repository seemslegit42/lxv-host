/**
 * Data Vault Application DTOs
 * Data Transfer Objects for vault operations API
 */

import type {
  AeadCipher,
  EncryptionKey,
  SchemaMigration,
  TableSchema,
  VectorDistanceFn,
} from '../../../domain/vault/index.js';

export type CreateVaultRequest = Readonly<{
  readonly vaultId: string;
  readonly cipher: AeadCipher;
  readonly hexEncryptionKey: string;
  readonly enableMultiprocessWal: boolean;
  readonly syncRemoteEndpoint?: string;
}>;

export type OpenVaultRequest = Readonly<{
  readonly vaultId: string;
  readonly cipher: AeadCipher;
  readonly hexEncryptionKey: string;
  readonly enableMultiprocessWal: boolean;
  readonly syncRemoteEndpoint?: string;
}>;

export type ExecuteTransactionRequest = Readonly<{
  readonly statements: readonly { readonly sql: string; readonly params?: readonly unknown[] }[];
}>;

export type ExecuteQueryRequest = Readonly<{
  readonly sql: string;
  readonly params?: readonly unknown[];
}>;

export type SearchVectorsRequest = Readonly<{
  readonly table: string;
  readonly vectorColumn: string;
  readonly queryVectorJson: string;
  readonly topK: number;
  readonly distanceFn?: VectorDistanceFn;
}>;

export type CreateTableRequest = Readonly<{
  readonly schema: TableSchema;
}>;

export type MigrateVaultRequest = Readonly<{
  readonly migrations: readonly SchemaMigration[];
}>;

export type CreateEncryptionKeyRequest = Readonly<{
  readonly cipher: AeadCipher;
}>;

export type RotateKeyRequest = Readonly<{
  readonly vaultId: string;
  readonly newKey: EncryptionKey;
}>;

export type VaultOpenResponse = Readonly<{
  readonly vaultId: string;
  readonly status: 'opened';
}>;

export type ExecuteTransactionResponse = Readonly<{
  readonly affectedRows: number;
}>;

export type ExecuteQueryResponse<T> = Readonly<{
  readonly data: readonly T[];
  readonly rowCount: number;
}>;

export type SearchVectorsResponse = Readonly<{
  readonly results: readonly Record<string, unknown>[];
  readonly queryTimeMs: number;
}>;

export type VaultHealthResponse = Readonly<{
  readonly vaultId: string;
  readonly status: 'healthy' | 'degraded' | 'closed';
  readonly encryption: {
    readonly cipher: AeadCipher;
    readonly keyId: string;
  };
  readonly wal: {
    readonly mode: 'enabled' | 'disabled';
    readonly sizeBytes: number;
  };
  readonly schemaVersion: number;
}>;

export type EncryptionKeyResponse = Readonly<{
  readonly keyId: string;
  readonly cipher: AeadCipher;
  readonly createdAt: number;
  readonly rotatedAt?: number;
}>;

// DTO mappers
export function toVaultOpenOptions(dto: OpenVaultRequest): Readonly<{
  readonly vaultId: string;
  readonly cipher: AeadCipher;
  readonly hexEncryptionKey: string;
  readonly enableMultiprocessWal: boolean;
  readonly syncRemoteEndpoint?: string;
}> {
  return dto;
}

export function toVectorSearchRequest(dto: SearchVectorsRequest): Readonly<{
  readonly table: string;
  readonly vectorColumn: string;
  readonly queryVectorJson: string;
  readonly topK: number;
  readonly distanceFn?: VectorDistanceFn;
}> {
  return dto;
}
