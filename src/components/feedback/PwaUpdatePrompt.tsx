import { useRegisterSW } from 'virtual:pwa-register/react';
import { RefreshCw, WifiOff, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useDropLinkSession } from '@/hooks/useDropLinkSession';

export function PwaUpdatePrompt() {
  const { isOnline } = useDropLinkSession();
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  return (
    <>
      {!isOnline && (
        <div
          role="status"
          className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs sm:text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
        >
          <div className="mx-auto flex max-w-[1140px] items-center justify-center gap-2 text-center">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>
              Perangkat sedang offline. Signaling otomatis tidak tersedia — gunakan{' '}
              <strong>Manual Pairing</strong> jika kedua perangkat berada pada jaringan lokal yang
              saling terjangkau.
            </span>
          </div>
        </div>
      )}

      {needRefresh && (
        <div
          role="alert"
          className="fixed bottom-4 right-4 z-50 flex max-w-sm items-center gap-3 rounded-2xl border border-[var(--dl-border)] bg-[var(--dl-surface)] p-4 shadow-lg"
        >
          <RefreshCw className="h-5 w-5 shrink-0 text-[var(--dl-secondary)]" />
          <div className="flex-1 text-sm">
            <p className="font-semibold text-[var(--dl-text)]">Pembaruan Tersedia</p>
            <p className="text-xs text-[var(--dl-muted)]">
              Versi baru DropLink siap dimuat.
            </p>
          </div>
          <Button
            size="sm"
            onClick={() => void updateServiceWorker(true)}
            className="shrink-0"
          >
            Muat Ulang
          </Button>
          <button
            type="button"
            onClick={() => setNeedRefresh(false)}
            aria-label="Tutup pemberitahuan pembaruan"
            className="rounded-lg p-1 text-[var(--dl-muted)] hover:bg-[var(--dl-surface-muted)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </>
  );
}
