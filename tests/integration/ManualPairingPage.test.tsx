import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HashRouter } from 'react-router-dom';
import { DropLinkSessionProvider } from '@/hooks/useDropLinkSession';
import { ManualPairingPage } from '@/pages/ManualPairingPage';

describe('ManualPairingPage integration', () => {
  it('explains two-way exchange and validates invalid Offer JSON clearly', async () => {
    const user = userEvent.setup();

    render(
      <DropLinkSessionProvider>
        <HashRouter>
          <ManualPairingPage />
        </HashRouter>
      </DropLinkSessionProvider>,
    );

    expect(screen.getByText(/dua arah/i)).toBeInTheDocument();

    const receiverTab = screen.getByRole('tab', { name: /Perangkat Penerima/i });
    await user.click(receiverTab);

    const textarea = screen.getByPlaceholderText(/Tempel JSON Offer/i);
    await user.type(textarea, '{{not-valid-json');

    const submitBtn = screen.getByRole('button', { name: /Buat Answer/i });
    await user.click(submitBtn);

    expect(await screen.findByRole('alert')).toHaveTextContent(/Format data tidak valid/i);
  });
});
