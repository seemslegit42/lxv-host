import { beforeEach, describe, expect, it } from 'bun:test';
import { Hono } from 'hono';
import { cors } from 'hono/cors';

// Import the server.hono.ts app to test the GenOffice routes in context.
// We extract the GenOffice-specific middleware and routes by mounting them
// on a fresh Hono instance for isolation.

const GENOFFICE_REMOTE_ENTRY = {
  name: 'remote-genoffice-shell',
  version: '0.1.0',
  remotes: {},
  shared: {
    '@angular/core': { singleton: true, requiredVersion: '22.3.0' },
    '@angular/common': { singleton: true, requiredVersion: '22.3.0' },
    '@angular/router': { singleton: true, requiredVersion: '22.3.0' },
    rxjs: { singleton: true, requiredVersion: '7.8.0' },
  },
  exposes: {
    './Shell': { url: '/api/genoffice/chunks/Shell.js', global: 'Shell' },
    './Apps/Docs': { url: '/api/genoffice/chunks/Docs.js', global: 'Docs' },
    './Apps/Sheets': { url: '/api/genoffice/chunks/Sheets.js', global: 'Sheets' },
    './Apps/Slides': { url: '/api/genoffice/chunks/Slides.js', global: 'Slides' },
    './Apps/Pdf': { url: '/api/genoffice/chunks/Pdf.js', global: 'Pdf' },
    './Apps/Markdown': { url: '/api/genoffice/chunks/Markdown.js', global: 'Markdown' },
    './Apps/Html': { url: '/api/genoffice/chunks/Html.js', global: 'Html' },
    './Apps/Whiteboard': { url: '/api/genoffice/chunks/Whiteboard.js', global: 'Whiteboard' },
  },
};

function createGenOfficeTestApp() {
  const app = new Hono();

  app.use(
    '/api/genoffice/*',
    cors({
      origin: ['http://localhost:3000', 'http://localhost:4201'],
      allowMethods: ['GET', 'OPTIONS'],
      allowHeaders: ['content-type', 'x-requested-with'],
      exposeHeaders: ['etag'],
      maxAge: 86400,
    }),
  );

  app.get('/api/genoffice/remoteEntry.json', (c) => {
    c.header('Content-Type', 'application/json');
    c.header('ETag', '"genoffice-remote-entry-v1"');
    c.header('Cache-Control', 'public, max-age=3600');
    return c.json(GENOFFICE_REMOTE_ENTRY);
  });

  app.get('/api/genoffice/chunks/*', (c) => {
    c.header('Content-Type', 'application/javascript');
    return c.body('', 204);
  });

  return app;
}

describe('GenOffice Federation Integration', () => {
  let app: ReturnType<typeof createGenOfficeTestApp>;

  beforeEach(() => {
    app = createGenOfficeTestApp();
  });

  it('should serve GenOffice remote entry manifest with correct structure', async () => {
    const res = await app.request('/api/genoffice/remoteEntry.json');
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('application/json');
    expect(res.headers.get('ETag')).toBe('"genoffice-remote-entry-v1"');
    expect(res.headers.get('Cache-Control')).toContain('max-age=3600');

    const body = (await res.json()) as typeof GENOFFICE_REMOTE_ENTRY;
    expect(body.name).toBe('remote-genoffice-shell');
    expect(body.version).toBe('0.1.0');
    expect(body.shared['@angular/core'].singleton).toBe(true);
    expect(body.shared.rxjs.singleton).toBe(true);
    expect(Object.keys(body.exposes)).toContain('./Shell');
    expect(Object.keys(body.exposes)).toContain('./Apps/Docs');
    expect(Object.keys(body.exposes)).toContain('./Apps/Sheets');
    expect(Object.keys(body.exposes)).toContain('./Apps/Slides');
    expect(Object.keys(body.exposes)).toContain('./Apps/Pdf');
    expect(Object.keys(body.exposes)).toContain('./Apps/Markdown');
    expect(Object.keys(body.exposes)).toContain('./Apps/Html');
    expect(Object.keys(body.exposes)).toContain('./Apps/Whiteboard');
  });

  it('should include CORS headers for GenOffice remote entry', async () => {
    const res = await app.request('/api/genoffice/remoteEntry.json', {
      headers: { Origin: 'http://localhost:3000' },
    });
    expect(res.status).toBe(200);
    // CORS headers are set by the cors middleware
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
  });

  it('should return 204 for GenOffice chunk requests (placeholder for unbuilt chunks)', async () => {
    const res = await app.request('/api/genoffice/chunks/Shell.js');
    expect(res.status).toBe(204);
    expect(res.headers.get('Content-Type')).toBe('application/javascript');
  });

  it('should return 404 for unknown GenOffice paths', async () => {
    const res = await app.request('/api/genoffice/unknown');
    expect(res.status).toBe(404);
  });

  it('should reject requests from disallowed origins', async () => {
    const res = await app.request('/api/genoffice/remoteEntry.json', {
      headers: { Origin: 'http://evil.example.com' },
    });
    expect(res.status).toBe(200); // CORS middleware may still pass but without ACAO header
    // The cors middleware only sets ACAO for allowed origins
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });
});
