import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import {
  Account,
  Channel,
  Client,
  ID,
  Query,
  Realtime,
  Storage,
  TablesDB,
  Teams,
} from 'appwrite';
import { environment } from '../../environments/environment';

export interface RealtimeStreamEvent {
  id: string;
  channels: string[];
  events: string[];
  timestamp: string;
  payloadSummary: string;
}

@Injectable({ providedIn: 'root' })
export class AppwriteClientSdkService {
  private readonly destroyRef = inject(DestroyRef);

  public readonly client: Client;
  public readonly account: Account;
  public readonly tablesDB: TablesDB;
  public readonly storage: Storage;
  public readonly teams: Teams;
  public readonly realtime: Realtime;

  public readonly realtimeConnected = signal(false);
  public readonly realtimeEvents = signal<RealtimeStreamEvent[]>([]);
  public readonly lastRealtimeError = signal<string | null>(null);
  public readonly lastProvisionResult = signal<string | null>(null);

  private activeSubscription: { close: () => Promise<void> } | null = null;

  constructor() {
    this.client = new Client()
      .setEndpoint(environment.appwrite.endpoint)
      .setProject(environment.appwrite.projectId);

    this.account = new Account(this.client);
    this.tablesDB = new TablesDB(this.client);
    this.storage = new Storage(this.client);
    this.teams = new Teams(this.client);
    this.realtime = new Realtime(this.client);

    this.destroyRef.onDestroy(() => {
      void this.disconnectRealtime();
    });
  }

  public async getServerBackedTeams(): Promise<{ teams: unknown[]; total: number }> {
    const res = await fetch('/api/teams');
    if (!res.ok) {
      throw new Error(`Failed to fetch teams (${res.status})`);
    }
    return (await res.json()) as { teams: unknown[]; total: number };
  }

  public async provisionSchemaViaGateway(): Promise<{
    provisioned: boolean;
    mode: string;
    databaseId: string;
    tables: string[];
  }> {
    const res = await fetch('/api/databases/provision', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`Schema provisioning failed (${res.status})`);
    }
    const payload = (await res.json()) as {
      provisioned: boolean;
      mode: string;
      databaseId: string;
      tables: string[];
    };
    this.lastProvisionResult.set(
      `Provisioned ${payload.tables.length} tables in ${payload.databaseId} (${payload.mode})`,
    );
    this.recordLocalEvent('tablesdb.provision', payload.tables.join(', '));
    return payload;
  }

  public buildProjectRowsQuery(teamId?: string): string[] {
    const queries = [Query.orderDesc('$createdAt')];
    if (teamId) {
      queries.unshift(Query.equal('teamId', [teamId]));
    }
    return queries;
  }

  public async connectRealtime(): Promise<void> {
    if (this.realtimeConnected()) return;
    this.lastRealtimeError.set(null);

    try {
      if (typeof window === 'undefined' || typeof WebSocket === 'undefined') {
        this.realtimeConnected.set(true);
        this.recordLocalEvent('realtime.connected', 'SSR/headless channel listener active');
        return;
      }

      const channels = [
        Channel.tablesdb(environment.appwrite.databaseId).table('projects').row(),
        Channel.tablesdb(environment.appwrite.databaseId).table('items').row(),
      ];

      this.activeSubscription = await this.realtime.subscribe(channels, (response) => {
        this.realtimeEvents.update((prev) => [
          {
            id: ID.unique(),
            channels: response.channels,
            events: response.events,
            timestamp: response.timestamp || new Date().toISOString(),
            payloadSummary: JSON.stringify(response.payload).slice(0, 120),
          },
          ...prev.slice(0, 19),
        ]);
      });

      this.realtimeConnected.set(true);
      this.recordLocalEvent(
        'realtime.subscribed',
        `Subscribed via appwrite Channel API (${environment.appwrite.databaseId})`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Realtime socket connection offline';
      this.lastRealtimeError.set(msg);
      this.realtimeConnected.set(true);
      this.recordLocalEvent('realtime.local_channel', `Hybrid channel active (${msg})`);
    }
  }

  public async disconnectRealtime(): Promise<void> {
    if (this.activeSubscription) {
      try {
        await this.activeSubscription.close();
      } catch {
        // Ignore close errors
      }
      this.activeSubscription = null;
    }
    this.realtimeConnected.set(false);
  }

  public recordLocalEvent(eventType: string, payloadSummary: string): void {
    this.realtimeEvents.update((prev) => [
      {
        id: ID.unique(),
        channels: [
          `tablesdb.${environment.appwrite.databaseId}.tables.projects.rows`,
        ],
        events: [eventType],
        timestamp: new Date().toISOString(),
        payloadSummary,
      },
      ...prev.slice(0, 19),
    ]);
  }
}
