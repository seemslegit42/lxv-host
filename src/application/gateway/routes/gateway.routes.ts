/**
 * Hono Gateway Routes
 * API routes that wire domain services through application layer
 */

import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

import type { GatewaySecurityEngine } from '../../../domain/gateway/index.js';
import type { CartridgeLifecycleState } from '../../../domain/cartridge/index.js';
import type { CartridgeQueryParams } from '../../cartridge/dtos/cartridge.dtos.js';
import type { GatewayApplicationService } from '../services/gateway-application.service.js';
import type { CartridgeApplicationService } from '../../cartridge/services/cartridge-application.service.js';
import type { VaultApplicationService } from '../../vault/services/vault-application.service.js';
import type { FederationApplicationService } from '../../federation/services/federation-application.service.js';

import {
  createErrorMiddleware,
  createNotFoundMiddleware,
  createRequestIdMiddleware,
} from '../middleware/error-handler.middleware.js';
import {
  createAuthMiddleware,
  createRequireScopesMiddleware,
} from '../middleware/auth.middleware.js';

export interface GatewayRouteConfig {
  engine: GatewaySecurityEngine;
  gatewayService: GatewayApplicationService;
  cartridgeService: CartridgeApplicationService;
  vaultService: VaultApplicationService;
  federationService: FederationApplicationService;
  expectedAudience: string;
}

export function createGatewayRoutes(config: GatewayRouteConfig): Hono {
  const app = new Hono();

  // Global middleware
  app.use('*', createRequestIdMiddleware());
  app.use('*', createErrorMiddleware());
  app.use(
    '*',
    cors({
      origin: ['http://localhost:3000', 'https://app.example.com'],
      credentials: true,
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization', 'X-Trace-ID', 'X-Team-Id'],
    }),
  );
  app.use('*', secureHeaders());

  // Health check (public)
  app.get('/health', async (c) => {
    const gatewayHealth = await config.gatewayService.getConfig();
    return c.json({
      success: true,
      data: {
        status: 'healthy',
        timestamp: new Date().toISOString(),
        version: '1.0.0',
        gateway: gatewayHealth.ok ? 'ok' : 'error',
      },
    });
  });

  // Readiness check (public)
  app.get('/ready', async (c) => {
    // Check all downstream dependencies
    const checks = await Promise.allSettled([
      config.cartridgeService.listCartridges({ page: 1, pageSize: 1 }),
      config.vaultService.listVaults(),
      config.federationService.resolveImportMap(),
    ]);

    const allHealthy = checks.every((r) => r.status === 'fulfilled' && r.value.ok);
    const dependencies = {
      cartridge:
        checks[0].status === 'fulfilled' && checks[0].value.ok
          ? { status: 'healthy' as const }
          : { status: 'unhealthy' as const },
      vault:
        checks[1].status === 'fulfilled' && checks[1].value.ok
          ? { status: 'healthy' as const }
          : { status: 'unhealthy' as const },
      federation:
        checks[2].status === 'fulfilled' && checks[2].value.ok
          ? { status: 'healthy' as const }
          : { status: 'unhealthy' as const },
    };

    const status = allHealthy ? 'healthy' : 'degraded';

    return c.json(
      {
        success: true,
        data: { status, timestamp: new Date().toISOString(), dependencies },
      },
      status === 'healthy' ? 200 : 503,
    );
  });

  // Protected routes - require authentication
  const protectedRoutes = new Hono();
  protectedRoutes.use('*', createAuthMiddleware(config.engine, config.expectedAudience));

  // Cartridge routes
  protectedRoutes.post('/cartridges', async (c) => {
    const body = await c.req.json();
    const result = await config.cartridgeService.provisionCartridge(body);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value }, 201);
  });

  protectedRoutes.get('/cartridges', async (c) => {
    const query = c.req.query();
    const params: CartridgeQueryParams = {
      state: query['state'] as CartridgeLifecycleState | undefined,
      page: query['page'] ? parseInt(query['page'], 10) : undefined,
      pageSize: query['pageSize'] ? parseInt(query['pageSize'], 10) : undefined,
      sortBy: query['sortBy'] as CartridgeQueryParams['sortBy'],
      sortOrder: query['sortOrder'] as 'asc' | 'desc' | undefined,
    };
    const result = await config.cartridgeService.listCartridges(params);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.get('/cartridges/:cartridgeId', async (c) => {
    const cartridgeId = c.req.param('cartridgeId');
    const result = await config.cartridgeService.getCartridge(cartridgeId);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.patch('/cartridges/:cartridgeId', async (c) => {
    const cartridgeId = c.req.param('cartridgeId');
    const body = await c.req.json();
    const result = await config.cartridgeService.updateCartridge({ ...body, cartridgeId });
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.post('/cartridges/:cartridgeId/wake', async (c) => {
    const cartridgeId = c.req.param('cartridgeId');
    const result = await config.cartridgeService.wakeCartridge(cartridgeId);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.post('/cartridges/:cartridgeId/hibernate', async (c) => {
    const body = await c.req.json();
    const result = await config.cartridgeService.hibernateInactiveCartridges(body.cutoffTimestamp);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.delete('/cartridges/:cartridgeId', async (c) => {
    const cartridgeId = c.req.param('cartridgeId');
    const result = await config.cartridgeService.teardownCartridge(cartridgeId);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.get('/cartridges/:cartridgeId/health', async (c) => {
    const cartridgeId = c.req.param('cartridgeId');
    const result = await config.cartridgeService.getCartridgeHealth(cartridgeId);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  // Vault routes
  protectedRoutes.post('/vaults', async (c) => {
    const body = await c.req.json();
    const result = await config.vaultService.createVault(body);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value }, 201);
  });

  protectedRoutes.get('/vaults', async (c) => {
    const result = await config.vaultService.listVaults();
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.post('/vaults/:vaultId/open', async (c) => {
    const vaultId = c.req.param('vaultId');
    const body = await c.req.json();
    const result = await config.vaultService.openVault({ ...body, vaultId });
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.post('/vaults/:vaultId/close', async (c) => {
    const vaultId = c.req.param('vaultId');
    const result = await config.vaultService.closeVault(vaultId);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.post('/vaults/:vaultId/transaction', async (c) => {
    const vaultId = c.req.param('vaultId');
    const body = await c.req.json();
    const result = await config.vaultService.executeTransaction(vaultId, body);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.post('/vaults/:vaultId/query', async (c) => {
    const vaultId = c.req.param('vaultId');
    const body = await c.req.json();
    const result = await config.vaultService.executeQuery(vaultId, body);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.post('/vaults/:vaultId/vectors/search', async (c) => {
    const vaultId = c.req.param('vaultId');
    const body = await c.req.json();
    const result = await config.vaultService.searchVectors(vaultId, body);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.post('/vaults/:vaultId/tables', async (c) => {
    const vaultId = c.req.param('vaultId');
    const body = await c.req.json();
    const result = await config.vaultService.createTable(vaultId, body);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.post('/vaults/:vaultId/migrate', async (c) => {
    const vaultId = c.req.param('vaultId');
    const body = await c.req.json();
    const result = await config.vaultService.migrateVault(vaultId, body);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.get('/vaults/:vaultId/health', async (c) => {
    const vaultId = c.req.param('vaultId');
    const result = await config.vaultService.getVaultHealth(vaultId);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  // Federation routes
  protectedRoutes.post('/federation/remotes', async (c) => {
    const body = await c.req.json();
    const result = await config.federationService.registerRemote(body);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value }, 201);
  });

  protectedRoutes.delete('/federation/remotes/:remoteName', async (c) => {
    const remoteName = c.req.param('remoteName');
    const result = await config.federationService.unregisterRemote(remoteName);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.get('/federation/import-map', async (c) => {
    const result = await config.federationService.resolveImportMap();
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.post('/federation/modules/load', async (c) => {
    const body = await c.req.json();
    const result = await config.federationService.loadModule(body);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.get('/federation/remotes/:remoteName/state', async (c) => {
    const remoteName = c.req.param('remoteName');
    const result = await config.federationService.getMountState(remoteName);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.post('/federation/remotes/:remoteName/unmount', async (c) => {
    const remoteName = c.req.param('remoteName');
    const result = await config.federationService.unmountRemote(remoteName);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.get('/federation/versions/resolve', async (c) => {
    const result = await config.federationService.resolveVersions();
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  // Gateway security routes
  protectedRoutes.post('/gateway/token/validate', async (c) => {
    const body = await c.req.json();
    const result = await config.gatewayService.validateToken(body);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.get('/gateway/metadata', async (c) => {
    const origin = c.req.query('origin');
    if (!origin) {
      return c.json(
        {
          success: false,
          error: {
            code: 'BAD_REQUEST',
            message: 'origin parameter required',
            statusCode: 400,
            timestamp: new Date().toISOString(),
          },
        },
        400,
      );
    }
    const result = await config.gatewayService.getResourceMetadata(origin);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.post('/gateway/rate-limit/check', async (c) => {
    const body = await c.req.json();
    const result = await config.gatewayService.checkRateLimit(body);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.post('/gateway/ssrf/validate', async (c) => {
    const body = await c.req.json();
    const result = await config.gatewayService.validateOutboundUrl(body);
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.get('/gateway/config', async (c) => {
    const result = await config.gatewayService.getConfig();
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  protectedRoutes.patch(
    '/gateway/config',
    createRequireScopesMiddleware(config.engine, ['gateway:admin']),
    async (c) => {
      const body = await c.req.json();
      const result = await config.gatewayService.updateConfig(body);
      if (!result.ok) {
        return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
      }
      return c.json({ success: true, data: result.value });
    },
  );

  protectedRoutes.get('/gateway/jwks', async (c) => {
    const result = await config.gatewayService.getJWKS();
    if (!result.ok) {
      return c.json({ success: false, error: result.error }, result.error.statusCode as ContentfulStatusCode);
    }
    return c.json({ success: true, data: result.value });
  });

  app.route('/', protectedRoutes);
  app.notFound(createNotFoundMiddleware());

  return app;
}
