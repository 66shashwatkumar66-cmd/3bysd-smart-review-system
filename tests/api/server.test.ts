import { describe, expect, it } from 'vitest';
import request from 'supertest';
// NOTE: explicit `.ts` is required because the `server/` directory shadows the
// extensionless `../../server` specifier that used to resolve to `server.ts`.
import { app } from '../../server.ts';

/**
 * Smoke tests for the Express app. These deliberately avoid any route that
 * touches Firestore or Gemini, so they run offline with no credentials.
 */
describe('server app', () => {
  it('serves a healthy status without exposing secrets', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, status: 'ok' });
    expect(res.body.metrics).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('GEMINI');
  });

  it('requires a bearer token for operational metrics', async () => {
    const res = await request(app).get('/api/metrics');
    expect(res.status).toBe(401);
  });

  it('gates every admin resource behind authentication', async () => {
    for (const path of ['/api/cards', '/api/admins', '/api/users', '/api/ads']) {
      const method = path === '/api/ads' ? 'post' : 'get';
      const res = await request(app)[method](path).send({});
      expect(res.status, `${method} ${path}`).toBe(401);
    }
  });

  it('rejects wildcard CORS but echoes an allowed origin', async () => {
    const evil = await request(app)
      .options('/api/health')
      .set('Origin', 'https://evil.example');
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();

    const local = await request(app)
      .options('/api/health')
      .set('Origin', 'http://localhost:5173');
    expect(local.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('sets security headers and a request id', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('validates AI requests before calling the provider', async () => {
    const missing = await request(app).post('/api/generate-review').send({});
    expect(missing.status).toBe(400);
    expect(missing.body.errorCode).toBe('CARD_ID_REQUIRED');

    const noOptions = await request(app)
      .post('/api/generate-review')
      .send({ cardId: '0001' });
    expect(noOptions.status).toBe(400);
  });

  it('returns JSON 404 for unknown API routes', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});
