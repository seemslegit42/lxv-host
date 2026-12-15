/**
 * Vault Manager & Key Manager Implementation
 * Zero-trust key lifecycle management and vault orchestration
 */

import type {
  VaultOpenOptions,
  VaultEngine,
  VaultManager,
  EncryptionKey,
  KeyManager,
  AeadCipher,
} from '../contracts/vault.js';
import { VaultEngineImpl } from './vault-engine.js';

export class VaultManagerImpl implements VaultManager {
  private readonly vaults = new Map<string, VaultEngine>();
  private readonly keyManager: KeyManager;

  constructor(keyManager: KeyManager) {
    this.keyManager = keyManager;
  }

  async createVault(vaultId: string, options: VaultOpenOptions): Promise<VaultEngine> {
    if (this.vaults.has(vaultId)) {
      throw new Error(`Vault ${vaultId} already exists`);
    }

    // Validate encryption key format
    this.validateEncryptionKey(options.hexEncryptionKey);

    // Store key in key manager
    await this.keyManager.generateKey(options.cipher);

    const engine = new VaultEngineImpl();
    const result = await engine.open(options);
    if (!result.ok) {
      throw result.error;
    }

    this.vaults.set(vaultId, engine);
    return engine;
  }

  getVault(vaultId: string): VaultEngine | undefined {
    return this.vaults.get(vaultId);
  }

  async deleteVault(vaultId: string): Promise<void> {
    const engine = this.vaults.get(vaultId);
    if (engine) {
      await engine.close();
      this.vaults.delete(vaultId);
      await this.keyManager.revokeKey(vaultId);
    }
  }

  listVaults(): readonly string[] {
    return Array.from(this.vaults.keys());
  }

  private validateEncryptionKey(hexKey: string): void {
    if (!hexKey || hexKey.length !== 64) {
      throw new Error('Encryption key must be 64 hex characters (32 bytes)');
    }
    // Verify it's valid hex
    if (!/^[0-9a-fA-F]{64}$/.test(hexKey)) {
      throw new Error('Encryption key must be valid hexadecimal');
    }
  }
}

export class KeyManagerImpl implements KeyManager {
  private readonly keys = new Map<string, EncryptionKey>();

  async generateKey(cipher: AeadCipher): Promise<EncryptionKey> {
    // Generate cryptographically secure random key
    const keyBytes = new Uint8Array(32);
    crypto.getRandomValues(keyBytes);
    const hexKey = Array.from(keyBytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    const key: EncryptionKey = {
      keyId: `key-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      cipher,
      hexKey,
      createdAt: Date.now(),
    };

    this.keys.set(key.keyId, key);
    return key;
  }

  async rotateKey(vaultId: string, newKey: EncryptionKey): Promise<void> {
    const oldKey = this.getKey(vaultId);
    if (!oldKey) {
      throw new Error(`No key found for vault ${vaultId}`);
    }

    // In real implementation, this would re-encrypt all pages with new key
    // For now, just update the key reference
    this.keys.set(vaultId, { ...newKey, rotatedAt: Date.now() });
  }

  getKey(vaultId: string): EncryptionKey | undefined {
    return this.keys.get(vaultId);
  }

  async revokeKey(vaultId: string): Promise<void> {
    this.keys.delete(vaultId);
  }

  // Utility: derive key from passphrase (for user-provided keys)
  static async deriveKeyFromPassphrase(
    passphrase: string,
    salt: Uint8Array,
    cipher: AeadCipher = 'aes256gcm',
  ): Promise<EncryptionKey> {
    // Use PBKDF2 to derive key from passphrase
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(passphrase),
      'PBKDF2',
      false,
      ['deriveBits'],
    );

    const derivedBits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: new Uint8Array(salt),
        iterations: 100000,
        hash: 'SHA-256',
      },
      keyMaterial,
      256,
    );

    const keyBytes = new Uint8Array(derivedBits);
    const hexKey = Array.from(keyBytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    return {
      keyId: `derived-${Date.now()}`,
      cipher,
      hexKey,
      createdAt: Date.now(),
    };
  }
}
