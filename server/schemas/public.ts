import { z } from 'zod';

/**
 * Runtime request schemas for the public API. These are the server's own
 * contract: the client bundle cannot weaken or bypass them.
 */

export const cardIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9._-]+$/, 'Card ID contains unsupported characters')
  .refine((id) => id !== '.' && id !== '..', 'Card ID contains unsupported characters');

export const scanSourceSchema = z.enum(['qr', 'nfc', 'direct']);

export const scanEventSchema = z
  .object({
    cardId: cardIdSchema,
    eventId: z
      .string()
      .trim()
      .min(8)
      .max(128)
      .regex(/^[a-zA-Z0-9_-]+$/, 'eventId contains unsupported characters'),
    source: scanSourceSchema.optional(),
    route: z.string().trim().max(300).optional(),
    userAgent: z.string().trim().max(300).optional(),
  })
  .strict();

export const adMetricSchema = z.object({
  id: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
});

export const reviewRequestSchema = z
  .object({
    cardId: cardIdSchema,
    language: z.enum(['en', 'hinglish']),
    tone: z.enum(['casual', 'warm', 'professional', 'enthusiastic', 'direct', 'friendly', 'concise']),
    rating: z.number().min(1).max(5),
    tags: z.array(z.string().trim().max(80)).max(25).optional(),
    keywords: z.array(z.string().trim().max(80)).max(25).optional(),
    notes: z.string().trim().max(400).optional(),
    recentDrafts: z.array(z.string().max(1000)).max(4).optional(),
    aiReviewEnabled: z.boolean().optional(),
    businessName: z.string().trim().max(160).optional(),
    category: z.string().trim().max(160).optional(),
    businessDescription: z.string().trim().max(500).optional(),
  })
  .strict();

export type ScanEventInput = z.infer<typeof scanEventSchema>;
export type ReviewRequestInput = z.infer<typeof reviewRequestSchema>;

/** Formats zod issues as a compact, user-safe error string. */
export function formatSchemaError(error: z.ZodError): string {
  return error.issues
    .slice(0, 3)
    .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`)
    .join('; ');
}
