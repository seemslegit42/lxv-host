/**
 * Native Federation Event Registry Service
 * Implements window.__NF_REGISTRY__ for race-free cross-MFE communication
 * Per Native Federation v4 Event Registry specification
 */

import { Injectable } from '@angular/core';

export type NFEventType = string;

export type NFEventPayload = unknown;

export type NFEventCallback = (payload: NFEventPayload) => void | Promise<void>;

export type NFEventSubscription = Readonly<{
  readonly remoteName: string;
  readonly eventType: NFEventType;
  readonly callback: NFEventCallback;
}>;

export type NFRemoteRegistration = Readonly<{
  readonly name: string;
  readonly eventChannels: readonly NFEventType[];
  readonly exposedModules: readonly string[];
}>;

export type NFRegistryEvent =
  | { readonly type: 'remote:registered'; readonly remote: NFRemoteRegistration }
  | { readonly type: 'remote:unregistered'; readonly remoteName: string }
  | {
      readonly type: 'event:published';
      readonly remoteName: string;
      readonly eventType: NFEventType;
      readonly payload: NFEventPayload;
    }
  | { readonly type: 'event:subscribed'; readonly remoteName: string; readonly eventType: NFEventType }
  | { readonly type: 'event:unsubscribed'; readonly remoteName: string; readonly eventType: NFEventType };

export type NFEventRegistry = Readonly<{
  readonly registerRemote: (registration: NFRemoteRegistration) => Promise<void>;
  readonly unregisterRemote: (remoteName: string) => Promise<void>;
  readonly subscribe: (
    remoteName: string,
    eventType: NFEventType,
    callback: NFEventCallback,
  ) => Promise<() => void>;
  readonly publish: (remoteName: string, eventType: NFEventType, payload: NFEventPayload) => Promise<void>;
  readonly getRemote: (remoteName: string) => NFRemoteRegistration | undefined;
  readonly listRemotes: () => readonly NFRemoteRegistration[];
  readonly onEvent: (callback: (event: NFRegistryEvent) => void) => () => void;
}>;

@Injectable({ providedIn: 'root' })
export class NFEventRegistryService implements NFEventRegistry {
  private readonly remotes = new Map<string, NFRemoteRegistration>();
  private readonly subscriptions = new Map<string, Map<NFEventType, Set<NFEventCallback>>>();
  private readonly eventListeners = new Set<(event: NFRegistryEvent) => void>();
  private readonly initializationPromises = new Map<
    string,
    { promise: Promise<void>; resolve: () => void }
  >();
  private readonly registryKey = '__NF_REGISTRY__';

  constructor() {
    this.exposeGlobalRegistry();
  }

  /**
   * Expose the registry globally on window object
   * This allows cross-MFE communication without direct imports
   */
  private exposeGlobalRegistry(): void {
    if (typeof window !== 'undefined') {
      const globalRegistry = {
        registerRemote: this.registerRemote.bind(this),
        unregisterRemote: this.unregisterRemote.bind(this),
        subscribe: this.subscribe.bind(this),
        publish: this.publish.bind(this),
        getRemote: this.getRemote.bind(this),
        listRemotes: this.listRemotes.bind(this),
        onEvent: this.onEvent.bind(this),
      };

      (window as unknown as Record<string, unknown>)[this.registryKey] = globalRegistry;

      Object.defineProperty(window, '__NF_REGISTRY_READONLY__', {
        get: () => ({
          remotes: this.listRemotes(),
          subscriptionCount: this.getTotalSubscriptionCount(),
        }),
        enumerable: true,
        configurable: true,
      });
    }
  }

  /**
   * Register a remote with its event channels
   */
  async registerRemote(registration: NFRemoteRegistration): Promise<void> {
    const { name, eventChannels, exposedModules } = registration;

    // Check if already registered
    if (this.remotes.has(name)) {
      // Update existing registration
      const existing = this.remotes.get(name)!;
      if (
        JSON.stringify(existing.eventChannels) !== JSON.stringify(eventChannels) ||
        JSON.stringify(existing.exposedModules) !== JSON.stringify(exposedModules)
      ) {
        this.remotes.set(name, { name, eventChannels, exposedModules });
        this.emit({ type: 'remote:registered', remote: { name, eventChannels, exposedModules } });
      }
      return;
    }

    // Create subscription maps for this remote
    const channelMap = new Map<NFEventType, Set<NFEventCallback>>();
    for (const channel of eventChannels) {
      channelMap.set(channel, new Set());
    }
    this.subscriptions.set(name, channelMap);

    this.remotes.set(name, { name, eventChannels, exposedModules });
    this.resolveInitialization(name);
    this.emit({ type: 'remote:registered', remote: { name, eventChannels, exposedModules } });
  }

  /**
   * Unregister a remote
   */
  async unregisterRemote(remoteName: string): Promise<void> {
    const remote = this.remotes.get(remoteName);
    if (!remote) {
      return;
    }

    // Clean up subscriptions
    const channels = this.subscriptions.get(remoteName);
    if (channels) {
      for (const [, callbacks] of channels) {
        callbacks.clear();
      }
      this.subscriptions.delete(remoteName);
    }

    // Remove registration
    this.remotes.delete(remoteName);
    this.initializationPromises.delete(remoteName);

    this.emit({ type: 'remote:unregistered', remoteName });
  }

  /**
   * Subscribe to events from a remote
   * Returns an unsubscribe function
   */
  async subscribe(
    remoteName: string,
    eventType: NFEventType,
    callback: NFEventCallback,
  ): Promise<() => void> {
    // Wait for remote to be registered if not yet available
    await this.waitForRemote(remoteName);

    const channels = this.subscriptions.get(remoteName);
    if (!channels) {
      throw new Error(`Remote ${remoteName} not registered`);
    }

    let channelCallbacks = channels.get(eventType);
    if (!channelCallbacks) {
      channelCallbacks = new Set();
      channels.set(eventType, channelCallbacks);
    }

    channelCallbacks.add(callback);

    this.emit({ type: 'event:subscribed', remoteName, eventType });

    // Return unsubscribe function
    return () => {
      channelCallbacks.delete(callback);
      this.emit({ type: 'event:unsubscribed', remoteName, eventType });
    };
  }

  /**
   * Publish an event to a remote's subscribers
   */
  async publish(remoteName: string, eventType: NFEventType, payload: unknown): Promise<void> {
    const channels = this.subscriptions.get(remoteName);
    if (!channels) {
      // Remote not registered, silently ignore or queue for later
      console.warn(`[NF Registry] Publish to unregistered remote: ${remoteName}`);
      return;
    }

    const callbacks = channels.get(eventType);
    if (!callbacks || callbacks.size === 0) {
      return; // No subscribers
    }

    // Execute all callbacks
    const promises = Array.from(callbacks).map(async (callback) => {
      try {
        await callback(payload);
      } catch (error) {
        console.error(`[NF Registry] Callback error for ${remoteName}:${eventType}`, error);
      }
    });

    await Promise.allSettled(promises);

    this.emit({ type: 'event:published', remoteName, eventType, payload });
  }

  /**
   * Get a remote's registration info
   */
  getRemote(remoteName: string): NFRemoteRegistration | undefined {
    return this.remotes.get(remoteName);
  }

  /**
   * List all registered remotes
   */
  listRemotes(): readonly NFRemoteRegistration[] {
    return Array.from(this.remotes.values());
  }

  /**
   * Subscribe to registry events
   */
  onEvent(callback: (event: NFRegistryEvent) => void): () => void {
    this.eventListeners.add(callback);
    return () => this.eventListeners.delete(callback);
  }

  /**
   * Wait for a remote to be registered
   * Returns a promise that resolves when the remote is registered
   */
  async waitForRemote(remoteName: string, timeoutMs = 30000): Promise<void> {
    if (this.remotes.has(remoteName)) {
      return;
    }

    const initEntry = this.initializationPromises.get(remoteName);
    if (initEntry) {
      await Promise.race([
        initEntry.promise,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`Timeout waiting for remote ${remoteName}`)), timeoutMs),
        ),
      ]);
    } else {
      // Wait for registration via event listener
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(
          () => reject(new Error(`Timeout waiting for remote ${remoteName}`)),
          timeoutMs,
        );
        const unsubscribe = this.onEvent((event) => {
          if (event.type === 'remote:registered' && event.remote.name === remoteName) {
            clearTimeout(timeout);
            unsubscribe();
            resolve();
          }
        });
      });
    }
  }

  /**
   * Get total subscription count for debugging
   */
  getTotalSubscriptionCount(): number {
    let count = 0;
    for (const channels of this.subscriptions.values()) {
      for (const callbacks of channels.values()) {
        count += callbacks.size;
      }
    }
    return count;
  }

  /**
   * Emit registry event to all listeners
   */
  private emit(event: NFRegistryEvent): void {
    for (const listener of this.eventListeners) {
      try {
        listener(event);
      } catch (error) {
        console.error('[NF Registry] Event listener error:', error);
      }
    }
  }

  /**
   * Get or create initialization promise for a remote
   */
  getInitializationPromise(remoteName: string): Promise<void> {
    let entry = this.initializationPromises.get(remoteName);
    if (!entry) {
      let resolveFn!: () => void;
      const promise = new Promise<void>((resolve) => {
        resolveFn = resolve;
      });
      entry = { promise, resolve: resolveFn };
      this.initializationPromises.set(remoteName, entry);
    }
    return entry.promise;
  }

  /**
   * Resolve initialization promise for a remote
   */
  resolveInitialization(remoteName: string): void {
    const entry = this.initializationPromises.get(remoteName);
    if (entry) {
      entry.resolve();
    }
    this.initializationPromises.delete(remoteName);
  }

  /**
   * Check if a remote is registered
   */
  hasRemote(remoteName: string): boolean {
    return this.remotes.has(remoteName);
  }

  /**
   * Get all event types for a remote
   */
  getEventTypes(remoteName: string): readonly NFEventType[] {
    const channels = this.subscriptions.get(remoteName);
    if (!channels) return [];
    return Array.from(channels.keys());
  }

  /**
   * Get subscriber count for a specific event on a remote
   */
  getSubscriberCount(remoteName: string, eventType: NFEventType): number {
    const channels = this.subscriptions.get(remoteName);
    if (!channels) return 0;
    const callbacks = channels.get(eventType);
    return callbacks?.size ?? 0;
  }
}
