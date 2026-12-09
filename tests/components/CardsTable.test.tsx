// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CardsTable } from '../../src/components/CardsTable';
import type { CardRecord } from '../../src/types';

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

function renderTable() {
  return render(
    <CardsTable
      cards={[card()]}
      onAssignCard={vi.fn()}
      onDeleteCard={vi.fn()}
      onPreviewCard={vi.fn()}
      onOpenBatchModal={vi.fn()}
    />
  );
}

describe('CardsTable dialog accessibility', () => {
  it('opens the delete confirmation as a labelled modal dialog', () => {
    renderTable();
    fireEvent.click(screen.getAllByTitle('Delete')[0]);

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBeTruthy();
  });

  it('closes the delete confirmation on Escape', () => {
    renderTable();
    fireEvent.click(screen.getAllByTitle('Delete')[0]);
    expect(screen.getByRole('dialog')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
