import { describe, expect, it } from 'bun:test';
import { createHmac } from 'node:crypto';
import { GatewaySecurityEngineImpl } from '../../src/domain/gateway/services/gateway-security';

const TEST_SECRET = 'unit-test-gateway-hs256-secret';

function signHs256Jwt(payload: Record<string, unknown>, secret = TEST_SECRET): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const claims = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', secret).update(`${header}.${claims}`).digest('base64url');
  return `${header}.${claims}.${signature}`;
}

describe('GatewaySecurityEngineImpl', () => {
  const createEngine = (allowLoopback = false) =>
    new GatewaySecurityEngineImpl({
      issuerAllowlist: ['https://auth.example.com'],
      audienceAllowlist: ['api.example.com'],
      hs256Secret: TEST_SECRET,
      ssrfAllowLoopback: allowLoopback,
    });

  it('validates valid HS256 JWTs and rejects expired, tampered, or mismatched audience tokens', async () => {
    const engine = createEngine();
    const now = Math.floor(Date.now() / 1000);

    const validToken = signHs256Jwt({
      iss: 'https://auth.example.com',
      aud: 'api.example.com',
      sub: 'usr_operator_7842',
      sid: 'sess_01',
      scp: ['cartridge:read', 'cartridge:write'],
      iat: now - 10,
      exp: now + 300,
    });

    const validRes = await engine.verifyBearerToken(validToken, 'api.example.com');
    expect(validRes.ok).toBe(true);
    if (validRes.ok) {
      expect(validRes.identity.userId).toBe('usr_operator_7842');
      expect(validRes.identity.scopes).toEqual(['cartridge:read', 'cartridge:write']);
    }

    const expiredToken = signHs256Jwt({
      iss: 'https://auth.example.com',
      aud: 'api.example.com',
      sub: 'usr_operator_7842',
      exp: now - 60,
    });
    const expiredRes = await engine.verifyBearerToken(expiredToken, 'api.example.com');
    expect(expiredRes.ok).toBe(false);
    if (!expiredRes.ok) {
      expect(expiredRes.error.code).toBe('expired');
    }

    const tamperedToken = signHs256Jwt(
      {
        iss: 'https://auth.example.com',
        aud: 'api.example.com',
        sub: 'usr_operator_7842',
        exp: now + 300,
      },
      'wrong-secret',
    );
    const tamperedRes = await engine.verifyBearerToken(tamperedToken, 'api.example.com');
    expect(tamperedRes.ok).toBe(false);
    if (!tamperedRes.ok) {
      expect(tamperedRes.error.code).toBe('invalid_signature');
    }

    const wrongAudienceRes = await engine.verifyBearerToken(validToken, 'other.api.com');
    expect(wrongAudienceRes.ok).toBe(false);
    if (!wrongAudienceRes.ok) {
      expect(wrongAudienceRes.error.code).toBe('invalid_audience');
    }
  });

  it('blocks private IPv4 CIDRs, link-local, and loopback URLs while permitting public HTTPS URLs', () => {
    const engine = createEngine(false);

    expect(engine.validateOutboundUrl('http://10.0.0.42/metrics', false).ok).toBe(false);
    expect(engine.validateOutboundUrl('http://169.254.169.254/latest/meta-data', false).ok).toBe(false);
    expect(engine.validateOutboundUrl('https://172.16.0.5/internal', false).ok).toBe(false);
    expect(engine.validateOutboundUrl('https://192.168.1.10/router', false).ok).toBe(false);
    expect(engine.validateOutboundUrl('http://localhost:8080/health', false).ok).toBe(false);

    const allowedPublic = engine.validateOutboundUrl('https://api.github.com/repos/appwrite/appwrite', false);
    expect(allowedPublic.ok).toBe(true);
  });

  it('enforces per-bucket rate limits with retryAfterSeconds', async () => {
    const engine = createEngine();
    const limitConfig = { maxRequests: 2, windowSeconds: 60, keyPrefix: 'test' };

    const first = await engine.checkRateLimit('client-1', limitConfig);
    expect(first.allowed).toBe(true);
    expect(first.remaining).toBe(1);

    const second = await engine.checkRateLimit('client-1', limitConfig);
    expect(second.allowed).toBe(true);
    expect(second.remaining).toBe(0);

    const third = await engine.checkRateLimit('client-1', limitConfig);
    expect(third.allowed).toBe(false);
    expect(third.remaining).toBe(0);
    expect(third.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('rejects HS256 tokens when no secret is configured (fail closed)', async () => {
    const previousSecret = process.env['GATEWAY_JWT_SECRET'];
    delete process.env['GATEWAY_JWT_SECRET'];
    try {
      const engine = new GatewaySecurityEngineImpl({
        issuerAllowlist: ['https://auth.example.com'],
        audienceAllowlist: ['api.example.com'],
      });
      const now = Math.floor(Date.now() / 1000);
      const token = signHs256Jwt(
        {
          iss: 'https://auth.example.com',
          aud: 'api.example.com',
          sub: 'usr_operator',
          iat: now - 10,
          exp: now + 300,
        },
        'lxvos-dev-gateway-secret',
      );

      const result = await engine.verifyBearerToken(token, 'api.example.com');
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('invalid_signature');
      }
    } finally {
      if (previousSecret === undefined) {
        delete process.env['GATEWAY_JWT_SECRET'];
      } else {
        process.env['GATEWAY_JWT_SECRET'] = previousSecret;
      }
    }
  });
});
