import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App foundation shell', () => {
  it('renders semantic NYPD 99th Precinct landmarks, skip link, and catalog counts', () => {
    render(<App />);

    expect(screen.getByRole('link', { name: /skip to case file/i })).toHaveAttribute(
      'href',
      '#main-case-file',
    );
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-case-file');
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: /title of your guess tape/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('153').length).toBeGreaterThanOrEqual(1);
  });
});
