// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

const publicApiMocks = vi.hoisted(() => ({
  lookupPublicCard: vi.fn(),
  recordPublicScan: vi.fn(),
}));

vi.mock('../../src/customer/publicApi', () => publicApiMocks);

import { CustomerRoot } from '../../src/customer/CustomerRoot';

describe('CustomerRoot demo route', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/r/0008');
    vi.clearAllMocks();
  });

  it('renders the static 3DBYSD demo card without looking up or recording a scan', async () => {
    render(<CustomerRoot />);

    expect(await screen.findByText('Try the review demo')).toBeTruthy();
    expect(screen.getByText(/3DBYSD Demo · No live AI calls/)).toBeTruthy();
    expect(publicApiMocks.lookupPublicCard).not.toHaveBeenCalled();
    expect(publicApiMocks.recordPublicScan).not.toHaveBeenCalled();
  });

  it('does not treat the previous demo ID as a static card', async () => {
    window.history.replaceState({}, '', '/r/00010');
    publicApiMocks.lookupPublicCard.mockResolvedValue({ status: 'not_found', card: null });

    render(<CustomerRoot />);

    expect(await screen.findByText(/Business Configuration Not Found/)).toBeTruthy();
    expect(publicApiMocks.lookupPublicCard).toHaveBeenCalledWith('00010');
  });
});
