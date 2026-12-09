import type { CardRecord } from '../../src/types';

export function sanitizePublicCard(card: CardRecord) {
  return {
    id: card.id,
    status: card.status,
    businessName: card.businessName,
    category: card.category,
    googleReviewUrl: card.googleReviewUrl,
    aiReviewEnabled: card.aiReviewEnabled,
    customKeywords: card.customKeywords,
    reviewTone: card.reviewTone,
    promptStarter: card.promptStarter,
    customHeadline: card.customHeadline,
    logoUrl: card.logoUrl,
    businessDescription: card.businessDescription,
    whatsapp: card.whatsapp,
    instagram: card.instagram,
    subscriptionStartDate: card.subscriptionStartDate,
    subscriptionEndDate: card.subscriptionEndDate,
    subscriptionStatus: card.subscriptionStatus,
    scansCount: card.scansCount || 0,
    lastScannedAt: card.lastScannedAt,
    createdAt: card.createdAt,
    updatedAt: card.updatedAt,
  };
}
