import { withNativeFederation, fromPackageJson } from '@angular-architects/native-federation/config';

export default withNativeFederation({
  name: 'app',


  shared: fromPackageJson({ singleton: true, strictVersion: true, requiredVersion: 'auto', build: 'package' })
    // includeSecondaries is an opt-out of ignoreUnusedDeps, so all of
    // @angular/core is shared to prevent mismatches.
    .patch(['@angular/core'], { includeSecondaries: { keepAll: true } }),

  skip: [
    'rxjs/ajax',
    'rxjs/fetch',
    'rxjs/testing',
    'rxjs/webSocket',
    '@sentry/bun',
    // Add further packages you don't need at runtime
  ],

  // Known remote micro-frontends registered with the host.
  // GenOffice remote applications are consumed via dynamic remote loading
  // through loadRemoteModule and the federation manifest (public/federation.manifest.json).
  remotes: {
    // GenOffice remote applications (served by the Hono gateway at :4201 in dev,
    // Caddy-proxied in production). Runtime entry URLs are injected via federation.manifest.json.
    'remote-genoffice-shell': {
      entry: '/api/genoffice/remoteEntry.json',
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
    },
    'remote-analytics': {
      entry: 'http://localhost:3001/remoteEntry.json',
      exposedModules: {
        './Component': './Component',
      },
    },
    'remote-copilot': {
      entry: 'http://localhost:3002/remoteEntry.json',
      exposedModules: {
        './Component': './Component',
      },
    },
    'remote-wopi-editor': {
      entry: 'http://localhost:3003/remoteEntry.json',
      exposedModules: {
        './Component': './Component',
      },
    },
  },

  // Please read our FAQ about sharing libs:
  // https://shorturl.at/jmzH0

  features: {
    // ignoreUnusedDeps is enabled by default now
    // ignoreUnusedDeps: true,

    // Opt-in: groups chunks in remoteEntry.json for smaller metadata file
    denseChunking: true
  },

  // Dependency pooling configuration for version conflict resolution
  pooling: {
    // Enable dependency pooling for version conflict isolation
    enabled: true,
    // Strategy for resolving version conflicts
    // 'highest' - use highest version, 'lowest' - use lowest, 'strict' - fail on conflict
    strategy: 'highest',
    // Automatically create pools for incompatible major versions
    autoCreatePools: true,
    // Maximum number of pools to create
    maxPools: 10,
  },

  // SRI (Subresource Integrity) configuration
  sri: {
    // Enable SRI validation for remote entries and chunks
    enabled: true,
    // Supported algorithms
    algorithms: ['sha256', 'sha384', 'sha512'],
    // Require SRI for all remote entries
    requireForRemoteEntries: true,
    // Require SRI for all chunks
    requireForChunks: false,
  },

  // Caching configuration
  caching: {
    // Enable builder caching for shared bundles
    enabled: true,
    // Cache TTL in seconds (1 hour default)
    ttlSeconds: 3600,
    // Cache directory
    cacheDir: '.cache/native-federation',
    // Maximum cache size in MB
    maxSizeMB: 500,
  },

  // Event Registry configuration
  eventRegistry: {
    // Enable the __NF_REGISTRY__ for cross-MFE communication
    enabled: true,
    // Registry key in window object
    registryKey: '__NF_REGISTRY__',
  },
});
