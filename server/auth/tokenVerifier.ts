import { createHash } from 'crypto';

/**
 * Verified server-side identity.
 *
 * Nothing here trusts a role, UID or email supplied by the client. The only
 * inputs are a Firebase ID token and the provider's answer about that token.
 */
export interface VerifiedIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
  isMaster: boolean;
}

type AdminDecodedToken = {
  uid: string;
  email?: string;
  email_verified?: boolean;
};

export interface AdminAuthLike {
  verifyIdToken(token: string, checkRevoked?: boolean): Promise<AdminDecodedToken>;
}

export interface TokenVerifierOptions {
  masterEmail: string;
  /** Firebase web API key, used only by the legacy REST fallback. */
  apiKey?: string;
  getAdminAuth?: () => Promise<AdminAuthLike | null>;
  fetchImpl?: typeof fetch;
  now?: () => number;
  /** How long a verified identity may be reused. Default 60s. */
  cacheTtlMs?: number;
  /** Upper bound for the in-process cache. Default 5000 entries. */
  maxCacheEntries?: number;
  timeoutMs?: number;
}

interface CacheEntry {
  identity: VerifiedIdentity;
  expiresAt: number;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function normalizeIdentity(
  params: { uid?: string | null; email?: string | null; emailVerified?: boolean },
  masterEmail: string
): VerifiedIdentity | null {
  const uid = String(params.uid || '').trim();
  const email = String(params.email || '').trim().toLowerCase();
  if (!uid || !email) return null;
  const emailVerified = Boolean(params.emailVerified);
  return {
    uid,
    email,
    emailVerified,
    isMaster: emailVerified && email === masterEmail.trim().toLowerCase(),
  };
}

/**
 * Creates a token verifier with a short-lived in-process cache.
 *
 * Prefers the Admin SDK because it verifies signatures locally (and can check
 * revocation); the REST fallback exists so local/degraded deployments keep
 * working without service-account credentials.
 */
export function createTokenVerifier(options: TokenVerifierOptions) {
  const now = options.now || Date.now;
  const cacheTtlMs = Math.max(1_000, options.cacheTtlMs ?? 60_000);
  const maxEntries = Math.max(1, options.maxCacheEntries ?? 5_000);
  const timeoutMs = options.timeoutMs ?? 5_000;
  const fetchImpl = options.fetchImpl || fetch;
  const cache = new Map<string, CacheEntry>();

  function readCache(key: string): VerifiedIdentity | null {
    const entry = cache.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= now()) {
      cache.delete(key);
      return null;
    }
    return entry.identity;
  }

  function writeCache(key: string, identity: VerifiedIdentity): void {
    if (cache.size >= maxEntries) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
    cache.set(key, { identity, expiresAt: now() + cacheTtlMs });
  }

  async function verifyWithAdmin(token: string): Promise<VerifiedIdentity | null> {
    if (!options.getAdminAuth) return null;
    try {
      const adminAuth = await options.getAdminAuth();
      if (!adminAuth) return null;
      const decoded = await adminAuth.verifyIdToken(token, true);
      return normalizeIdentity(
        { uid: decoded.uid, email: decoded.email, emailVerified: decoded.email_verified },
        options.masterEmail
      );
    } catch {
      return null;
    }
  }

  async function verifyWithRest(token: string): Promise<VerifiedIdentity | null> {
    if (!options.apiKey) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetchImpl(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(options.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: token }),
          signal: controller.signal,
        }
      );
      if (!resp.ok) return null;
      const data: any = await resp.json();
      const user = Array.isArray(data?.users) ? data.users[0] : null;
      if (!user) return null;
      return normalizeIdentity(
        { uid: user.localId, email: user.email, emailVerified: user.emailVerified },
        options.masterEmail
      );
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async verify(idToken: string): Promise<VerifiedIdentity | null> {
      if (typeof idToken !== 'string') return null;
      const token = idToken.trim();
      if (token.length < 20 || token.length > 8_192 || /\s/.test(token)) return null;

      const key = hashToken(token);
      const cached = readCache(key);
      if (cached) return cached;

      // Admin SDK is authoritative when configured; REST is only a fallback,
      // so a transient Admin error still allows a valid legacy token.
      const adminIdentity = await verifyWithAdmin(token);
      if (adminIdentity) {
        writeCache(key, adminIdentity);
        return adminIdentity;
      }

      const restIdentity = await verifyWithRest(token);
      if (restIdentity) {
        writeCache(key, restIdentity);
        return restIdentity;
      }

      return null;
    },

    /** Test/ops helper. */
    clearCache(): void {
      cache.clear();
    },

    cacheSize(): number {
      return cache.size;
    },
  };
}

export type TokenVerifier = ReturnType<typeof createTokenVerifier>;
