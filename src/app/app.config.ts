import {
  ApplicationConfig,
  ErrorHandler,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter } from '@angular/router';

import { routes } from './app.routes';
import { BunFederationSSRService } from './services/bun-federation-ssr.service';
import { DependencyPoolManager } from './services/dependency-pool-manager.service';
import { GenOfficeEventBusService } from './services/genoffice-event-bus.service';
import { NativeFederationService } from './services/native-federation.service';
import { NFEventRegistryService } from './services/nf-event-registry.service';
import {
  SentryErrorTrackingService,
  SentryGlobalErrorHandler,
} from './services/sentry-error-tracking.service';
import { SRIValidatorService } from './services/sri-validator.service';
import { VersionResolverService } from './services/version-resolver.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useClass: SentryGlobalErrorHandler },
    provideRouter(routes),
    // Federation services
    NativeFederationService,
    BunFederationSSRService,
    NFEventRegistryService,
    SRIValidatorService,
    VersionResolverService,
    DependencyPoolManager,
    // GenOffice cross-application event bus
    GenOfficeEventBusService,
    // Initialize federation on app startup
    provideAppInitializer(async (): Promise<unknown> => {
      const federationService = inject(NativeFederationService);
      const bunSSR = inject(BunFederationSSRService);
      await federationService.refreshManifest();
      // Initialize Bun SSR if on server (but not during prerendering)
      if (typeof window === 'undefined' && typeof document === 'undefined') {
        try {
          await bunSSR.initialize({
            remotes: [
              {
                name: 'remote-analytics',
                version: 'v1.2.0',
                url: 'http://localhost:3001/remoteEntry.json',
                integrity: '',
                exposedModules: { './Component': './Component' },
                sharedDependencies: {},
              },
              {
                name: 'remote-copilot',
                version: 'v2.0.0',
                url: 'http://localhost:3002/remoteEntry.json',
                integrity: '',
                exposedModules: { './Component': './Component' },
                sharedDependencies: {},
              },
              {
                name: 'remote-wopi-editor',
                version: 'v2026.1',
                url: 'http://localhost:3003/remoteEntry.json',
                integrity: '',
                exposedModules: { './Component': './Component' },
                sharedDependencies: {},
              },
              {
                name: 'remote-genoffice-shell',
                version: '0.1.0',
                url: '/api/genoffice/remoteEntry.json',
                integrity: '',
                exposedModules: {
                  './Shell': './Shell',
                  './Apps/Docs': './Apps/Docs',
                  './Apps/Sheets': './Apps/Sheets',
                  './Apps/Slides': './Apps/Slides',
                  './Apps/Pdf': './Apps/Pdf',
                  './Apps/Markdown': './Apps/Markdown',
                  './Apps/Html': './Apps/Html',
                  './Apps/Whiteboard': './Apps/Whiteboard',
                },
                sharedDependencies: {},
              },
            ],
            sharedDependencies: {
              '@angular/core': { version: '22.2.0', singleton: true },
              '@angular/common': { version: '22.2.0', singleton: true },
              '@angular/router': { version: '22.2.0', singleton: true },
              rxjs: { version: '7.8.0', singleton: true },
            },
            trustedOrigins: [
              'http://localhost:3000',
              'http://localhost:3001',
              'http://localhost:3002',
              'http://localhost:3003',
              'http://localhost:4201',
              'http://localhost:8080',
            ],
            sriValidation: true,
          });
        } catch (error) {
          // Ignore initialization errors during prerendering or if service unavailable
          console.warn('[Bun SSR] Initialization skipped:', (error as Error).message);
        }
      }
      return undefined;
    }),
    provideAppInitializer(async (): Promise<unknown> => {
      const federationService = inject(NativeFederationService);
      await federationService.refreshManifest();
      return undefined;
    }),
    provideAppInitializer((): void => {
      const errorTracking = inject(SentryErrorTrackingService);
      void errorTracking.initialize();
    }),
  ],
};
