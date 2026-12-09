import { describe, expect, it, vi } from 'vitest';
import { createTokenVerifier } from '../../server/auth/tokenVerifier';

const MASTER = 'master@example.com';

function jwt(suffix: string): string {
  // Shape only: the verifier never parses the token itself.
  return `header.${suffix}.signature-${'x'.repeat(24)}`;
}

describe('server token verifier', () => {
  it('maps a verified Admin SDK identity and grants master only when verified', async () => {
    const verifyIdToken = vi.fn(async (token: string) => ({
      uid: 'uid-1',
      email: token.includes('master') ? MASTER : 'user@example.com',
      email_verified: true,
    }));
    const verifier = createTokenVerifier({
      masterEmail: MASTER,
      getAdminAuth: async () => ({ verifyIdToken }),
    });

    const master = await verifier.verify(jwt('master'));
    expect(master).toMatchObject({ uid: 'uid-1', email: MASTER, emailVerified: true, isMaster: true });
    expect(verifyIdToken).toHaveBeenCalledWith(expect.stringContaining('master'), true);

    const member = await verifier.verify(jwt('member'));
    expect(member?.isMaster).toBe(false);
  });

  it('never grants master to an unverified master email', async () => {
    const verifier = createTokenVerifier({
      masterEmail: MASTER,
      getAdminAuth: async () => ({
        verifyIdToken: async () => ({ uid: 'u', email: MASTER, email_verified: false }),
      }),
    });
    expect((await verifier.verify(jwt('master')))?.isMaster).toBe(false);
  });

  it('rejects malformed/short/whitespace tokens without calling any provider', async () => {
    const verifyIdToken = vi.fn();
    const verifier = createTokenVerifier({
      masterEmail: MASTER,
      getAdminAuth: async () => ({ verifyIdToken }),
    });

    expect(await verifier.verify('short')).toBeNull();
    expect(await verifier.verify(`${'a'.repeat(30)} ${'b'.repeat(10)}`)).toBeNull();
    expect(await verifier.verify(undefined as any)).toBeNull();
    expect(verifyIdToken).not.toHaveBeenCalled();
  });

  it('falls back to the Identity Toolkit REST path when Admin is unavailable', async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => ({ users: [{ localId: 'uid-rest', email: MASTER, emailVerified: true }] }),
    })) as unknown as typeof fetch;

    const verifier = createTokenVerifier({
      masterEmail: MASTER,
      apiKey: 'test-key',
      getAdminAuth: async () => null,
      fetchImpl,
    });

    const identity = await verifier.verify(jwt('rest'));
    expect(identity).toMatchObject({ uid: 'uid-rest', isMaster: true });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it('returns null when both providers reject the token', async () => {
    const verifier = createTokenVerifier({
      masterEmail: MASTER,
      apiKey: 'test-key',
      getAdminAuth: async () => ({
        verifyIdToken: async () => {
          throw new Error('revoked');
        },
      }),
      fetchImpl: (async () => ({ ok: false, json: async () => ({}) })) as unknown as typeof fetch,
    });

    expect(await verifier.verify(jwt('revoked'))).toBeNull();
  });

  it('caches a verified identity for the configured TTL', async () => {
    let now = 1_000_000;
    const verifyIdToken = vi.fn(async () => ({ uid: 'u', email: 'u@example.com', email_verified: true }));
    const verifier = createTokenVerifier({
      masterEmail: MASTER,
      getAdminAuth: async () => ({ verifyIdToken }),
      now: () => now,
      cacheTtlMs: 60_000,
    });

    const token = jwt('cache');
    await verifier.verify(token);
    await verifier.verify(token);
    expect(verifyIdToken).toHaveBeenCalledOnce();
    expect(verifier.cacheSize()).toBe(1);

    now += 60_001;
    await verifier.verify(token);
    expect(verifyIdToken).toHaveBeenCalledTimes(2);
  });

  it('evicts the oldest entry when the cache is full', async () => {
    const verifier = createTokenVerifier({
      masterEmail: MASTER,
      getAdminAuth: async () => ({
        verifyIdToken: async (token: string) => ({ uid: token, email: 'u@example.com', email_verified: true }),
      }),
      maxCacheEntries: 2,
    });

    await verifier.verify(jwt('one'));
    await verifier.verify(jwt('two'));
    await verifier.verify(jwt('three'));
    expect(verifier.cacheSize()).toBe(2);
  });
});
