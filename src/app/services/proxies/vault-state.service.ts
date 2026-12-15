/**
 * Vault State Management Service
 * Reactive state management for vault operations in Angular shell
 */

import { Injectable, inject, signal, computed } from '@angular/core';
import { ApiClientService } from './api-client.service';

export interface VaultInfo {
  vaultId: string;
  status: 'opened' | 'closed';
  cipher: string;
}

export interface VaultHealth {
  vaultId: string;
  status: 'healthy' | 'degraded' | 'closed';
  encryption: {
    cipher: string;
    keyId: string;
  };
  wal: {
    mode: 'enabled' | 'disabled';
    sizeBytes: number;
  };
  schemaVersion: number;
}

export interface EncryptionKeyInfo {
  keyId: string;
  cipher: string;
  createdAt: number;
  rotatedAt?: number;
}

@Injectable({ providedIn: 'root' })
export class VaultStateService {
  private readonly api = inject(ApiClientService);

  private readonly _vaults = signal<readonly string[]>([]);
  private readonly _activeVaultId = signal<string | null>(null);
  private readonly _healthReports = signal<Map<string, VaultHealth>>(new Map());
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly vaults = computed(() => this._vaults());
  readonly activeVaultId = computed(() => this._activeVaultId());
  readonly healthReports = computed(() => this._healthReports());
  readonly loading = computed(() => this._loading());
  readonly error = computed(() => this._error());

  readonly activeVaultHealth = computed(() => {
    const activeId = this._activeVaultId();
    return activeId ? this._healthReports().get(activeId) : undefined;
  });

  async loadVaults(): Promise<void> {
    this._loading.set(true);
    this._error.set(null);

    try {
      const response = await this.api.vaults.list().toPromise();
      if (response?.success && response.data) {
        this._vaults.set(response.data);
      } else {
        throw new Error(response?.error?.message ?? 'Failed to load vaults');
      }
    } catch (error) {
      this._error.set(error instanceof Error ? error.message : 'Failed to load vaults');
    } finally {
      this._loading.set(false);
    }
  }

  async createVault(data: {
    vaultId: string;
    cipher: 'aes256gcm' | 'aegis256' | 'aegis128l' | 'chacha20poly1305';
    hexEncryptionKey: string;
    enableMultiprocessWal: boolean;
    syncRemoteEndpoint?: string;
  }): Promise<boolean> {
    try {
      const response = await this.api.vaults.create(data).toPromise();
      if (response?.success) {
        await this.loadVaults();
        return true;
      }
      return false;
    } catch (error) {
      console.error('Failed to create vault:', error);
      return false;
    }
  }

  async openVault(vaultId: string): Promise<boolean> {
    try {
      const response = await this.api.vaults
        .open(vaultId, {
          cipher: 'aes256gcm',
          hexEncryptionKey: '', // Would come from secure storage
          enableMultiprocessWal: true,
        })
        .toPromise();

      if (response?.success) {
        this._activeVaultId.set(vaultId);
        await this.loadHealth(vaultId);
        return true;
      }
      return false;
    } catch (error) {
      console.error('Failed to open vault:', error);
      return false;
    }
  }

  async closeVault(vaultId: string): Promise<boolean> {
    try {
      const response = await this.api.vaults.close(vaultId).toPromise();
      if (response?.success) {
        if (this._activeVaultId() === vaultId) {
          this._activeVaultId.set(null);
        }
        await this.loadVaults();
        return true;
      }
      return false;
    } catch (error) {
      console.error('Failed to close vault:', error);
      return false;
    }
  }

  async loadHealth(vaultId: string): Promise<void> {
    try {
      const response = await this.api.vaults.health<VaultHealth>(vaultId).toPromise();
      if (response?.success && response.data) {
        const healthMap = new Map(this._healthReports());
        healthMap.set(vaultId, response.data);
        this._healthReports.set(healthMap);
      }
    } catch (error) {
      console.error('Failed to load vault health:', error);
    }
  }

  async executeQuery(
    vaultId: string,
    sql: string,
    params?: readonly unknown[],
  ): Promise<Record<string, unknown>[] | null> {
    try {
      const response = await this.api.vaults.query(vaultId, sql, params).toPromise();
      if (response?.success && response.data) {
        return response.data.data;
      }
      return null;
    } catch (error) {
      console.error('Query failed:', error);
      return null;
    }
  }

  async executeTransaction(
    vaultId: string,
    statements: readonly { sql: string; params?: readonly unknown[] }[],
  ): Promise<number | null> {
    try {
      const response = await this.api.vaults.transaction(vaultId, statements).toPromise();
      if (response?.success && response.data) {
        return response.data.affectedRows;
      }
      return null;
    } catch (error) {
      console.error('Transaction failed:', error);
      return null;
    }
  }

  async searchVectors(
    vaultId: string,
    data: {
      table: string;
      vectorColumn: string;
      queryVectorJson: string;
      topK: number;
      distanceFn?: string;
    },
  ): Promise<Record<string, unknown>[] | null> {
    try {
      const response = await this.api.vaults.searchVectors(vaultId, data).toPromise();
      if (response?.success && response.data) {
        return response.data.results;
      }
      return null;
    } catch (error) {
      console.error('Vector search failed:', error);
      return null;
    }
  }

  async createTable(vaultId: string, schema: Record<string, unknown>): Promise<boolean> {
    try {
      const response = await this.api.vaults.createTable(vaultId, schema).toPromise();
      return response?.success ?? false;
    } catch (error) {
      console.error('Create table failed:', error);
      return false;
    }
  }

  async migrateVault(vaultId: string, migrations: Record<string, unknown>[]): Promise<number | null> {
    try {
      const response = await this.api.vaults.migrate(vaultId, migrations).toPromise();
      if (response?.success && response.data) {
        return response.data;
      }
      return null;
    } catch (error) {
      console.error('Migration failed:', error);
      return null;
    }
  }

  setActiveVault(vaultId: string | null): void {
    this._activeVaultId.set(vaultId);
  }

  getVaultHealth(vaultId: string): VaultHealth | undefined {
    return this._healthReports().get(vaultId);
  }

  isVaultOpen(vaultId: string): boolean {
    return this._activeVaultId() === vaultId;
  }
}
