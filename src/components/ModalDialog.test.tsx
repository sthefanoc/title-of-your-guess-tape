import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ModalDialog } from './ModalDialog';

describe('ModalDialog', () => {
  it('opens in modal state, exposes accessible title, and closes via close button', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <ModalDialog isOpen={true} onClose={onClose} eyebrow="FORM DD-99" title="Briefing Protocol">
        <p>Inspect the transcript lines carefully.</p>
      </ModalDialog>,
    );

    const dialog = document.querySelector('dialog')!;
    expect(dialog).toHaveAttribute('open');
    expect(dialog).toHaveAttribute('closedby', 'any');
    expect(screen.getByRole('heading', { level: 1, name: 'Briefing Protocol' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /close dialog/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('supports press-and-release backdrop light-dismiss fallback while ignoring drag-out text selections', () => {
    const onClose = vi.fn();
    render(
      <ModalDialog isOpen={true} onClose={onClose} title="Evidence Modal">
        <p>Selectable modal text</p>
      </ModalDialog>,
    );

    const dialog = document.querySelector('dialog')!;
    vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      top: 100,
      right: 500,
      bottom: 400,
      width: 400,
      height: 300,
      x: 100,
      y: 100,
      toJSON: () => ({}),
    });

    // 1) Press INSIDE (250, 200) and release OUTSIDE (20, 20): must NOT dismiss!
    fireEvent.pointerDown(dialog, { clientX: 250, clientY: 200 });
    fireEvent.pointerUp(dialog, { clientX: 20, clientY: 20 });
    expect(onClose).not.toHaveBeenCalled();

    // 2) Press OUTSIDE (20, 20) and release OUTSIDE (25, 25): MUST light-dismiss!
    fireEvent.pointerDown(dialog, { clientX: 20, clientY: 20 });
    fireEvent.pointerUp(dialog, { clientX: 25, clientY: 25 });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
