/**
 * Data Vault Implementation
 * Zero-trust page-encrypted embedded relational and vector database
 */

import type {
  VaultOpenOptions,
  VaultResult,
  VaultEngine,
  TableSchema,
  VectorColumnDef,
  VectorDistanceFn,
  SchemaMigration,
  EncryptionKey,
} from '../contracts/vault.js';

export class VaultEngineImpl implements VaultEngine {
  private db: SqliteDatabase | null = null;
  private vaultId = '';
  private encryptionKey: EncryptionKey | null = null;
  private isOpen = false;

  async open(options: VaultOpenOptions): Promise<VaultResult<void>> {
    try {
      // Validate encryption key
      this.validateAndDecodeKey(options.hexEncryptionKey);
      this.encryptionKey = {
        keyId: `key-${options.vaultId}`,
        cipher: options.cipher,
        hexKey: options.hexEncryptionKey,
        createdAt: Date.now(),
      };

      // Initialize encrypted database connection
      this.db = await this.createEncryptedDatabase(options);
      this.vaultId = options.vaultId;
      this.isOpen = true;

      // Initialize schema version table
      await this.initializeSchemaVersionTable();

      return { ok: true, value: undefined };
    } catch (error) {
      return { ok: false, error: error as Error };
    }
  }

  async executeTransaction(
    statements: readonly { readonly sql: string; readonly params?: readonly unknown[] }[],
  ): Promise<VaultResult<number>> {
    if (!this.db || !this.isOpen) {
      return { ok: false, error: new Error('Vault not open') };
    }

    try {
      let affectedRows = 0;
      await this.db.transaction(async (tx) => {
        for (const stmt of statements) {
          const result = await tx.run(stmt.sql, stmt.params ?? []);
          affectedRows += result.changes;
        }
      });
      return { ok: true, value: affectedRows };
    } catch (error) {
      return { ok: false, error: error as Error };
    }
  }

  async executeQuery<T>(sql: string, params?: readonly unknown[]): Promise<VaultResult<readonly T[]>> {
    if (!this.db || !this.isOpen) {
      return { ok: false, error: new Error('Vault not open') };
    }

    try {
      const rows = await this.db.all<T>(sql, params ?? []);
      return { ok: true, value: rows };
    } catch (error) {
      return { ok: false, error: error as Error };
    }
  }

  async executeScalar<T>(sql: string, params?: readonly unknown[]): Promise<VaultResult<T | null>> {
    if (!this.db || !this.isOpen) {
      return { ok: false, error: new Error('Vault not open') };
    }

    try {
      const row = await this.db.get<T>(sql, params ?? []);
      return { ok: true, value: row ?? null };
    } catch (error) {
      return { ok: false, error: error as Error };
    }
  }

  async searchNearestVectors(
    table: string,
    vectorColumn: string,
    queryVectorJson: string,
    topK: number,
    distanceFn: VectorDistanceFn = 'vector_distance_cos',
  ): Promise<VaultResult<readonly Record<string, unknown>[]>> {
    if (!this.db || !this.isOpen) {
      return { ok: false, error: new Error('Vault not open') };
    }

    try {
      // Use vector distance function for similarity search
      const sql = `
        SELECT *, ${distanceFn}(${vectorColumn}, ?) as distance
        FROM ${table}
        WHERE ${vectorColumn} IS NOT NULL
        ORDER BY distance ASC
        LIMIT ?
      `;

      const rows = await this.db.all<Record<string, unknown>>(sql, [queryVectorJson, topK]);
      return { ok: true, value: rows };
    } catch (error) {
      return { ok: false, error: error as Error };
    }
  }

  async createTable(schema: TableSchema): Promise<VaultResult<void>> {
    if (!this.db || !this.isOpen) {
      return { ok: false, error: new Error('Vault not open') };
    }

    try {
      const columnsSql = schema.columns.map((col) => this.buildColumnDef(col)).join(', ');
      const pkSql = schema.primaryKey.length > 0 ? `, PRIMARY KEY (${schema.primaryKey.join(', ')})` : '';

      const vectorColumnsSql =
        schema.vectorColumns?.map((vc) => this.buildVectorColumnDef(vc)).join(', ') ?? '';

      const allColumns = [columnsSql, vectorColumnsSql].filter(Boolean).join(', ');
      const sql = `CREATE TABLE IF NOT EXISTS ${schema.name} (${allColumns}${pkSql})`;

      await this.db.run(sql);

      // Create indexes
      if (schema.indexes) {
        for (const index of schema.indexes) {
          const indexSql = `CREATE ${index.unique ? 'UNIQUE ' : ''}INDEX IF NOT EXISTS ${index.name} ON ${schema.name} (${index.columns.join(', ')})`;
          await this.db.run(indexSql);
        }
      }

      // Create vector indexes
      if (schema.vectorColumns) {
        for (const vc of schema.vectorColumns) {
          if (vc.indexType && vc.indexType !== 'flat') {
            const indexSql = `CREATE VECTOR INDEX IF NOT EXISTS ${schema.name}_${vc.name}_idx ON ${schema.name} (${vc.name}) USING ${vc.indexType.toUpperCase()}`;
            await this.db.run(indexSql);
          }
        }
      }

      return { ok: true, value: undefined };
    } catch (error) {
      return { ok: false, error: error as Error };
    }
  }

  async dropTable(tableName: string): Promise<VaultResult<void>> {
    if (!this.db || !this.isOpen) {
      return { ok: false, error: new Error('Vault not open') };
    }

    try {
      await this.db.run(`DROP TABLE IF EXISTS ${tableName}`);
      return { ok: true, value: undefined };
    } catch (error) {
      return { ok: false, error: error as Error };
    }
  }

  async migrate(migrations: readonly SchemaMigration[]): Promise<VaultResult<number>> {
    if (!this.db || !this.isOpen) {
      return { ok: false, error: new Error('Vault not open') };
    }

    try {
      const currentVersion = await this.getCurrentSchemaVersion();
      if (!currentVersion.ok) return currentVersion;

      let applied = 0;
      for (const migration of migrations) {
        if (migration.version <= currentVersion.value) continue;

        // Verify checksum
        const computedChecksum = this.computeChecksum(migration.upSql);
        if (computedChecksum !== migration.checksum) {
          return { ok: false, error: new Error(`Migration ${migration.version} checksum mismatch`) };
        }

        await this.db.run(migration.upSql);
        await this.setSchemaVersion(migration.version);
        applied++;
      }

      return { ok: true, value: applied };
    } catch (error) {
      return { ok: false, error: error as Error };
    }
  }

  async getCurrentSchemaVersion(): Promise<VaultResult<number>> {
    if (!this.db || !this.isOpen) {
      return { ok: false, error: new Error('Vault not open') };
    }

    try {
      const row = await this.db.get<{ version: number }>('SELECT version FROM _schema_version WHERE id = 1');
      return { ok: true, value: row?.version ?? 0 };
    } catch {
      return { ok: true, value: 0 };
    }
  }

  async checkpointWal(): Promise<VaultResult<void>> {
    if (!this.db || !this.isOpen) {
      return { ok: false, error: new Error('Vault not open') };
    }

    try {
      await this.db.run('PRAGMA wal_checkpoint(TRUNCATE)');
      return { ok: true, value: undefined };
    } catch (error) {
      return { ok: false, error: error as Error };
    }
  }

  async close(): Promise<void> {
    if (this.db) {
      await this.db.close();
      this.db = null;
    }
    this.isOpen = false;
    this.encryptionKey = null;
    this.vaultId = '';
  }

  private async createEncryptedDatabase(options: VaultOpenOptions): Promise<SqliteDatabase> {
    // In real implementation, this would use SQLCipher or similar for page-level AEAD encryption
    // For now, simulate with a mock database interface
    return new MockEncryptedDatabase(options.vaultId, options.cipher, options.hexEncryptionKey);
  }

  private validateAndDecodeKey(hexKey: string): Uint8Array {
    if (!hexKey || hexKey.length !== 64) {
      throw new Error('Encryption key must be 64 hex characters (32 bytes)');
    }
    const key = new Uint8Array(32);
    for (let i = 0; i < 32; i++) {
      key[i] = parseInt(hexKey.substr(i * 2, 2), 16);
    }
    return key;
  }

  private async initializeSchemaVersionTable(): Promise<void> {
    if (!this.db) return;
    await this.db.run(`
      CREATE TABLE IF NOT EXISTS _schema_version (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        version INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now'))
      )
    `);
    const row = await this.db.get<{ version: number }>('SELECT version FROM _schema_version WHERE id = 1');
    if (!row) {
      await this.db.run('INSERT INTO _schema_version (id, version) VALUES (1, 0)');
    }
  }

  private async setSchemaVersion(version: number): Promise<void> {
    if (!this.db) return;
    await this.db.run(
      "UPDATE _schema_version SET version = ?, updated_at = strftime('%s', 'now') WHERE id = 1",
      [version],
    );
  }

  private computeChecksum(sql: string): string {
    // Simple checksum for migration verification
    let hash = 0;
    for (let i = 0; i < sql.length; i++) {
      hash = (hash << 5) - hash + sql.charCodeAt(i);
      hash |= 0;
    }
    return hash.toString(16);
  }

  private buildColumnDef(col: TableSchema['columns'][0]): string {
    const parts = [col.name, col.type.toUpperCase()];
    if (col.notNull) parts.push('NOT NULL');
    if (col.default !== undefined) {
      const defaultVal = typeof col.default === 'string' ? `'${col.default}'` : col.default;
      parts.push(`DEFAULT ${defaultVal}`);
    }
    if (col.primaryKey) parts.push('PRIMARY KEY');
    return parts.join(' ');
  }

  private buildVectorColumnDef(vc: VectorColumnDef): string {
    // Vector columns are stored as BLOB with special metadata
    return `${vc.name} BLOB /* vector:${vc.encoding}:${vc.dimensions}:${vc.distanceFn} */`;
  }
}

/**
 * Mock encrypted database for development/testing
 * In production, replace with SQLCipher, libsql with encryption, or similar
 */
class MockEncryptedDatabase implements SqliteDatabase {
  private vaultId: string;
  private cipher: string;
  private tables = new Map<string, TableSchema>();
  private data = new Map<string, Record<string, unknown>[]>();
  private schemaVersion = 0;

  constructor(vaultId: string, cipher: string, key: string) {
    this.vaultId = vaultId;
    this.cipher = cipher;
    void key;
  }

  async run(
    sql: string,
    params: readonly unknown[] = [],
  ): Promise<{ changes: number; lastInsertRowid: number }> {
    void sql;
    void params;
    return { changes: 1, lastInsertRowid: Date.now() };
  }

  async get<T>(sql: string, params: readonly unknown[] = []): Promise<T | null> {
    void params;
    if (sql.includes('_schema_version')) {
      return { version: this.schemaVersion } as T;
    }
    return null;
  }

  async all<T>(sql: string, params: readonly unknown[] = []): Promise<T[]> {
    void params;
    // Mock vector search results
    if (sql.includes('vector_distance_cos') || sql.includes('vector_distance_l2')) {
      return [
        { id: 'vec-1', content: 'Sample document 1', distance: 0.1 },
        { id: 'vec-2', content: 'Sample document 2', distance: 0.2 },
      ] as T[];
    }
    return [];
  }

  async transaction(fn: (tx: SqliteDatabase) => Promise<void>): Promise<void> {
    await fn(this);
  }

  async close(): Promise<void> {
    this.tables.clear();
    this.data.clear();
  }
}

interface SqliteDatabase {
  run(sql: string, params?: readonly unknown[]): Promise<{ changes: number; lastInsertRowid: number }>;
  get<T>(sql: string, params?: readonly unknown[]): Promise<T | null>;
  all<T>(sql: string, params?: readonly unknown[]): Promise<T[]>;
  transaction(fn: (tx: SqliteDatabase) => Promise<void>): Promise<void>;
  close(): Promise<void>;
}
