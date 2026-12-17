import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PrivacyDialog } from '@/components/feedback/PrivacyDialog';

export function Footer() {
  const [privacyOpen, setPrivacyOpen] = useState(false);

  return (
    <footer className="border-t border-[var(--dl-border)] bg-[var(--dl-surface)] py-6 pb-24 md:pb-6 mt-auto">
      <div className="mx-auto flex max-w-[1140px] flex-col gap-3 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 text-xs text-[var(--dl-muted)]">
        <p>
          DropLink — WebRTC Peer-to-Peer File Transfer. Tanpa akun, database, atau penyimpanan file
          di server.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <Link to="/send" className="hover:text-[var(--dl-text)] transition-colors py-1">
            Kirim File
          </Link>
          <Link to="/receive" className="hover:text-[var(--dl-text)] transition-colors py-1">
            Terima File
          </Link>
          <Link to="/manual" className="hover:text-[var(--dl-text)] transition-colors py-1">
            Manual Pairing
          </Link>
          <button
            type="button"
            onClick={() => setPrivacyOpen(true)}
            className="hover:text-[var(--dl-text)] transition-colors cursor-pointer py-1"
          >
            Privasi & Keamanan
          </button>
        </div>
      </div>

      <PrivacyDialog open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
    </footer>
  );
}
