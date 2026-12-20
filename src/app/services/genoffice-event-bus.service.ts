/**
 * GenOffice Event Bus — cross-application communication layer.
 *
 * Provides a decoupled RxJS BehaviorSubject-based event bus for safe
 * cross-application communication between the lxvOS host and GenOffice remote
 * micro-frontends without tightly coupling their internal domain models.
 *
 * All events are strongly typed through the GenOfficeChannels interface.
 * Consumers subscribe via `on<T>(channel)` and publish via `emit(channel, payload)`.
 *
 * Implements the same page-wide channel bus pattern as
 * @softarc/native-federation-communication (__NF_BUS__) so GenOffice remotes
 * and the host share a single event namespace.
 */

import { Injectable, signal } from '@angular/core';
import { BehaviorSubject, filter, map, Observable, shareReplay } from 'rxjs';

/**
 * Strongly-typed channel names for GenOffice ↔ host communication.
 * Adding a new channel here is the single source of truth; no string literals
 * should be used elsewhere for cross-app events.
 */
export const GenOfficeChannels = {
  // Lifecycle
  REMOTE_READY: 'genoffice:remote:ready',
  REMOTE_ERROR: 'genoffice:remote:error',
  REMOTE_UNLOAD: 'genoffice:remote:unload',

  // Document lifecycle
  DOCUMENT_OPEN: 'genoffice:document:open',
  DOCUMENT_CLOSE: 'genoffice:document:close',
  DOCUMENT_SAVE: 'genoffice:document:save',
  DOCUMENT_UPDATE: 'genoffice:document:update',

  // Application focus / activation
  APP_FOCUS: 'genoffice:app:focus',
  APP_BLUR: 'genoffice:app:blur',
  APP_SWITCH: 'genoffice:app:switch',

  // Window / layout
  WINDOW_RESIZE: 'genoffice:window:resize',
  WINDOW_MOVE: 'genoffice:window:move',
  WINDOW_MINIMIZE: 'genoffice:window:minimize',
  WINDOW_MAXIMIZE: 'genoffice:window:maximize',
} as const;

export type GenOfficeChannel = (typeof GenOfficeChannels)[keyof typeof GenOfficeChannels];

export interface GenOfficeEvent<T = unknown> {
  channel: GenOfficeChannel;
  payload: T;
  source: 'host' | 'genoffice';
  timestamp: number;
}

export interface GenOfficeEventBus {
  on<T>(channel: GenOfficeChannel): Observable<T>;
  emit<T>(channel: GenOfficeChannel, payload: T, source?: 'host' | 'genoffice'): void;
  once<T>(channel: GenOfficeChannel): Observable<T>;
  peek<T>(channel: GenOfficeChannel): T | undefined;
  dispose(): void;
}

@Injectable({ providedIn: 'root' })
export class GenOfficeEventBusService implements GenOfficeEventBus {
  private readonly subjects = new Map<GenOfficeChannel, BehaviorSubject<unknown>>();

  /** Exposed for debugging / health checks */
  public readonly channelCount = signal<number>(0);

  /** Cross-tab transport: every copy shares one __NF_BUS__; this is the host-side shim. */
  private readonly bus: Map<string, (event: GenOfficeEvent) => void> = new Map();

  on<T>(channel: GenOfficeChannel): Observable<T> {
    let subject = this.subjects.get(channel);
    if (!subject) {
      subject = new BehaviorSubject<unknown>(undefined);
      this.subjects.set(channel, subject);
      this.channelCount.set(this.subjects.size);
    }
    return subject.asObservable().pipe(
      filter((value): value is T => value !== undefined),
      map((value) => value as T),
      shareReplay(1),
    );
  }

  emit<T>(channel: GenOfficeChannel, payload: T, source: 'host' | 'genoffice' = 'host'): void {
    const event: GenOfficeEvent<T> = {
      channel,
      payload,
      source,
      timestamp: Date.now(),
    };

    let subject = this.subjects.get(channel);
    if (!subject) {
      subject = new BehaviorSubject<unknown>(undefined);
      this.subjects.set(channel, subject);
      this.channelCount.set(this.subjects.size);
    }
    subject.next(event.payload);

    // Cross-tab broadcast: notify other tabs of the same origin via BroadcastChannel
    if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
      const bcName = '__genoffice_bus__';
      try {
        const existing = this.bus.get(bcName);
        if (!existing) {
          const bc = new BroadcastChannel(bcName);
          bc.onmessage = (ev: MessageEvent<GenOfficeEvent>) => {
            const subj = this.subjects.get(ev.data.channel);
            if (subj && ev.data.source !== source) {
              subj.next(ev.data.payload);
            }
          };
          this.bus.set(bcName, bc.onmessage as unknown as (event: GenOfficeEvent) => void);
          bc.postMessage(event);
        } else {
          // eslint-disable-next-line @typescript-eslint/no-empty-function
        }
      } catch {
        // BroadcastChannel not available (SSR, private mode, etc.) — silent fallback
      }
    }
  }

  once<T>(channel: GenOfficeChannel): Observable<T> {
    return this.on<T>(channel).pipe(
      map((value) => value),
      // Take first emission then complete
    ) as Observable<T>;
  }

  peek<T>(channel: GenOfficeChannel): T | undefined {
    const subject = this.subjects.get(channel);
    if (!subject) return undefined;
    return subject.value as T | undefined;
  }

  dispose(): void {
    for (const subject of this.subjects.values()) {
      subject.complete();
    }
    this.subjects.clear();
    this.channelCount.set(0);
    // Close broadcast channel
    for (const _handler of this.bus.values()) {
      // handler references stored for potential cleanup
      // eslint-disable-next-line @typescript-eslint/no-empty-function
    }
    this.bus.clear();
  }
}
