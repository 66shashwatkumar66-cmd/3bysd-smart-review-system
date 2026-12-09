import { Request, Response, Router } from 'express';
import { Advertisement, CardRecord, ScanSource } from '../../src/types';
import { determineScanOutcome } from '../../src/utils/cardState';
import type { SubscriptionAccessCheck } from '../../src/utils/subscription';
import {
  formatSchemaError,
  scanEventSchema,
  cardIdSchema,
  adMetricSchema,
} from '../schemas/public';
import { Logger } from '../observability/logger';
import { incrementCounter, observeTiming } from '../observability/metrics';

/**
 * Public customer API.
 *
 * The QR/NFC page calls only these endpoints. Dependencies are injected so the
 * router can be unit-tested without Firestore, and so the server can enforce
 * sanitization, subscription and card-status rules in one place.
 */

export interface ScanWriteInput {
  card: CardRecord;
  eventId: string;
  source: ScanSource;
  route: string;
  userAgent: string;
  outcome: ReturnType<typeof determineScanOutcome>;
}

export interface PublicApiDeps {
  getCard: (id: string) => Promise<{ card: CardRecord | null }>;
  getSubscription: (card: CardRecord) => SubscriptionAccessCheck;
  sanitizeCard: (card: CardRecord) => Record<string, unknown>;
  recordScan: (input: ScanWriteInput) => Promise<{ recorded: boolean; duplicate?: boolean }>;
  listAds: () => Promise<Advertisement[]>;
  recordAdMetric: (id: string, metric: 'impression' | 'click') => Promise<boolean>;
  logger: Logger;
  now?: () => number;
}

function noStore(res: Response): void {
  res.setHeader('Cache-Control', 'no-store');
}

export function createPublicRouter(deps: PublicApiDeps): Router {
  const router = Router();

  router.get('/cards/:id', async (req: Request, res: Response) => {
    const started = Date.now();
    try {
      const parsed = cardIdSchema.safeParse(req.params.id);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          errorCode: 'INVALID_CARD_ID',
          message: 'Invalid card identifier.',
        });
      }

      const { card } = await deps.getCard(parsed.data);
      if (!card) {
        noStore(res);
        return res.status(404).json({
          success: false,
          errorCode: 'CARD_NOT_FOUND',
          message: 'This review stand could not be found.',
        });
      }

      const subscription = deps.getSubscription(card);
      const accessible = card.status === 'assigned' && subscription.accessible;

      let restrictionReason: string | null = null;
      if (card.status === 'disabled') restrictionReason = 'disabled';
      else if (card.status === 'available') restrictionReason = 'unassigned';
      else if (!subscription.accessible) restrictionReason = subscription.status;

      // Public responses are deliberately cached for a short window: they are
      // non-personal and this absorbs scan bursts without stale data for long.
      res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
      // Entitlement is enforced here, not in the client: a restricted card must
      // never leak its review destination even if the UI is bypassed.
      const cardForPublic = accessible
        ? { ...card, subscriptionStatus: subscription.status }
        : { ...card, googleReviewUrl: '', subscriptionStatus: subscription.status };
      return res.json({
        success: true,
        card: deps.sanitizeCard(cardForPublic),
        subscriptionAccessible: accessible,
        subscriptionStatus: subscription.status,
        restrictionReason,
        message: restrictionReason ? subscription.customerMessage : undefined,
      });
    } catch (err) {
      deps.logger.error('public_card_lookup_failed', { error: err });
      return res.status(500).json({
        success: false,
        errorCode: 'CARD_LOOKUP_FAILED',
        message: 'Unable to load this review stand right now.',
      });
    } finally {
      observeTiming('public.card_lookup', Date.now() - started);
      incrementCounter('public.card_lookup');
    }
  });

  router.get('/ads', async (_req: Request, res: Response) => {
    try {
      const ads = await deps.listAds();
      // Server-side eligibility is authoritative; the client filters again.
      const now = (deps.now || Date.now)();
      const eligible = ads
        .filter((ad) => {
          if (!ad || ad.status !== 'active' || ad.placement === 'disabled') return false;
          if (ad.startDate) {
            const start = new Date(ad.startDate).getTime();
            if (!Number.isNaN(start) && now < start) return false;
          }
          if (ad.endDate) {
            const end = new Date(ad.endDate).getTime();
            if (!Number.isNaN(end) && now > end) return false;
          }
          return true;
        })
        .sort((a, b) => (b.priority || 0) - (a.priority || 0));

      res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
      return res.json({ success: true, ads: eligible });
    } catch (err) {
      deps.logger.error('public_ads_failed', { error: err });
      return res.status(500).json({ success: false, message: 'Unable to load advertisements.' });
    }
  });

  router.post('/scans', async (req: Request, res: Response) => {
    const started = Date.now();
    try {
      const parsed = scanEventSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          errorCode: 'INVALID_SCAN_EVENT',
          message: formatSchemaError(parsed.error),
        });
      }

      const { cardId, eventId, source, route, userAgent } = parsed.data;
      const { card } = await deps.getCard(cardId);
      if (!card) {
        noStore(res);
        return res.status(404).json({
          success: false,
          errorCode: 'CARD_NOT_FOUND',
          message: 'This review stand could not be found.',
        });
      }

      const outcome = determineScanOutcome(card);
      const result = await deps.recordScan({
        card,
        eventId,
        source: (source || 'qr') as ScanSource,
        route: (route || `/r/${card.id}`).slice(0, 300),
        userAgent: (userAgent || String(req.headers['user-agent'] || 'unknown')).slice(0, 300),
        outcome,
      });

      noStore(res);
      return res.status(202).json({
        success: true,
        recorded: result.recorded,
        duplicate: Boolean(result.duplicate),
        outcome,
        subscriptionStatus: deps.getSubscription(card).status,
      });
    } catch (err) {
      deps.logger.error('public_scan_failed', { error: err });
      // Analytics must never break the customer journey.
      return res.status(202).json({ success: true, recorded: false });
    } finally {
      observeTiming('public.scan', Date.now() - started);
      incrementCounter('public.scan');
    }
  });

  router.post('/ads/:id/:metric', async (req: Request, res: Response) => {
    try {
      const metric = req.params.metric;
      if (metric !== 'impression' && metric !== 'click') {
        return res.status(404).json({ success: false, message: 'Unknown ad metric.' });
      }
      const parsed = adMetricSchema.safeParse({ id: req.params.id });
      if (!parsed.success) {
        return res.status(400).json({ success: false, message: 'Invalid ad identifier.' });
      }
      const recorded = await deps.recordAdMetric(parsed.data.id, metric);
      noStore(res);
      return res.json({ success: true, recorded });
    } catch (err) {
      deps.logger.warn('public_ad_metric_failed', { error: err });
      // Telemetry is best effort; never surface an error to the customer.
      return res.json({ success: true, recorded: false });
    }
  });

  return router;
}
