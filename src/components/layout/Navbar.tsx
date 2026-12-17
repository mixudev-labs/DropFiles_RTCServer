import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowLeftRight,
  Home,
  Moon,
  QrCode,
  ScanLine,
  Shield,
  Sun,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { PrivacyDialog } from '@/components/feedback/PrivacyDialog';
import { useDropLinkSession } from '@/hooks/useDropLinkSession';
import { cn } from '@/utils/cn';

const NAV_ITEMS = [
  { to: '/', label: 'Beranda', icon: Home, match: (p: string) => p === '/' },
  {
    to: '/send',
    label: 'Create Pairing',
    icon: QrCode,
    match: (p: string) => p.startsWith('/send'),
  },
  {
    to: '/receive',
    label: 'Pairing',
    icon: ScanLine,
    match: (p: string) => p.startsWith('/receive') || p.startsWith('/join'),
  },
];

export function Navbar() {
  const { darkMode, toggleDarkMode, snapshot } = useDropLinkSession();
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const location = useLocation();

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[var(--dl-border)] bg-[var(--dl-surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1140px] items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            to="/"
            className="flex items-center gap-2.5 text-[var(--dl-text)] no-underline group shrink-0"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--dl-primary)] text-[var(--dl-primary-fg)] shadow-xs transition-transform duration-150 group-hover:scale-105">
              <ArrowLeftRight className="h-4 w-4" />
            </span>
            <span className="text-base sm:text-lg font-bold tracking-tight">DropLink</span>
          </Link>

          {/* Desktop Primary Segmented Nav */}
          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center gap-1 rounded-xl border border-[var(--dl-border)] bg-[var(--dl-surface-muted)] p-1"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = item.match(location.pathname);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors duration-150 no-underline min-h-[36px]',
                    active
                      ? 'bg-[var(--dl-surface)] text-[var(--dl-primary)] shadow-xs font-semibold border border-[var(--dl-border)]/70'
                      : 'text-[var(--dl-muted)] hover:text-[var(--dl-text)]',
                  )}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Utility Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {snapshot.connectionState === 'Connected' && location.pathname !== '/transfer' && (
              <Link to="/transfer" className="no-underline">
                <Button variant="accent" size="sm">
                  <span className="h-2 w-2 rounded-full bg-current animate-pulse" />
                  Sesi Aktif
                </Button>
              </Link>
            )}

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setPrivacyOpen(true)}
              aria-label="Informasi privasi dan keamanan"
              className="px-2.5 sm:px-3"
            >
              <Shield className="h-4 w-4 text-[var(--dl-primary)]" />
              <span className="hidden sm:inline">Privasi</span>
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={toggleDarkMode}
              aria-label={darkMode ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              title={darkMode ? 'Beralih ke Mode Terang' : 'Beralih ke Mode Gelap'}
              className="px-2.5 sm:px-3"
            >
              {darkMode ? (
                <>
                  <Sun className="h-4 w-4 text-amber-300" />
                  <span className="hidden lg:inline text-xs">Terang</span>
                </>
              ) : (
                <>
                  <Moon className="h-4 w-4 text-[var(--dl-primary)]" />
                  <span className="hidden lg:inline text-xs">Gelap</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </header>

      <PrivacyDialog open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
    </>
  );
}
