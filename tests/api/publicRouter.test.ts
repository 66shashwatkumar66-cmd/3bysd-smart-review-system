import { describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createPublicRouter } from '../../server/http/publicRouter';
import { createLogger } from '../../server/observability/logger';
import { isSubscriptionAccessible } from '../../src/utils/subscription';
import type { CardRecord } from '../../src/types';

const logger = createLogger({ service: 'test' });

function card(overrides: Partial<CardRecord> = {}): CardRecord {
  return {
    id: '0001',
    status: 'assigned',
    businessName: 'Test Cafe',
    category: 'Cafe',
    googleReviewUrl: 'https://g.page/r/test/review',
    notes: '',
    scansCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    assignedToEmail: 'owner@example.com',
    assignedToUid: 'uid-owner',
    subscriptionStartDate: '2026-01-01',
    subscriptionEndDate: '2026-12-31',
    ...overrides,
  };
}

function appWith(overrides: Partial<Parameters<typeof createPublicRouter>[0]> = {}) {
  const recordScan = vi.fn(async (_event: unknown) => ({ recorded: true }));
  const recordAdMetric = vi.fn(async (_id: string, _metric: string) => true);
  const app = express();
  app.use(express.json());
  app.use(
    '/api/public',
    createPublicRouter({
      getCard: async (id) => ({ card: id === '0001' ? card() : null }),
      getSubscription: (c) => isSubscriptionAccessible(c),
      sanitizeCard: (c) => {
        const { assignedToEmail, assignedToUid, notes, ...publicCard } = c;
        return publicCard;
      },
      recordScan,
      listAds: async () => [],
      recordAdMetric,
      logger,
      now: () => new Date('2026-06-15T12:00:00.000Z').getTime(),
      ...overrides,
    })
  );
  return { app, recordScan, recordAdMetric };
}

describe('public API router', () => {
  it('returns a sanitized card and no owner PII', async () => {
    const { app } = appWith();
    const res = await request(app).get('/api/public/cards/0001');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.card.businessName).toBe('Test Cafe');
    expect(res.body.card.assignedToEmail).toBeUndefined();
    expect(res.body.card.assignedToUid).toBeUndefined();
    expect(res.body.card.notes).toBeUndefined();
    expect(res.body.subscriptionAccessible).toBe(true);
    expect(res.headers['cache-control']).toContain('max-age=30');
  });

  it('returns 404 for unknown cards and 400 for malformed ids', async () => {
    const { app } = appWith();
    expect((await request(app).get('/api/public/cards/9999')).status).toBe(404);
    expect((await request(app).get('/api/public/cards/bad%2Fid')).status).toBe(400);
  });

  it('continues to accept legacy card IDs containing periods', async () => {
    const { app } = appWith({
      getCard: async (id) => ({ card: id === 'shop.001' ? card({ id }) : null }),
    });
    const res = await request(app).get('/api/public/cards/shop.001');

    expect(res.status).toBe(200);
    expect(res.body.card.id).toBe('shop.001');
  });

  it('reports subscription restrictions without hiding the card', async () => {
    const { app } = appWith({
      getCard: async () => ({
        card: card({ subscriptionEndDate: '2020-01-01' }),
      }),
    });
    const res = await request(app).get('/api/public/cards/0001');
    expect(res.status).toBe(200);
    expect(res.body.subscriptionAccessible).toBe(false);
    expect(res.body.restrictionReason).toBe('expired');
    // Server-side entitlement: the paywalled destination must not be returned.
    expect(res.body.card.googleReviewUrl).toBe('');
  });

  it('records a scan with the schema-validated event id', async () => {
    const { app, recordScan } = appWith();
    const res = await request(app).post('/api/public/scans').send({
      cardId: '0001',
      eventId: 'scan_0001_test_1234',
      source: 'nfc',
      route: '/nfc/0001',
    });

    expect(res.status).toBe(202);
    expect(res.body.success).toBe(true);
    expect(res.body.outcome).toBe('allowed');
    expect(recordScan).toHaveBeenCalledOnce();
    expect(recordScan.mock.calls[0][0]).toMatchObject({
      eventId: 'scan_0001_test_1234',
      source: 'nfc',
      outcome: 'allowed',
    });
  });

  it('rejects invalid scan payloads without writing', async () => {
    const { app, recordScan } = appWith();
    const res = await request(app)
      .post('/api/public/scans')
      .send({ cardId: '../etc', eventId: 'x' });
    expect(res.status).toBe(400);
    expect(recordScan).not.toHaveBeenCalled();
  });

  it('never fails the customer journey when scan persistence fails', async () => {
    const { app } = appWith({
      recordScan: async () => {
        throw new Error('db down');
      },
    });
    const res = await request(app).post('/api/public/scans').send({
      cardId: '0001',
      eventId: 'scan_0001_test_5678',
      source: 'qr',
    });
    expect(res.status).toBe(202);
    expect(res.body.recorded).toBe(false);
  });

  it('filters ads server-side and sorts by priority', async () => {
    const now = new Date('2026-06-15T12:00:00.000Z').getTime();
    const { app } = appWith({
      listAds: async () => [
        {
          id: 'low',
          name: 'Low',
          advertiser: 'A',
          headline: 'Low',
          targetUrl: 'https://example.com',
          placement: 'below_draft',
          status: 'active',
          priority: 1,
          impressions: 0,
          clicks: 0,
          createdAt: '',
          updatedAt: '',
        },
        {
          id: 'high',
          name: 'High',
          advertiser: 'A',
          headline: 'High',
          targetUrl: 'https://example.com',
          placement: 'below_draft',
          status: 'active',
          priority: 50,
          impressions: 0,
          clicks: 0,
          createdAt: '',
          updatedAt: '',
        },
        {
          id: 'paused',
          name: 'Paused',
          advertiser: 'A',
          headline: 'Paused',
          targetUrl: 'https://example.com',
          placement: 'below_draft',
          status: 'paused',
          priority: 99,
          impressions: 0,
          clicks: 0,
          createdAt: '',
          updatedAt: '',
        },
        {
          id: 'later',
          name: 'Later',
          advertiser: 'A',
          headline: 'Later',
          targetUrl: 'https://example.com',
          placement: 'below_draft',
          status: 'active',
          priority: 10,
          startDate: new Date(now + 86_400_000).toISOString(),
          impressions: 0,
          clicks: 0,
          createdAt: '',
          updatedAt: '',
        },
      ],
    });
    const res = await request(app).get('/api/public/ads');
    expect(res.status).toBe(200);
    expect(res.body.ads.map((ad: any) => ad.id)).toEqual(['high', 'low']);
  });

  it('accepts only impression/click ad metrics', async () => {
    const { app, recordAdMetric } = appWith();
    expect((await request(app).post('/api/public/ads/ad-1/impression').send({})).status).toBe(200);
    expect((await request(app).post('/api/public/ads/ad-1/click').send({})).status).toBe(200);
    expect(recordAdMetric).toHaveBeenCalledTimes(2);
    expect((await request(app).post('/api/public/ads/ad-1/purchase').send({})).status).toBe(404);
  });
});
