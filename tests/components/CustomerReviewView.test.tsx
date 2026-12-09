// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CustomerReviewView } from '../../src/components/CustomerReviewView';
import type { CardRecord } from '../../src/types';
import * as reviewClient from '../../src/utils/reviewClient';

vi.mock('../../src/utils/ads', () => ({
  fetchAdsPublic: vi.fn(async () => []),
  recordAdImpression: vi.fn(),
  recordAdClick: vi.fn(),
  isSafeUrl: () => true,
  isAdCurrentlyEligible: () => true,
}));

function card(overrides: Partial<CardRecord> = {}): CardRecord {
  return {
    id: '0001',
    status: 'assigned',
    businessName: 'Sunrise Sports',
    category: 'Sports Shop',
    googleReviewUrl: 'https://g.page/r/demo/review',
    notes: '',
    aiReviewEnabled: true,
    scansCount: 12,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    subscriptionStartDate: '2026-01-01',
    subscriptionEndDate: '2026-12-31',
    ...overrides,
  };
}

describe('CustomerReviewView', () => {
  it('renders the business identity for an assigned card', () => {
    render(<CustomerReviewView card={card()} cardId="0001" loadState="success" />);
    expect(screen.getAllByText(/Sunrise Sports/i).length).toBeGreaterThan(0);
  });

  it('shows the review layout immediately while card details are loading', () => {
    render(<CustomerReviewView card={null} cardId="0001" loadState="loading" />);

    expect(screen.getByRole('status').textContent).toBe('Loading review stand details');
    expect(screen.queryByText(/Connecting to Google Reviews/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Rate \d stars/i })).toBeNull();
  });

  it('runs the demo review flow locally without calling the AI endpoint', async () => {
    const generateSpy = vi.spyOn(reviewClient, 'generateAiReview');
    const demoCard = card({
      id: '0008',
      businessName: '3DBYSD Demo Cafe',
      googleReviewUrl: '',
      subscriptionStartDate: '2020-01-01',
      subscriptionEndDate: '2099-12-31',
    });

    render(
      <CustomerReviewView
        card={demoCard}
        cardId="0008"
        loadState="success"
        demoMode
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /English/ }));
    fireEvent.click(screen.getByRole('button', { name: /Casual & Friendly/ }));

    const draft = (await screen.findByDisplayValue(/3DBYSD Demo Cafe/)) as HTMLTextAreaElement;
    const firstDraft = draft.value;
    expect(draft).toBeTruthy();
    expect(screen.getByText(/No live AI calls/)).toBeTruthy();
    expect(generateSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Try Another Version/ }));
    await waitFor(() => expect(draft.value).not.toBe(firstDraft));
    expect(generateSpy).not.toHaveBeenCalled();

    generateSpy.mockRestore();
  });

  it('shows a not-found state instead of a blank page', () => {
    render(<CustomerReviewView card={null} cardId="9999" loadState="not_found" />);
    expect(screen.getByText(/Business Configuration Not Found/i)).toBeTruthy();
    expect(screen.getByText(/9999/)).toBeTruthy();
  });

  it('shows an invalid-identifier state with a way back', () => {
    render(<CustomerReviewView card={null} cardId="bad/id" loadState="invalid_id" />);
    expect(screen.getByText(/Invalid|invalid/i)).toBeTruthy();
  });

  it('shows a recoverable error state', () => {
    render(
      <CustomerReviewView
        card={null}
        cardId="0001"
        loadState="error"
        errorMessage="Unable to connect to the stand service."
        onRetry={() => {}}
      />
    );
    expect(screen.getAllByText(/Unable to connect/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/stand service/i)).toBeTruthy();
  });
});
