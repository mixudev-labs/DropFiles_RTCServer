import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Info,
  Loader2,
  QrCode,
  Upload,
} from 'lucide-react';
import { ConnectionStatusBar } from '@/components/connection/ConnectionStatusBar';
import { QrCodeCard } from '@/components/connection/QrCodeCard';
import { QrScannerModal } from '@/components/connection/QrScannerModal';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { TransferWorkspace } from '@/features/transfer/TransferWorkspace';
import { useDropLinkSession } from '@/hooks/useDropLinkSession';

function downloadJsonFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function ManualPairingPage() {
  const navigate = useNavigate();
  const {
    snapshot,
    createManualOffer,
    acceptManualOffer,
    acceptManualAnswer,
    setIceMode,
    endSession,
  } = useDropLinkSession();

  const [roleTab, setRoleTab] = useState<'sender' | 'receiver'>('sender');
  const [offerBundle, setOfferBundle] = useState('');
  const [answerInput, setAnswerInput] = useState('');
  const [remoteOfferInput, setRemoteOfferInput] = useState('');
  const [generatedAnswer, setGeneratedAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'offer' | 'answer' | null>(null);
  const [scannerTarget, setScannerTarget] = useState<'offer' | 'answer' | null>(null);

  if (snapshot.connectionState === 'Connected') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[var(--dl-text)]">
            Transfer Aktif (Manual Pairing)
          </h1>
          <p className="text-sm text-[var(--dl-muted)]">
            Koneksi peer-to-peer berhasil dibuat tanpa server signaling pihak ketiga.
          </p>
        </div>
        <TransferWorkspace role={roleTab} onSessionEnded={() => navigate('/')} />
      </div>
    );
  }

  const handleCopy = async (text: string, key: 'offer' | 'answer') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleImportJsonFile = async (
    file: File | undefined,
    target: 'offer' | 'answer',
  ) => {
    if (!file) return;
    const text = await file.text();
    if (target === 'offer') {
      setRemoteOfferInput(text);
    } else {
      setAnswerInput(text);
    }
  };

  const handleCreateOffer = async () => {
    setError(null);
    setBusy(true);
    try {
      const { offerBundle: bundle } = await createManualOffer();
      setOfferBundle(bundle);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat Offer WebRTC.');
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptOffer = async () => {
    setError(null);
    setBusy(true);
    try {
      const answer = await acceptManualOffer(remoteOfferInput);
      setGeneratedAnswer(answer);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Offer tidak valid.');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyAnswer = async () => {
    setError(null);
    setBusy(true);
    try {
      await acceptManualAnswer(answerInput);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Answer tidak valid.');
    } finally {
      setBusy(false);
    }
  };

  const step1Done =
    roleTab === 'sender' ? Boolean(offerBundle) : Boolean(generatedAnswer);
  const step2Done =
    roleTab === 'sender'
      ? Boolean(answerInput.trim()) && snapshot.connectionState === 'Connecting'
      : Boolean(generatedAnswer);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--dl-text)]">
            Manual Pairing
          </h1>
          <Badge variant="neutral">Tanpa Server Signaling</Badge>
        </div>
        <p className="text-sm text-[var(--dl-muted)] leading-relaxed">
          Mode manual melakukan pertukaran koneksi WebRTC <strong>dua arah</strong> langsung antar
          perangkat melalui QR Code, salin teks, atau file JSON.
        </p>
      </div>

      {/* Visual 3-Step Indicator */}
      <ol
        aria-label="Tahapan Manual Pairing"
        className="grid grid-cols-3 gap-2 rounded-2xl border border-[var(--dl-border)] bg-[var(--dl-surface)] p-3 text-xs sm:text-sm"
      >
        <li
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2 px-2 text-center font-semibold ${
            step1Done
              ? 'bg-emerald-100/90 text-emerald-900 border border-emerald-300 dark:bg-emerald-950/80 dark:text-emerald-200 dark:border-emerald-700/80'
              : 'bg-[var(--dl-surface-muted)] text-[var(--dl-primary)] border border-[var(--dl-border)]'
          }`}
        >
          {step1Done && <CheckCircle2 className="h-4 w-4 shrink-0" />}
          <span>{roleTab === 'sender' ? '1. Buat Offer' : '1. Terima Offer'}</span>
        </li>
        <li
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2 px-2 text-center font-semibold ${
            step2Done
              ? 'bg-emerald-100/90 text-emerald-900 border border-emerald-300 dark:bg-emerald-950/80 dark:text-emerald-200 dark:border-emerald-700/80'
              : step1Done
                ? 'bg-[var(--dl-surface-muted)] text-[var(--dl-primary)] border border-[var(--dl-border)]'
                : 'text-[var(--dl-muted)]'
          }`}
        >
          {step2Done && <CheckCircle2 className="h-4 w-4 shrink-0" />}
          <span>{roleTab === 'sender' ? '2. Terima Answer' : '2. Kirim Answer'}</span>
        </li>
        <li className="flex items-center justify-center rounded-xl py-2 px-2 text-center font-semibold text-[var(--dl-muted)]">
          3. Transfer File
        </li>
      </ol>

      <div className="flex items-start gap-3 rounded-2xl border border-[var(--dl-border)] bg-[var(--dl-surface)] p-4 text-xs sm:text-sm text-[var(--dl-muted)]">
        <Info className="h-4 w-4 shrink-0 text-[var(--dl-supporting)] mt-0.5" />
        <span>
          Bundle manual hanya berisi SDP dan kandidat jaringan publik perangkat Anda — tidak ada
          kredensial TURN atau API secret yang disematkan pada QR Code atau JSON.
        </span>
      </div>

      {snapshot.connectionState !== 'Idle' && (
        <ConnectionStatusBar
          snapshot={snapshot}
          onIceModeChange={setIceMode}
          onEndSession={() => void endSession()}
          allowModeChange
        />
      )}

      {/* Role Selector */}
      <div
        role="tablist"
        aria-label="Pilih peran Manual Pairing"
        className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 rounded-2xl border border-[var(--dl-border)] bg-[var(--dl-surface)] p-1.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={roleTab === 'sender'}
          onClick={() => {
            setRoleTab('sender');
            setError(null);
          }}
          className={`min-h-[44px] rounded-xl py-2.5 px-4 text-sm font-semibold transition-colors cursor-pointer ${
            roleTab === 'sender'
              ? 'bg-[var(--dl-primary)] text-[var(--dl-primary-fg)] shadow-xs'
              : 'text-[var(--dl-muted)] hover:text-[var(--dl-text)] hover:bg-[var(--dl-surface-muted)]/60'
          }`}
        >
          1. Perangkat Pengirim (Buat Offer)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={roleTab === 'receiver'}
          onClick={() => {
            setRoleTab('receiver');
            setError(null);
          }}
          className={`min-h-[44px] rounded-xl py-2.5 px-4 text-sm font-semibold transition-colors cursor-pointer ${
            roleTab === 'receiver'
              ? 'bg-[var(--dl-primary)] text-[var(--dl-primary-fg)] shadow-xs'
              : 'text-[var(--dl-muted)] hover:text-[var(--dl-text)] hover:bg-[var(--dl-surface-muted)]/60'
          }`}
        >
          2. Perangkat Penerima (Terima Offer)
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {roleTab === 'sender' ? (
        <div className="space-y-6">
          <Card>
            <CardContent className="p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-base text-[var(--dl-text)]">
                    Langkah A — Buat WebRTC Offer
                  </h2>
                  <p className="text-sm text-[var(--dl-muted)]">
                    Mengumpulkan kandidat ICE hingga siap untuk dipindai atau disalin penerima.
                  </p>
                </div>
                <Button onClick={() => void handleCreateOffer()} disabled={busy}>
                  {busy && !offerBundle ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <QrCode className="h-4 w-4" />
                  )}
                  {offerBundle ? 'Buat Ulang Offer' : 'Buat Offer'}
                </Button>
              </div>

              {offerBundle && (
                <div className="grid gap-6 pt-3 border-t border-[var(--dl-border)] md:grid-cols-[240px_1fr] items-start">
                  <div className="flex flex-col items-center gap-2">
                    <QrCodeCard value={offerBundle} size={220} label="QR Offer Manual Pairing" />
                    <span className="text-xs text-[var(--dl-muted)]">Pindai dari perangkat penerima</span>
                  </div>
                  <div className="space-y-3 min-w-0">
                    <label htmlFor="offer-json-output" className="block text-xs font-semibold text-[var(--dl-text)]">
                      Payload Offer JSON
                    </label>
                    <textarea
                      id="offer-json-output"
                      readOnly
                      rows={4}
                      value={offerBundle}
                      aria-label="Teks Offer JSON"
                      className="w-full rounded-xl border border-[var(--dl-border)] bg-[var(--dl-surface-muted)] p-3 font-mono text-xs text-[var(--dl-text)]"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleCopy(offerBundle, 'offer')}
                      >
                        {copiedKey === 'offer' ? (
                          <Check className="h-4 w-4" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                        {copiedKey === 'offer' ? 'Tersalin' : 'Copy Offer'}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => downloadJsonFile('droplink-offer.json', offerBundle)}
                      >
                        <Download className="h-4 w-4" />
                        Export JSON
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {offerBundle && (
            <Card>
              <CardContent className="p-6 space-y-4">
                <div>
                  <h2 className="font-semibold text-base text-[var(--dl-text)]">
                    Langkah B — Masukkan Answer dari Penerima
                  </h2>
                  <p className="text-sm text-[var(--dl-muted)]">
                    Pindai QR Answer dari perangkat penerima, impor file JSON, atau tempel teks
                    Answer di bawah ini.
                  </p>
                </div>

                <textarea
                  rows={3}
                  value={answerInput}
                  onChange={(e) => setAnswerInput(e.target.value)}
                  placeholder='Tempel JSON Answer ({"protocolVersion":"droplink-manual/1",...}) di sini...'
                  className="w-full rounded-xl border border-[var(--dl-border)] bg-[var(--dl-bg)] p-3 font-mono text-xs text-[var(--dl-text)] placeholder:text-[var(--dl-muted)]/75 focus-visible:border-[var(--dl-secondary)]"
                />

                <div className="flex flex-wrap items-center gap-2.5">
                  <Button
                    variant="primary"
                    disabled={!answerInput.trim() || busy}
                    onClick={() => void handleApplyAnswer()}
                  >
                    <ArrowRight className="h-4 w-4" />
                    Hubungkan Sekarang
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => setScannerTarget('answer')}
                  >
                    <QrCode className="h-4 w-4" />
                    Pindai QR Answer
                  </Button>
                  <label className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--dl-border)] bg-[var(--dl-surface-muted)] px-4 py-2 text-sm font-semibold text-[var(--dl-text)] cursor-pointer hover:border-[var(--dl-border-strong)] transition-colors">
                    <Upload className="h-4 w-4 text-[var(--dl-primary)]" />
                    Import JSON
                    <input
                      type="file"
                      accept=".json,application/json"
                      className="sr-only"
                      onChange={(e) => void handleImportJsonFile(e.target.files?.[0], 'answer')}
                    />
                  </label>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <Card>
            <CardContent className="p-6 space-y-4">
              <div>
                <h2 className="font-semibold text-base text-[var(--dl-text)]">
                  Langkah A — Masukkan Offer dari Pengirim
                </h2>
                <p className="text-sm text-[var(--dl-muted)]">
                  Pindai QR Offer dari perangkat pengirim, unggah file JSON Offer, atau tempel
                  teksnya di bawah ini.
                </p>
              </div>

              <textarea
                rows={3}
                value={remoteOfferInput}
                onChange={(e) => setRemoteOfferInput(e.target.value)}
                placeholder='Tempel JSON Offer ({"protocolVersion":"droplink-manual/1",...}) di sini...'
                className="w-full rounded-xl border border-[var(--dl-border)] bg-[var(--dl-bg)] p-3 font-mono text-xs text-[var(--dl-text)] placeholder:text-[var(--dl-muted)]/75 focus-visible:border-[var(--dl-secondary)]"
              />

              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  variant="primary"
                  disabled={!remoteOfferInput.trim() || busy}
                  onClick={() => void handleAcceptOffer()}
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowRight className="h-4 w-4" />
                  )}
                  Buat Answer
                </Button>
                <Button variant="secondary" onClick={() => setScannerTarget('offer')}>
                  <QrCode className="h-4 w-4" />
                  Pindai QR Offer
                </Button>
                <label className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--dl-border)] bg-[var(--dl-surface-muted)] px-4 py-2 text-sm font-semibold text-[var(--dl-text)] cursor-pointer hover:border-[var(--dl-border-strong)] transition-colors">
                  <Upload className="h-4 w-4 text-[var(--dl-primary)]" />
                  Import JSON
                  <input
                    type="file"
                    accept=".json,application/json"
                    className="sr-only"
                    onChange={(e) => void handleImportJsonFile(e.target.files?.[0], 'offer')}
                  />
                </label>
              </div>
            </CardContent>
          </Card>

          {generatedAnswer && (
            <Card>
              <CardContent className="p-6 space-y-4">
                <div>
                  <h2 className="font-semibold text-base text-[var(--dl-text)]">
                    Langkah B — Kirim Answer ke Pengirim
                  </h2>
                  <p className="text-sm text-[var(--dl-muted)]">
                    Tunjukkan QR Code ini ke perangkat pengirim atau salin teks JSON Answer lalu
                    kirim kembali ke pengirim.
                  </p>
                </div>

                <div className="grid gap-6 pt-2 md:grid-cols-[240px_1fr] items-start">
                  <div className="flex flex-col items-center gap-2">
                    <QrCodeCard value={generatedAnswer} size={220} label="QR Answer Manual Pairing" />
                    <span className="text-xs text-[var(--dl-muted)]">Pindai dari perangkat pengirim</span>
                  </div>
                  <div className="space-y-3 min-w-0">
                    <label htmlFor="answer-json-output" className="block text-xs font-semibold text-[var(--dl-text)]">
                      Payload Answer JSON
                    </label>
                    <textarea
                      id="answer-json-output"
                      readOnly
                      rows={4}
                      value={generatedAnswer}
                      aria-label="Teks Answer JSON"
                      className="w-full rounded-xl border border-[var(--dl-border)] bg-[var(--dl-surface-muted)] p-3 font-mono text-xs text-[var(--dl-text)]"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleCopy(generatedAnswer, 'answer')}
                      >
                        {copiedKey === 'answer' ? (
                          <Check className="h-4 w-4" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                        {copiedKey === 'answer' ? 'Tersalin' : 'Copy Answer'}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => downloadJsonFile('droplink-answer.json', generatedAnswer)}
                      >
                        <Download className="h-4 w-4" />
                        Export JSON
                      </Button>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <QrScannerModal
        open={scannerTarget !== null}
        onClose={() => setScannerTarget(null)}
        title={scannerTarget === 'offer' ? 'Pindai QR Offer' : 'Pindai QR Answer'}
        onScan={(decoded) => {
          if (scannerTarget === 'offer') {
            setRemoteOfferInput(decoded);
          } else if (scannerTarget === 'answer') {
            setAnswerInput(decoded);
          }
        }}
      />
    </div>
  );
}
