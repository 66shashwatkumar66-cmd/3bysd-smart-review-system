import { describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import {
  clientKey,
  createMemoryRateLimitStore,
  createRateLimiter,
} from '../../server/security/rateLimit';

function fakeRequest(overrides: Partial<Request> = {}): Request {
  return {
    headers: {},
    ip: '127.0.0.1',
    socket: { remoteAddress: '127.0.0.1' },
    ...overrides,
  } as unknown as Request;
}

function fakeResponse() {
  const headers: Record<string, string> = {};
  const res = {
    setHeader: vi.fn((name: string, value: string) => {
      headers[name] = value;
      return res;
    }),
    status: vi.fn(() => res),
    json: vi.fn(() => res),
  };
  return { res: res as unknown as Response, headers };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('rate limiter', () => {
  it('allows requests up to the limit and blocks the next one', async () => {
    const limiter = createRateLimiter({ windowMs: 1000, max: 2, now: () => 0 });

    await expect(limiter.check('client')).resolves.toMatchObject({ allowed: true, remaining: 1 });
    await expect(limiter.check('client')).resolves.toMatchObject({ allowed: true, remaining: 0 });

    const blocked = await limiter.check('client');
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('resets the counter after the window elapses', async () => {
    let now = 0;
    const limiter = createRateLimiter({ windowMs: 1000, max: 1, now: () => now });

    expect((await limiter.check('client')).allowed).toBe(true);
    expect((await limiter.check('client')).allowed).toBe(false);

    now = 1001;
    expect((await limiter.check('client')).allowed).toBe(true);
  });

  it('keeps separate buckets per key', async () => {
    const limiter = createRateLimiter({ windowMs: 1000, max: 1, now: () => 0 });

    expect((await limiter.check('a')).allowed).toBe(true);
    expect((await limiter.check('b')).allowed).toBe(true);
  });

  it('expires stale buckets when the map grows', async () => {
    let now = 0;
    const store = createMemoryRateLimitStore(() => now);
    for (let i = 0; i < 10001; i++) {
      await store.increment(`old-${i}`, 1000);
    }
    now = 2000;
    const fresh = await store.increment('fresh', 1000);
    expect(fresh.count).toBe(1);
  });

  it('uses the first forwarded address as the client key', () => {
    const req = fakeRequest({
      headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' },
      ip: '10.0.0.1',
    });
    expect(clientKey(req)).toBe('203.0.113.7');
  });

  it('sets rate limit headers and returns 429 when the window is full', async () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 1, now: () => 0 });
    const req = fakeRequest();
    const next = vi.fn() as unknown as NextFunction;

    const first = fakeResponse();
    limiter.middleware(req, first.res, next);
    await tick();
    expect(next).toHaveBeenCalledTimes(1);
    expect(first.headers['RateLimit-Limit']).toBe('1');

    const second = fakeResponse();
    limiter.middleware(req, second.res, next);
    await tick();
    expect(next).toHaveBeenCalledTimes(1);
    expect(second.res.status).toHaveBeenCalledWith(429);
    expect(second.res.json).toHaveBeenCalledWith(
      expect.objectContaining({ errorCode: 'RATE_LIMITED' })
    );
    expect(second.headers['Retry-After']).toBeTruthy();
  });
});
