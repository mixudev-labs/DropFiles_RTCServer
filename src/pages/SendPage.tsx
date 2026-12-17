import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  Laptop,
  Loader2,
  QrCode,
  RefreshCw,
  Share2,
  ShieldAlert,
  X,
} from 'lucide-react';
import { ConnectionStatusBar } from '@/components/connection/ConnectionStatusBar';
import { QrCodeCard } from '@/components/connection/QrCodeCard';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { isPusherConfigured } from '@/config/env';
import { TransferWorkspace } from '@/features/transfer/TransferWorkspace';
import { useDropLinkSession } from '@/hooks/useDropLinkSession';
import { formatCountdown } from '@/utils/format';

export function SendPage() {
  const navigate = useNavigate();
  const {
    snapshot,
    session,
    invitationUrl,
    pendingPeerApproval,
    requirePeerApproval,
    setRequirePeerApproval,
    respondToPeerApproval,
    setIceMode,
    createSendSession,
    endSession,
  } = useDropLinkSession();

  const [creating, setCreating] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [countdown, setCountdown] = useState('15:00');
  const initializedRef = useRef(false);

  const pusherReady = isPusherConfigured();
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const startNewSession = async () => {
    setCreating(true);
    setSetupError(null);
    try {
      await createSendSession();
    } catch (err) {
      const msg =
        err instanceof Error && err.message !== 'PUSHER_NOT_CONFIGURED'
          ? err.message
          : 'Signaling otomatis (Pusher) belum dikonfigurasi pada environment.';
      setSetupError(msg);
    } finally {
      setCreating(false);
    }
  };

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    if (
      pusherReady &&
      (!session || session.role !== 'sender') &&
      snapshot.connectionState === 'Idle'
    ) {
      void startNewSession();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!session) return;
    const update = () => {
      setCountdown(formatCountdown(session.expiresAt));
      if (Date.now() >= session.expiresAt && snapshot.connectionState !== 'Connected') {
        void endSession();
        setSetupError('Sesi undangan telah kedaluwarsa. Buat sesi baru untuk melanjutkan.');
      }
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [session, snapshot.connectionState, endSession]);

  const handleCopyLink = async () => {
    if (!invitationUrl) return;
    try {
      await navigator.clipboard.writeText(invitationUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleNativeShare = async () => {
    if (!invitationUrl || !canNativeShare) return;
    try {
      await navigator.share({
        title: 'Undangan DropLink P2P',
        text: 'Scan atau buka link ini untuk langsung terhubung ke perangkat saya.',
        url: invitationUrl,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  if (snapshot.connectionState === 'Connected') {
    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold text-[var(--dl-text)]">Perangkat Terhubung</h1>
          <p className="text-sm text-[var(--dl-muted)]">
            Kirim file dari perangkat ini atau terima file langsung dari perangkat lawan.
          </p>
        </div>
        <TransferWorkspace role="sender" onSessionEnded={() => navigate('/')} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--dl-text)]">
            Create Pairing
          </h1>
          <p className="mt-1 text-sm text-[var(--dl-muted)]">
            Pindai QR Code ini dari HP untuk langsung terhubung tanpa langkah tambahan.
          </p>
        </div>
        {session && (
          <Badge variant="neutral" className="self-start sm:self-auto px-3 py-1.5">
            <Clock className="h-3.5 w-3.5 text-[var(--dl-primary)]" />
            Berlaku {countdown}
          </Badge>
        )}
      </div>

      {!pusherReady && (
        <Card className="border-amber-300 dark:border-amber-800">
          <CardContent className="p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
              <div className="space-y-1.5">
                <h2 className="font-semibold text-base text-[var(--dl-text)]">
                  Signaling Otomatis Belum Dikonfigurasi
                </h2>
                <p className="text-sm text-[var(--dl-muted)] leading-relaxed">
                  Gunakan <strong>Manual Pairing</strong> jika Pusher belum tersedia.
                </p>
              </div>
            </div>
            <Link to="/manual" className="no-underline inline-block">
              <Button variant="primary">
                <QrCode className="h-4 w-4" />
                Buka Manual Pairing
              </Button>
            </Link>
          </CardContent>
        </Card>
      )}

      {pusherReady && session && (
        <ConnectionStatusBar
          snapshot={snapshot}
          onIceModeChange={setIceMode}
          onEndSession={() => void endSession().then(() => navigate('/'))}
          allowModeChange
        />
      )}

      {pendingPeerApproval && (
        <Card className="border-[var(--dl-secondary)] bg-[var(--dl-secondary)]/8">
          <CardContent className="p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <ShieldAlert className="h-5 w-5 shrink-0 text-[var(--dl-primary)] mt-0.5" />
                <div>
                  <h2 className="font-semibold text-base text-[var(--dl-text)]">
                    Perangkat Meminta Bergabung
                  </h2>
                  <p className="text-sm text-[var(--dl-muted)]">
                    <strong>{pendingPeerApproval.device.deviceName}</strong> ingin terhubung ke
                    sesi ini.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button variant="primary" onClick={() => respondToPeerApproval(true)}>
                  <Check className="h-4 w-4" />
                  Izinkan
                </Button>
                <Button variant="danger" onClick={() => respondToPeerApproval(false)}>
                  <X className="h-4 w-4" />
                  Tolak
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {creating && (
        <Card>
          <CardContent className="p-10 flex flex-col items-center justify-center gap-3 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-[var(--dl-secondary)]" />
            <p className="font-medium text-[var(--dl-text)]">Membuat QR Pairing terenkripsi...</p>
          </CardContent>
        </Card>
      )}

      {setupError && pusherReady && (
        <Card className="border-rose-300 dark:border-rose-800">
          <CardContent className="p-6 space-y-4">
            <p className="text-sm font-medium text-[#c4314b] dark:text-rose-400">{setupError}</p>
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => void startNewSession()}>
                <RefreshCw className="h-4 w-4" />
                Buat Sesi Baru
              </Button>
              <Link to="/manual" className="no-underline">
                <Button variant="secondary">Mode Manual</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      {!creating && invitationUrl && (
        <Card>
          <CardContent className="p-6 sm:p-8">
            <div className="grid gap-8 md:grid-cols-[260px_1fr] items-center">
              <div className="flex flex-col items-center gap-2.5">
                <QrCodeCard value={invitationUrl} size={236} />
                <span className="text-xs text-[var(--dl-muted)] text-center">
                  Scan dengan kamera HP atau menu Pairing
                </span>
              </div>

              <div className="space-y-4 min-w-0">
                <div className="space-y-2">
                  <Badge variant="info">
                    <Laptop className="h-3.5 w-3.5" />
                    {snapshot.connectionState === 'Waiting For Peer'
                      ? 'Menunggu HP memindai QR...'
                      : snapshot.connectionState}
                  </Badge>
                  <h2 className="text-xl font-semibold text-[var(--dl-text)]">
                    Scan sekali dari perangkat kedua
                  </h2>
                  <p className="text-sm text-[var(--dl-muted)] leading-relaxed">
                    Begitu QR dipindai, kedua perangkat langsung terhubung lewat WebRTC DTLS dan
                    bisa saling mengirim file dua arah (Laptop ↔ HP).
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--dl-border)] bg-[var(--dl-surface-muted)] p-3 font-mono text-xs break-all text-[var(--dl-text)] select-all">
                  {invitationUrl}
                </div>

                <label className="flex items-center gap-2 text-xs text-[var(--dl-muted)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={requirePeerApproval}
                    onChange={(e) => setRequirePeerApproval(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--dl-primary)]"
                  />
                  <span>Minta konfirmasi manual sebelum perangkat kedua terhubung</span>
                </label>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <Button variant="primary" onClick={() => void handleCopyLink()}>
                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    {copied ? 'Link Disalin' : 'Copy Link'}
                  </Button>

                  {canNativeShare && (
                    <Button variant="secondary" onClick={() => void handleNativeShare()}>
                      <Share2 className="h-4 w-4" />
                      Bagikan
                    </Button>
                  )}

                  <Button
                    variant="ghost"
                    onClick={() => {
                      void endSession().then(() => navigate('/'));
                    }}
                  >
                    <X className="h-4 w-4" />
                    Batal
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
