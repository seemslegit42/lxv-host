/**
 * Cartridge State Management Service
 * Reactive state management for cartridge lifecycle in Angular shell
 */

import { Injectable, inject, signal, computed, effect } from '@angular/core';
import { ApiClientService } from './api-client.service';

export interface CartridgeDescriptor {
  cartridgeId: string;
  semanticVersion: string;
  internalOrigin: string;
  remoteManifestUri: string;
  integrityHash: string;
  quota: {
    cpuCores: number;
    memoryMegabytes: number;
    buildTimeoutSeconds: number;
    executionTimeoutSeconds: number;
    inactiveThresholdSeconds: number;
  };
}

export interface CartridgeHealthReport {
  cartridgeId: string;
  state: 'provisioning' | 'ready' | 'hibernated' | 'degraded' | 'terminated';
  latencyMs: number;
  lastActiveMs: number;
  resourceUsage: {
    cpuPercent: number;
    memoryMegabytes: number;
  };
}

export interface CartridgeDetail {
  descriptor: CartridgeDescriptor;
  health: CartridgeHealthReport;
  state: CartridgeHealthReport['state'];
  lastActive: number;
}

export interface CartridgeListState {
  cartridges: readonly CartridgeDescriptor[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
  loading: boolean;
  error: string | null;
}

@Injectable({ providedIn: 'root' })
export class CartridgeStateService {
  private readonly api = inject(ApiClientService);

  // Signals for reactive state
  private readonly _cartridges = signal<readonly CartridgeDescriptor[]>([]);
  private readonly _pagination = signal({
    page: 1,
    pageSize: 20,
    totalItems: 0,
    totalPages: 0,
  });
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);
  private readonly _selectedCartridge = signal<CartridgeDetail | null>(null);
  private readonly _healthReports = signal<Map<string, CartridgeHealthReport>>(new Map());

  // Public computed signals
  readonly cartridges = computed(() => this._cartridges());
  readonly pagination = computed(() => this._pagination());
  readonly loading = computed(() => this._loading());
  readonly error = computed(() => this._error());
  readonly selectedCartridge = computed(() => this._selectedCartridge());
  readonly healthReports = computed(() => this._healthReports());

  // Computed filters
  readonly readyCartridges = computed(() =>
    this._cartridges().filter((c) => this.getCartridgeState(c.cartridgeId) === 'ready'),
  );

  readonly hibernatedCartridges = computed(() =>
    this._cartridges().filter((c) => this.getCartridgeState(c.cartridgeId) === 'hibernated'),
  );

  readonly totalCartridges = computed(() => this._pagination().totalItems);
  readonly readyCount = computed(() => this.readyCartridges().length);
  readonly hibernatedCount = computed(() => this.hibernatedCartridges().length);

  async loadCartridges(params?: { state?: string; page?: number; pageSize?: number }): Promise<void> {
    this._loading.set(true);
    this._error.set(null);

    try {
      const response = await this.api.cartridges
        .list<CartridgeDescriptor>({
          state: params?.state,
          page: params?.page,
          pageSize: params?.pageSize,
        })
        .toPromise();

      if (response?.success && response.data) {
        this._cartridges.set(response.data.data);
        this._pagination.set(response.data.pagination);
      } else {
        throw new Error(response?.error?.message ?? 'Failed to load cartridges');
      }
    } catch (error) {
      this._error.set(error instanceof Error ? error.message : 'Failed to load cartridges');
    } finally {
      this._loading.set(false);
    }
  }

  async loadCartridgeDetail(cartridgeId: string): Promise<void> {
    try {
      const response = await this.api.cartridges.get<CartridgeDetail>(cartridgeId).toPromise();
      if (response?.success && response.data) {
        this._selectedCartridge.set(response.data);
        await this.loadHealth(cartridgeId);
      }
    } catch (error) {
      console.error('Failed to load cartridge detail:', error);
    }
  }

  async loadHealth(cartridgeId: string): Promise<void> {
    try {
      const response = await this.api.cartridges.health<CartridgeHealthReport>(cartridgeId).toPromise();
      if (response?.success && response.data) {
        const healthMap = new Map(this._healthReports());
        healthMap.set(cartridgeId, response.data);
        this._healthReports.set(healthMap);
      }
    } catch (error) {
      console.error('Failed to load health:', error);
    }
  }

  async provisionCartridge(data: Record<string, unknown>): Promise<string | null> {
    try {
      const response = await this.api.cartridges.provision(data).toPromise();
      if (response?.success && response.data) {
        await this.loadCartridges(); // Refresh list
        return response.data.cartridgeId;
      }
      return null;
    } catch (error) {
      console.error('Failed to provision cartridge:', error);
      return null;
    }
  }

  async wakeCartridge(cartridgeId: string): Promise<boolean> {
    try {
      const response = await this.api.cartridges.wake(cartridgeId).toPromise();
      if (response?.success) {
        await this.loadHealth(cartridgeId);
        await this.loadCartridges(); // Refresh list
        return true;
      }
      return false;
    } catch (error) {
      console.error('Failed to wake cartridge:', error);
      return false;
    }
  }

  async hibernateInactive(cutoffTimestamp: number): Promise<number> {
    try {
      const response = await this.api.cartridges.hibernate(cutoffTimestamp).toPromise();
      if (response?.success && response.data) {
        await this.loadCartridges(); // Refresh list
        return response.data.hibernatedCartridgeIds.length;
      }
      return 0;
    } catch (error) {
      console.error('Failed to hibernate inactive:', error);
      return 0;
    }
  }

  async teardownCartridge(cartridgeId: string): Promise<boolean> {
    try {
      const response = await this.api.cartridges.teardown(cartridgeId).toPromise();
      if (response?.success) {
        await this.loadCartridges(); // Refresh list
        this._selectedCartridge.set(null);
        return true;
      }
      return false;
    } catch (error) {
      console.error('Failed to teardown cartridge:', error);
      return false;
    }
  }

  selectCartridge(cartridge: CartridgeDetail | null): void {
    this._selectedCartridge.set(cartridge);
  }

  clearSelection(): void {
    this._selectedCartridge.set(null);
  }

  getCartridgeState(
    cartridgeId: string,
  ): 'provisioning' | 'ready' | 'hibernated' | 'degraded' | 'terminated' {
    const health = this._healthReports().get(cartridgeId);
    return health?.state ?? 'terminated';
  }

  getCartridgeHealth(cartridgeId: string): CartridgeHealthReport | undefined {
    return this._healthReports().get(cartridgeId);
  }

  // Auto-refresh effect
  constructor() {
    effect(() => {
      // Auto-refresh every 30 seconds when there are cartridges
      if (this._cartridges().length > 0) {
        setTimeout(() => {
          this.loadCartridges();
        }, 30000);
      }
    });
  }
}
