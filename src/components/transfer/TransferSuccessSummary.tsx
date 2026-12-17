import { CheckCircle2, Download, PlusCircle, Power, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import type { FileTransferItem } from '@/types/transfer';
import { formatBytes, formatDuration, formatSpeed } from '@/utils/format';

interface TransferSuccessSummaryProps {
  completedItems: FileTransferItem[];
  onSendAnother?: () => void;
  onEndSession: () => void;
}

export function TransferSuccessSummary({
  completedItems,
  onSendAnother,
  onEndSession,
}: TransferSuccessSummaryProps) {
  if (completedItems.length === 0) return null;

  const latest = completedItems[completedItems.length - 1];
  const durationSeconds =
    latest.startedAt && latest.completedAt
      ? Math.max(0.1, (latest.completedAt - latest.startedAt) / 1000)
      : null;
  const averageSpeed =
    durationSeconds && latest.fileSize > 0 ? latest.fileSize / durationSeconds : 0;

  return (
    <Card className="border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/40 dark:bg-emerald-950/20">
      <CardContent className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[var(--dl-text)]">
                Transfer Berhasil & Terverifikasi
              </h3>
              <p className="mt-0.5 text-sm text-[var(--dl-muted)]">
                {latest.sanitizedFileName} ({formatBytes(latest.fileSize)})
              </p>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--dl-muted)]">
                <span>Waktu: {formatDuration(durationSeconds)}</span>
                <span>Kecepatan rata-rata: {formatSpeed(averageSpeed)}</span>
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-medium">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  SHA-256 Verified
                </span>
              </div>
              {latest.actualChecksum && (
                <p className="mt-1.5 font-mono text-[11px] text-[var(--dl-muted)] break-all">
                  SHA-256: {latest.actualChecksum}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {latest.direction === 'receive' && latest.downloadUrl && (
              <a
                href={latest.downloadUrl}
                download={latest.sanitizedFileName}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--dl-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dl-primary-fg)] hover:bg-[var(--dl-primary-hover)] shadow-sm transition-colors no-underline"
              >
                <Download className="h-4 w-4" />
                Download
              </a>
            )}
            {onSendAnother && (
              <Button variant="secondary" size="sm" onClick={onSendAnother}>
                <PlusCircle className="h-4 w-4" />
                Kirim File Lain
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={onEndSession}>
              <Power className="h-4 w-4" />
              End Session
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
