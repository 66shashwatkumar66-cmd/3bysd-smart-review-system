// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { useDialogA11y } from '../../src/hooks/useDialogA11y';

function Harness({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState(true);
  return (
    <div>
      <button onClick={() => setOpen(true)}>open</button>
      {open && (
        <Dialog
          onClose={() => {
            setOpen(false);
            onClose();
          }}
        />
      )}
    </div>
  );
}

function Dialog({ onClose }: { onClose: () => void }) {
  const ref = useDialogA11y(true, onClose);
  return (
    <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="title" tabIndex={-1}>
      <h2 id="title">Dialog</h2>
      <button onClick={onClose}>first</button>
      <button onClick={onClose}>last</button>
    </div>
  );
}

function dialogButtons(): HTMLElement[] {
  return within(screen.getByRole('dialog')).getAllByRole('button');
}

describe('useDialogA11y', () => {
  it('moves focus into the dialog when opened', () => {
    render(<Harness onClose={() => {}} />);
    expect(document.activeElement).toBe(dialogButtons()[0]);
  });

  it('closes on Escape', () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('wraps Tab from the last element to the first', () => {
    render(<Harness onClose={() => {}} />);
    const buttons = dialogButtons();
    buttons[buttons.length - 1].focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(document.activeElement).toBe(buttons[0]);
  });

  it('wraps Shift+Tab from the first element to the last', () => {
    render(<Harness onClose={() => {}} />);
    const buttons = dialogButtons();
    buttons[0].focus();
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true })
    );
    expect(document.activeElement).toBe(buttons[buttons.length - 1]);
  });
});
