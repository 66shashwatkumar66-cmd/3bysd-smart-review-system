import type { CardRecord, ReviewLanguage } from '../types';

export const DEMO_CARD_ID = '0008';

export const DEMO_CARD: CardRecord = {
  id: DEMO_CARD_ID,
  status: 'assigned',
  businessName: '3DBYSD Demo Cafe',
  category: 'Smart Review Demo',
  googleReviewUrl: '',
  notes: '',
  aiReviewEnabled: true,
  scansCount: 0,
  customKeywords: ['Friendly staff', 'Great ambience', 'Quick service', 'Value for money'],
  customHeadline: 'Try the review demo',
  businessDescription: 'A sample card for trying the 3DBYSD Smart Reviews flow.',
  subscriptionStartDate: '2020-01-01',
  subscriptionEndDate: '2099-12-31',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const DEMO_REVIEWS: Record<
  ReviewLanguage,
  Record<'positive' | 'balanced' | 'critical', string[]>
> = {
  en: {
    positive: [
      'I had a wonderful visit to 3DBYSD Demo Cafe. The service was welcoming, and I would happily come back.',
      '3DBYSD Demo Cafe was a lovely experience. I enjoyed the visit and look forward to coming back.',
    ],
    balanced: [
      'My visit to 3DBYSD Demo Cafe was good overall. There is a little room to improve, but I may visit again.',
      'I had a decent experience at 3DBYSD Demo Cafe. Some parts stood out, and a few small improvements could make it even better.',
    ],
    critical: [
      'My visit to 3DBYSD Demo Cafe could have been better. I hope the team can improve the experience.',
      'I was disappointed with my visit to 3DBYSD Demo Cafe. I hope my feedback helps improve the service.',
    ],
  },
  hinglish: {
    positive: [
      '3DBYSD Demo Cafe mein experience bahut accha raha. Service friendly thi aur main dobara zaroor aaunga/aaungi!',
      '3DBYSD Demo Cafe ka visit kaafi lovely tha. Mujhe yahan ka experience pasand aaya aur main phir aana chahunga/chahungi.',
    ],
    balanced: [
      '3DBYSD Demo Cafe mein experience overall theek raha. Kuch cheezein aur better ho sakti hain, par main dobara visit kar sakta/sakti hoon.',
      'Mera 3DBYSD Demo Cafe visit accha tha. Thodi improvements ke saath experience aur behtar ho sakta hai.',
    ],
    critical: [
      '3DBYSD Demo Cafe ka visit meri expectations jaisa nahi tha. Umeed hai team experience ko improve karegi.',
      'Mera 3DBYSD Demo Cafe experience disappointing raha. Feedback se service ko better banane mein help milegi.',
    ],
  },
};

export function getDemoReview(
  language: ReviewLanguage,
  rating: number,
  recentDrafts: string[]
): string {
  const sentiment = rating >= 4 ? 'positive' : rating === 3 ? 'balanced' : 'critical';
  const options = DEMO_REVIEWS[language][sentiment];
  return options.find((review) => !recentDrafts.includes(review)) || options[recentDrafts.length % options.length];
}
