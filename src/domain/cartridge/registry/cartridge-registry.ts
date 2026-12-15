/**
 * Cartridge Registry Implementation
 * In-memory O(1) lookup index for cartridge descriptors
 */

import type {
  CartridgeDescriptor,
  CartridgeLifecycleState,
  CartridgeRegistry,
} from '../contracts/cartridge-manifest.js';

export class InMemoryCartridgeRegistry implements CartridgeRegistry {
  private readonly index = new Map<string, CartridgeDescriptor>();
  private readonly stateIndex = new Map<CartridgeLifecycleState, Set<string>>();

  constructor() {
    // Initialize state index
    const states: CartridgeLifecycleState[] = [
      'provisioning',
      'ready',
      'hibernated',
      'degraded',
      'terminated',
    ];
    for (const state of states) {
      this.stateIndex.set(state, new Set());
    }
  }

  register(descriptor: CartridgeDescriptor): void {
    const existing = this.index.get(descriptor.cartridgeId);
    if (existing) {
      this.removeFromStateIndex(existing);
    }
    this.index.set(descriptor.cartridgeId, descriptor);
    this.addToStateIndex(descriptor);
  }

  unregister(cartridgeId: string): void {
    const descriptor = this.index.get(cartridgeId);
    if (descriptor) {
      this.removeFromStateIndex(descriptor);
      this.index.delete(cartridgeId);
    }
  }

  get(cartridgeId: string): CartridgeDescriptor | undefined {
    return this.index.get(cartridgeId);
  }

  getAll(): readonly CartridgeDescriptor[] {
    return Array.from(this.index.values());
  }

  getByState(state: CartridgeLifecycleState): readonly CartridgeDescriptor[] {
    const ids = this.stateIndex.get(state);
    if (!ids) return [];
    const results: CartridgeDescriptor[] = [];
    for (const id of ids) {
      const descriptor = this.index.get(id);
      if (descriptor) results.push(descriptor);
    }
    return results;
  }

  private addToStateIndex(descriptor: CartridgeDescriptor): void {
    const state = this.inferState(descriptor);
    const set = this.stateIndex.get(state);
    if (set) {
      set.add(descriptor.cartridgeId);
    }
  }

  private removeFromStateIndex(descriptor: CartridgeDescriptor): void {
    const state = this.inferState(descriptor);
    const set = this.stateIndex.get(state);
    if (set) {
      set.delete(descriptor.cartridgeId);
    }
  }

  private inferState(descriptor: CartridgeDescriptor): CartridgeLifecycleState {
    // State inference based on descriptor properties
    // Default to 'provisioning' for newly registered cartridges
    return descriptor.cartridgeId ? 'provisioning' : 'provisioning';
  }
}

/**
 * Cartridge state manager - tracks runtime state transitions
 */
export interface CartridgeStateManager {
  getState(cartridgeId: string): CartridgeLifecycleState | undefined;
  setState(cartridgeId: string, state: CartridgeLifecycleState): void;
  getLastActive(cartridgeId: string): number | undefined;
  updateLastActive(cartridgeId: string, timestamp: number): void;
}

export class InMemoryCartridgeStateManager implements CartridgeStateManager {
  private readonly states = new Map<string, CartridgeLifecycleState>();
  private readonly lastActive = new Map<string, number>();

  getState(cartridgeId: string): CartridgeLifecycleState | undefined {
    return this.states.get(cartridgeId);
  }

  setState(cartridgeId: string, state: CartridgeLifecycleState): void {
    this.states.set(cartridgeId, state);
  }

  getLastActive(cartridgeId: string): number | undefined {
    return this.lastActive.get(cartridgeId);
  }

  updateLastActive(cartridgeId: string, timestamp: number): void {
    this.lastActive.set(cartridgeId, timestamp);
  }
}
