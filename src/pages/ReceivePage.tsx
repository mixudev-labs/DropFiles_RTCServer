import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Loader2,
  QrCode,
  ScanLine,
} from 'lucide-react';
import { ConnectionStatusBar } from '@/components/connection/ConnectionStatusBar';
import { QrScannerModal } from '@/components/connection/QrScannerModal';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { TransferWorkspace } from '@/features/transfer/TransferWorkspace';
import { useDropLinkSession } from '@/hooks/useDropLinkSession';
import { SessionManager } from '@/services/security/SessionManager';

function extractSecretFromInput(raw: string): string {
  const trimmed = raw.trim();
  const hashMatch = trimmed.match(/#\/join\/([^\s?#]+)/);
  if (hashMatch?.[1]) {
    return hashMatch[1];
  }
  return trimmed;
}

export function ReceivePage() {
  const { secret: routeSecret } = useParams<{ secret?: string }>();
  const navigate = useNavigate();
  const { snapshot, session, autoSignalingReady, joinReceiveSession, setIceMode, endSession } =
    useDropLinkSession();

  const [manualInput, setManualInput] = useState(routeSecret ?? '');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoJoinedSecretRef = useRef<string | null>(null);

  const activeSecret = routeSecret ?? extractSecretFromInput(manualInput);
  const parsedInvitation = SessionManager.parseInvitationSecret(activeSecret);

  const handleJoin = async (overrideSecret?: string) => {
    const candidate = overrideSecret ?? activeSecret;
    setError(null);
    setJoining(true);
    try {
      await joinReceiveSession(candidate);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal bergabung ke sesi pairing.',
      );
    } finally {
      setJoining(false);
    }
  };

  // Auto-join immediately when opened from a valid QR scan (#/join/:secret)
  useEffect(() => {
    if (!routeSecret || !autoSignalingReady) return;
    if (!SessionManager.parseInvitationSecret(routeSecret)) return;
    if (autoJoinedSecretRef.current === routeSecret) return;
    autoJoinedSecretRef.current = routeSecret;
    void handleJoin(routeSecret);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeSecret, autoSignalingReady]);

  if (snapshot.connectionState === 'Connected') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[var(--dl-text)]">Perangkat Terhubung</h1>
          <p className="text-sm text-[var(--dl-muted)]">
            Anda dapat menerima file atau mengirim file balik langsung ke perangkat lawan.
          </p>
        </div>
        <TransferWorkspace role="receiver" onSessionEnded={() => navigate('/')} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold text-[var(--dl-text)]">
          Pairing Perangkat
        </h1>
        <p className="text-sm text-[var(--dl-muted)]">
          Scan QR dari layar laptop atau tempel link undangan untuk langsung terhubung.
        </p>
      </div>

      {!autoSignalingReady && (
        <Card className="border-amber-300 bg-amber-50/70 dark:border-amber-800/80 dark:bg-amber-950/30">
          <CardContent className="p-5 space-y-3">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 shrink-0 text-[var(--dl-warning)] mt-0.5" />
              <div className="text-sm text-[var(--dl-muted)]">
                <p className="font-semibold text-[var(--dl-text)]">
                  Signaling Otomatis Belum Dikonfigurasi
                </p>
                <p className="mt-1">
                  Gunakan halaman Manual Pairing untuk menghubungkan perangkat tanpa server signaling.
                </p>
              </div>
            </div>
            <Link to="/manual" className="inline-block no-underline">
              <Button size="sm" variant="primary">
                Buka Manual Pairing
              </Button>
            </Link>
          </CardContent>
        </Card>
      )}

      {session && snapshot.connectionState !== 'Idle' && (
        <ConnectionStatusBar
          snapshot={snapshot}
          onIceModeChange={setIceMode}
          onEndSession={() => void endSession().then(() => navigate('/'))}
          allowModeChange
        />
      )}

      {routeSecret && !parsedInvitation && (
        <Card className="border-rose-300 bg-rose-50/70 dark:border-rose-800/80 dark:bg-rose-950/30">
          <CardContent className="p-6 space-y-3">
            <p className="font-semibold text-[var(--dl-danger-text)]">
              Link Undangan Tidak Valid
            </p>
            <p className="text-sm text-[var(--dl-muted)]">
              Token sesi pada QR atau link rusak. Minta perangkat pengirim membuat QR Pairing baru.
            </p>
          </CardContent>
        </Card>
      )}

      {!routeSecret && !session && (
        <Card>
          <CardContent className="p-6 space-y-5">
            <Button
              size="lg"
              variant="primary"
              className="w-full"
              onClick={() => setScannerOpen(true)}
            >
              <ScanLine className="h-5 w-5" />
              Scan QR Pairing
            </Button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-[var(--dl-border)]" />
              <span className="mx-3 shrink text-xs text-[var(--dl-muted)]">atau tempel link</span>
              <div className="flex-grow border-t border-[var(--dl-border)]" />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="receive-link-input"
                  className="text-xs font-semibold text-[var(--dl-text)]"
                >
                  Link Undangan
                </label>
                {manualInput.trim().length > 0 && (
                  <Badge variant={parsedInvitation ? 'success' : 'warning'}>
                    {parsedInvitation ? 'Token Valid' : 'Format Belum Sesuai'}
                  </Badge>
                )}
              </div>
              <input
                id="receive-link-input"
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && parsedInvitation && autoSignalingReady) {
                    void handleJoin();
                  }
                }}
                placeholder="https://.../#/join/..."
                className="min-h-[44px] w-full rounded-xl border border-[var(--dl-border)] bg-[var(--dl-bg)] px-3.5 text-sm text-[var(--dl-text)] placeholder:text-[var(--dl-muted)]/75 focus-visible:border-[var(--dl-secondary)]"
              />
            </div>

            <div className="flex flex-wrap gap-3">
              <Button
                variant="secondary"
                className="flex-1"
                disabled={!parsedInvitation || !autoSignalingReady || joining}
                onClick={() => void handleJoin()}
              >
                {joining ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowRight className="h-4 w-4" />
                )}
                Hubungkan
              </Button>
              <Link to="/manual" className="no-underline">
                <Button variant="ghost">
                  <QrCode className="h-4 w-4" />
                  Manual
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      {(joining ||
        (session &&
          (snapshot.connectionState === 'Creating Session' ||
            snapshot.connectionState === 'Pairing' ||
            snapshot.connectionState === 'Connecting'))) && (
        <Card>
          <CardContent className="p-8 text-center space-y-3">
            <Loader2 className="mx-auto h-7 w-7 animate-spin text-[var(--dl-secondary)]" />
            <p className="font-semibold text-[var(--dl-text)]">
              Menghubungkan ke perangkat lawan...
            </p>
            <p className="text-xs text-[var(--dl-muted)]">
              Membangun jalur WebRTC terenkripsi DTLS. Tidak perlu langkah tambahan.
            </p>
          </CardContent>
        </Card>
      )}

      {(error || snapshot.errorMessage) && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200"
        >
          {error ?? snapshot.errorMessage}
        </div>
      )}

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title="Scan QR Pairing DropLink"
        onScan={(text) => {
          const extracted = extractSecretFromInput(text);
          setManualInput(text);
          if (SessionManager.parseInvitationSecret(extracted) && autoSignalingReady) {
            void handleJoin(extracted);
          }
        }}
      />
    </div>
  );
}
