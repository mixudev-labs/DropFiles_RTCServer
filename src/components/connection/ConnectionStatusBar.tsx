import { Laptop, Power, Radio, ShieldCheck, Smartphone, Wifi } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import type { WebRTCServiceSnapshot } from '@/services/webrtc/WebRTCService';
import type { IceMode } from '@/types/session';

interface ConnectionStatusBarProps {
  snapshot: WebRTCServiceSnapshot;
  onIceModeChange?: (mode: IceMode) => void;
  onEndSession: () => void;
  allowModeChange?: boolean;
}

export function ConnectionStatusBar({
  snapshot,
  onIceModeChange,
  onEndSession,
  allowModeChange = false,
}: ConnectionStatusBarProps) {
  const { connectionState, transportPath, remoteDevice, iceMode, iceConfig } = snapshot;

  const stateBadgeVariant =
    connectionState === 'Connected'
      ? 'success'
      : connectionState === 'Failed' || connectionState === 'Closed'
        ? 'danger'
        : connectionState === 'Reconnecting' || connectionState === 'Disconnected'
          ? 'warning'
          : 'info';

  const transportLabel =
    transportPath === 'direct-p2p'
      ? 'Direct P2P'
      : transportPath === 'turn-relay'
        ? 'TURN Relay'
        : transportPath === 'connecting'
          ? 'Connecting'
          : transportPath === 'failed'
            ? 'Failed'
            : 'Menunggu';

  const transportVariant =
    transportPath === 'direct-p2p'
      ? 'success'
      : transportPath === 'turn-relay'
        ? 'warning'
        : transportPath === 'failed'
          ? 'danger'
          : 'neutral';

  const isMobileRemote =
    remoteDevice?.platform === 'Android' || remoteDevice?.platform === 'iOS';

  return (
    <div className="rounded-2xl border border-[var(--dl-border)] bg-[var(--dl-surface)] p-4 sm:p-5">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <Badge variant={stateBadgeVariant}>
            <span
              className={`h-2 w-2 rounded-full ${
                connectionState === 'Connected'
                  ? 'bg-emerald-500'
                  : connectionState === 'Failed'
                    ? 'bg-rose-500'
                    : 'bg-current animate-pulse-subtle'
              }`}
            />
            {connectionState}
          </Badge>

          <Badge variant={transportVariant}>
            {transportPath === 'turn-relay' ? (
              <Radio className="h-3.5 w-3.5" />
            ) : (
              <Wifi className="h-3.5 w-3.5" />
            )}
            {transportLabel}
          </Badge>

          {connectionState === 'Connected' && (
            <Badge variant="neutral">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--dl-secondary)]" />
              DTLS Encrypted
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {remoteDevice && (
            <div className="flex items-center gap-2 rounded-xl border border-[var(--dl-border)] bg-[var(--dl-surface-muted)] px-3 py-1.5 text-xs font-medium">
              {isMobileRemote ? (
                <Smartphone className="h-4 w-4 text-[var(--dl-primary)]" />
              ) : (
                <Laptop className="h-4 w-4 text-[var(--dl-primary)]" />
              )}
              <span>{remoteDevice.deviceName}</span>
            </div>
          )}

          {allowModeChange && onIceModeChange && (
            <div
              className="inline-flex rounded-xl border border-[var(--dl-border)] bg-[var(--dl-surface-muted)] p-0.5 text-xs"
              role="group"
              aria-label="Mode Konektivitas ICE"
            >
              <button
                type="button"
                onClick={() => onIceModeChange('best-connectivity')}
                className={`rounded-lg px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                  iceMode === 'best-connectivity'
                    ? 'bg-[var(--dl-surface)] text-[var(--dl-primary)] shadow-xs'
                    : 'text-[var(--dl-muted)] hover:text-[var(--dl-text)]'
                }`}
              >
                Best Connectivity
              </button>
              <button
                type="button"
                onClick={() => onIceModeChange('direct-only')}
                className={`rounded-lg px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                  iceMode === 'direct-only'
                    ? 'bg-[var(--dl-surface)] text-[var(--dl-primary)] shadow-xs'
                    : 'text-[var(--dl-muted)] hover:text-[var(--dl-text)]'
                }`}
              >
                Direct Only
              </button>
            </div>
          )}

          <Button variant="secondary" size="sm" onClick={onEndSession}>
            <Power className="h-4 w-4 text-[var(--dl-danger-text)]" />
            End Session
          </Button>
        </div>
      </div>

      {transportPath === 'turn-relay' && (
        <p className="mt-3 text-xs font-medium text-amber-800 dark:text-amber-200">
          Koneksi saat ini melewati server relay TURN karena jalur langsung diblokir NAT/firewall.
          Data tetap terenkripsi DTLS end-to-end antar browser.
        </p>
      )}

      {!iceConfig.turnConfigured && iceMode === 'best-connectivity' && connectionState !== 'Connected' && (
        <p className="mt-3 text-xs text-[var(--dl-muted)]">
          Server TURN belum dikonfigurasi (STUN-only aktif). Koneksi lintas jaringan dengan NAT ketat
          mungkin memerlukan TURN.
        </p>
      )}
    </div>
  );
}
