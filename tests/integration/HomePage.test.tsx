import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HashRouter } from 'react-router-dom';
import { DropLinkSessionProvider } from '@/hooks/useDropLinkSession';
import { HomePage } from '@/pages/HomePage';

describe('HomePage integration', () => {
  it('renders centered hero headline, privacy badge, and Create Pairing / Pairing CTAs', () => {
    render(
      <DropLinkSessionProvider>
        <HashRouter>
          <HomePage />
        </HashRouter>
      </DropLinkSessionProvider>,
    );

    expect(
      screen.getByRole('heading', { name: /Kirim file langsung antar perangkat\./i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Private • Peer-to-Peer • No Cloud Storage/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Create Pairing$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Pairing$/i })).toBeInTheDocument();
  });
});
