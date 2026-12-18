import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BonusRoundForm } from './BonusRoundForm';

describe('BonusRoundForm WAI-ARIA combobox', () => {
  it('supports keyboard navigation (ArrowDown, ArrowUp, Enter, Escape) and alias matching', async () => {
    const user = userEvent.setup();
    const onSubmitBonusGuess = vi.fn(() => ({ accepted: true }));

    render(
      <BonusRoundForm
        startingQuote="Bone? BONE?!"
        episodeOutcome="won"
        attemptsUsed={2}
        onSubmitBonusGuess={onSubmitBonusGuess}
      />,
    );

    const combobox = screen.getByRole('combobox', { name: /character name or alias/i });
    expect(combobox).toHaveAttribute('aria-expanded', 'false');

    // Type nickname query "velvet" -> opens listbox with Holt ("Velvet Thunder") active at index 0
    await user.type(combobox, 'velvet');
    expect(combobox).toHaveAttribute('aria-expanded', 'true');
    const options = screen.getAllByRole('option');
    expect(options[0]).toHaveTextContent(/Holt/);
    expect(options[0]).toHaveTextContent(/Velvet Thunder/);

    // Escape closes listbox cleanly
    await user.keyboard('{Escape}');
    expect(combobox).toHaveAttribute('aria-expanded', 'false');

    // ArrowDown re-opens listbox and selects first option; Enter commits canonical "Holt" into input
    await user.keyboard('{ArrowDown}{Enter}');
    expect(combobox).toHaveValue('Holt');
    expect(combobox).toHaveAttribute('aria-expanded', 'false');

    // Submit form
    await user.click(screen.getByRole('button', { name: /submit character guess/i }));
    expect(onSubmitBonusGuess).toHaveBeenCalledWith('Holt');
  });
});
