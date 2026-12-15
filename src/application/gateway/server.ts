/**
 * Hono Gateway Server
 * Initializes all services and starts the HTTP server
 */

import { serve } from '@hono/node-server';
import { Hono } from 'hono';

import { GatewaySecurityEngineImpl, defaultGatewayConfig } from '../../../domain/gateway/index.js';
import {
  InMemoryCartridgeRegistry,
  InMemoryCartridgeStateManager,
  CartridgeSupervisorImpl,
} from '../../../domain/cartridge/index.js';
import { VaultManagerImpl, KeyManagerImpl } from '../../../domain/vault/index.js';
import { FederationOrchestratorImpl } from '../../../domain/federation/index.js';

import { CartridgeApplicationServiceImpl } from '../../cartridge/services/cartridge-application.service.js';
import { VaultApplicationServiceImpl } from '../../vault/services/vault-application.service.js';
import { FederationApplicationServiceImpl } from '../../federation/services/federation-application.service.js';
import { GatewayApplicationServiceImpl } from '../services/gateway-application.service.js';
import { createGatewayRoutes } from '../routes/gateway.routes.js';

export interface GatewayServerConfig {
  port: number;
  expectedAudience: string;
  gatewayConfig?: Partial<typeof defaultGatewayConfig>;
  cartridgeConfig?: {
    maxConcurrentCartridges?: number;
    defaultQuota?: {
      cpuCores: number;
      memoryMegabytes: number;
      buildTimeoutSeconds: number;
      executionTimeoutSeconds: number;
      inactiveThresholdSeconds: number;
    };
  };
}

export class GatewayServer {
  private readonly app: Hono;
  private readonly config: GatewayServerConfig;
  private server: ReturnType<typeof serve> | null = null;

  constructor(config: GatewayServerConfig) {
    this.config = config;
    this.app = this.initializeApp();
  }

  private initializeApp(): Hono {
    const cartridgeRegistry = new InMemoryCartridgeRegistry();
    const cartridgeStateManager = new InMemoryCartridgeStateManager();
    const cartridgeSupervisor = new CartridgeSupervisorImpl(
      cartridgeRegistry,
      cartridgeStateManager,
      this.config.cartridgeConfig,
    );

    const keyManager = new KeyManagerImpl();
    const vaultManager = new VaultManagerImpl(keyManager);

    const federationOrchestrator = new FederationOrchestratorImpl([
      'http://localhost:3000',
      'http://localhost:8080',
    ]);

    const gatewayEngine = new GatewaySecurityEngineImpl(this.config.gatewayConfig);

    const cartridgeService = new CartridgeApplicationServiceImpl(cartridgeSupervisor, cartridgeRegistry);
    const vaultService = new VaultApplicationServiceImpl(vaultManager, keyManager);
    const federationService = new FederationApplicationServiceImpl(federationOrchestrator);
    const gatewayService = new GatewayApplicationServiceImpl(gatewayEngine, defaultGatewayConfig);

    cartridgeSupervisor.start();

    const routes = createGatewayRoutes({
      engine: gatewayEngine,
      gatewayService,
      cartridgeService,
      vaultService,
      federationService,
      expectedAudience: this.config.expectedAudience,
    });

    const root = new Hono();
    root.route('/api/v1', routes);
    return root;
  }

  async start(): Promise<void> {
    this.server = serve({
      fetch: this.app.fetch,
      port: this.config.port,
    });

    console.log(`Gateway server started on port ${this.config.port}`);
  }

  async stop(): Promise<void> {
    if (this.server) {
      this.server.close();
      this.server = null;
      console.log('Gateway server stopped');
    }
  }

  getApp(): Hono {
    return this.app;
  }
}

// Factory function for easy instantiation
export async function createGatewayServer(config: GatewayServerConfig): Promise<GatewayServer> {
  const server = new GatewayServer(config);
  await server.start();
  return server;
}
