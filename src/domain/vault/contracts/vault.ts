/**
 * Data Vault Domain Contracts
 * Zero-trust page-encrypted embedded relational and vector database vault
 */

export type AeadCipher = 'aes256gcm' | 'aegis256' | 'aegis128l' | 'chacha20poly1305';

export type VaultOpenOptions = Readonly<{
  readonly vaultId: string;
  readonly cipher: AeadCipher;
  readonly hexEncryptionKey: string;
  readonly enableMultiprocessWal: boolean;
  readonly syncRemoteEndpoint?: string;
}>;

export type VaultResult<T> = Readonly<
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: Error }
>;

export type VectorEncoding = 'vector8' | 'vector32';
export type VectorDistanceFn = 'vector_distance_cos' | 'vector_distance_l2' | 'vector_distance_ip';

export type VectorColumnDef = Readonly<{
  readonly name: string;
  readonly encoding: VectorEncoding;
  readonly dimensions: number;
  readonly distanceFn: VectorDistanceFn;
  readonly indexType?: 'hnsw' | 'ivf' | 'flat';
}>;

export type TableSchema = Readonly<{
  readonly name: string;
  readonly columns: readonly ColumnDef[];
  readonly vectorColumns?: readonly VectorColumnDef[];
  readonly primaryKey: readonly string[];
  readonly indexes?: readonly IndexDef[];
}>;

export type ColumnDef = Readonly<{
  readonly name: string;
  readonly type: 'integer' | 'real' | 'text' | 'blob' | 'boolean' | 'json';
  readonly notNull?: boolean;
  readonly default?: unknown;
  readonly primaryKey?: boolean;
}>;

export type IndexDef = Readonly<{
  readonly name: string;
  readonly columns: readonly string[];
  readonly unique?: boolean;
}>;

export type SchemaMigration = Readonly<{
  readonly version: number;
  readonly description: string;
  readonly upSql: string;
  readonly downSql: string;
  readonly checksum: string;
}>;

export interface VaultEngine {
  open(options: VaultOpenOptions): Promise<VaultResult<void>>;
  executeTransaction(
    statements: readonly { readonly sql: string; readonly params?: readonly unknown[] }[],
  ): Promise<VaultResult<number>>;
  executeQuery<T>(sql: string, params?: readonly unknown[]): Promise<VaultResult<readonly T[]>>;
  executeScalar<T>(sql: string, params?: readonly unknown[]): Promise<VaultResult<T | null>>;
  searchNearestVectors(
    table: string,
    vectorColumn: string,
    queryVectorJson: string,
    topK: number,
    distanceFn?: VectorDistanceFn,
  ): Promise<VaultResult<readonly Record<string, unknown>[]>>;
  createTable(schema: TableSchema): Promise<VaultResult<void>>;
  dropTable(tableName: string): Promise<VaultResult<void>>;
  migrate(migrations: readonly SchemaMigration[]): Promise<VaultResult<number>>;
  getCurrentSchemaVersion(): Promise<VaultResult<number>>;
  checkpointWal(): Promise<VaultResult<void>>;
  close(): Promise<void>;
}

export interface VaultManager {
  createVault(vaultId: string, options: VaultOpenOptions): Promise<VaultEngine>;
  getVault(vaultId: string): VaultEngine | undefined;
  deleteVault(vaultId: string): Promise<void>;
  listVaults(): readonly string[];
}

export type EncryptionKey = Readonly<{
  readonly keyId: string;
  readonly cipher: AeadCipher;
  readonly hexKey: string;
  readonly createdAt: number;
  readonly rotatedAt?: number;
}>;

export interface KeyManager {
  generateKey(cipher: AeadCipher): EncryptionKey | Promise<EncryptionKey>;
  rotateKey(vaultId: string, newKey: EncryptionKey): Promise<void>;
  getKey(vaultId: string): EncryptionKey | undefined;
  revokeKey(vaultId: string): Promise<void>;
}
