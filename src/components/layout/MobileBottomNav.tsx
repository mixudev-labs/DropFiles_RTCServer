import { Link, useLocation } from 'react-router-dom';
import { Home, QrCode, ScanLine } from 'lucide-react';
import { cn } from '@/utils/cn';

const MOBILE_TABS = [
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

export function MobileBottomNav() {
  const location = useLocation();

  return (
    <nav
      aria-label="Navigasi seluler"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[var(--dl-border)] bg-[var(--dl-surface)]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-3 gap-1 px-2 py-1.5">
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = tab.match(location.pathname);
          return (
            <Link
              key={tab.to}
              to={tab.to}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex flex-col items-center justify-center gap-1 rounded-xl min-h-[48px] py-1.5 px-1 text-[11px] font-medium transition-colors duration-150 no-underline',
                active
                  ? 'bg-[var(--dl-surface-muted)] text-[var(--dl-primary)] font-semibold'
                  : 'text-[var(--dl-muted)] hover:text-[var(--dl-text)]',
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
