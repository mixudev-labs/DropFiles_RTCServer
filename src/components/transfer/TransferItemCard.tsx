import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  HardDriveDownload,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Progress } from '@/components/ui/Progress';
import { MEMORY_FALLBACK_ADVISORY_BYTES } from '@/config/constants';
import type { FileTransferItem } from '@/types/transfer';
import {
  formatBytes,
  formatDuration,
  formatSpeed,
  hasFileSystemAccessSupport,
} from '@/utils/format';
import { FileIcon } from './FileIcon';

interface TransferItemCardProps {
  item: FileTransferItem;
  onPause: (fileId: string) => void;
  onResume: (fileId: string) => void;
  onCancel: (fileId: string) => void;
  onRemove: (fileId: string) => void;
  onRetry: (fileId: string) => void;
  onAccept: (fileId: string, useFilePicker?: boolean) => void;
  onReject: (fileId: string) => void;
}

export function TransferItemCard({
  item,
  onPause,
  onResume,
  onCancel,
  onRemove,
  onRetry,
  onAccept,
  onReject,
}: TransferItemCardProps) {
  const percent =
    item.fileSize > 0
      ? Math.min(100, Math.round((item.bytesTransferred / item.fileSize) * 100))
      : item.status === 'completed'
        ? 100
        : 0;

  const canPickSaveLocation = hasFileSystemAccessSupport();
  const isActiveProgress =
    item.status === 'transferring' ||
    item.status === 'paused' ||
    item.status === 'verifying';

  const statusBadge = (() => {
    switch (item.status) {
      case 'queued':
        return <Badge variant="neutral">Antrean</Badge>;
      case 'offering':
        return (
          <Badge variant="info">
            {item.direction === 'receive' ? 'Masuk' : 'Menunggu'}
          </Badge>
        );
      case 'accepted':
        return <Badge variant="info">Disetujui</Badge>;
      case 'transferring':
        return <Badge variant="info">Transfer</Badge>;
      case 'paused':
        return <Badge variant="warning">Dijeda</Badge>;
      case 'verifying':
        return <Badge variant="info">Verifikasi</Badge>;
      case 'completed':
        return (
          <Badge variant="success">
            <CheckCircle2 className="h-3 w-3" />
            Selesai
          </Badge>
        );
      case 'rejected':
        return <Badge variant="danger">Ditolak</Badge>;
      case 'cancelled':
        return <Badge variant="warning">Dibatalkan</Badge>;
      case 'failed':
        return <Badge variant="danger">Gagal</Badge>;
    }
  })();

  return (
    <div className="rounded-2xl border border-[var(--dl-border)] bg-[var(--dl-surface)] px-4 py-3.5 transition-colors hover:border-[var(--dl-border-strong)]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {/* Left: File Icon + Name + Compact Meta */}
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--dl-surface-muted)] text-[var(--dl-primary)] border border-[var(--dl-border)]/60">
            <FileIcon fileName={item.sanitizedFileName} className="h-5 w-5" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <p className="truncate font-semibold text-sm text-[var(--dl-text)] max-w-full">
                {item.sanitizedFileName}
              </p>
              {statusBadge}
              {item.verificationStatus === 'verified' && (
                <Badge variant="success">
                  <ShieldCheck className="h-3 w-3" />
                  Verified (SHA-256)
                </Badge>
              )}
              {item.verificationStatus === 'failed' && (
                <Badge variant="danger">
                  <ShieldAlert className="h-3 w-3" />
                  Verification Failed
                </Badge>
              )}
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--dl-muted)] tabular-nums">
              <span>{formatBytes(item.fileSize)}</span>

              {(item.status === 'transferring' || item.status === 'paused') && (
                <>
                  <span>•</span>
                  <span>{formatSpeed(item.speedBytesPerSec)}</span>
                  <span>•</span>
                  <span>Sisa {formatDuration(item.etaSeconds)}</span>
                </>
              )}

              {item.storageMode && item.direction === 'receive' && (
                <>
                  <span>•</span>
                  <span>
                    {item.storageMode === 'fs-access'
                      ? 'Direct Disk'
                      : item.storageMode === 'opfs'
                        ? 'OPFS'
                        : 'Memory'}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right: Compact Progress + Inline Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 sm:justify-end shrink-0">
          {isActiveProgress && (
            <div
              className="flex items-center gap-2 rounded-xl border border-[var(--dl-border)] bg-[var(--dl-surface-muted)] px-2.5 py-1.5"
              title={`${item.chunksTransferred} / ${item.totalChunks} chunk`}
            >
              <Progress
                value={percent}
                label={`Progress ${item.sanitizedFileName}`}
                className="h-1.5 w-20 sm:w-24 border-0 bg-[var(--dl-border)]/70"
              />
              <span className="text-xs font-semibold text-[var(--dl-text)] tabular-nums min-w-[2.25rem] text-right">
                {percent}%
              </span>
            </div>
          )}

          {item.direction === 'receive' && item.status === 'offering' && (
            <>
              <Button size="sm" variant="primary" onClick={() => onAccept(item.fileId, false)}>
                <Check className="h-3.5 w-3.5" />
                Accept
              </Button>
              {canPickSaveLocation && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onAccept(item.fileId, true)}
                  title="Simpan langsung ke lokasi pilihan"
                >
                  <HardDriveDownload className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Simpan ke...</span>
                </Button>
              )}
              <Button size="sm" variant="danger" onClick={() => onReject(item.fileId)}>
                <X className="h-3.5 w-3.5" />
                Reject
              </Button>
            </>
          )}

          {item.direction === 'send' && item.status === 'queued' && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onRemove(item.fileId)}
              aria-label={`Hapus ${item.sanitizedFileName} dari antrean`}
              title="Hapus dari Antrean"
            >
              <Trash2 className="h-4 w-4" />
              <span className="sm:hidden">Hapus</span>
            </Button>
          )}

          {item.direction === 'send' && item.status === 'transferring' && (
            <Button size="sm" variant="secondary" onClick={() => onPause(item.fileId)}>
              <Pause className="h-3.5 w-3.5" />
              Pause
            </Button>
          )}

          {item.direction === 'send' && item.status === 'paused' && (
            <Button size="sm" variant="primary" onClick={() => onResume(item.fileId)}>
              <Play className="h-3.5 w-3.5" />
              Resume
            </Button>
          )}

          {(item.status === 'transferring' ||
            item.status === 'paused' ||
            item.status === 'offering') &&
            item.direction === 'send' && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onCancel(item.fileId)}
                aria-label={`Batalkan ${item.sanitizedFileName}`}
                title="Cancel"
              >
                <X className="h-4 w-4" />
                <span className="sm:hidden">Cancel</span>
              </Button>
            )}

          {item.direction === 'receive' &&
            (item.status === 'transferring' || item.status === 'paused') && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onCancel(item.fileId)}
                aria-label={`Batalkan ${item.sanitizedFileName}`}
                title="Batalkan"
              >
                <X className="h-4 w-4" />
                <span className="sm:hidden">Batalkan</span>
              </Button>
            )}

          {item.direction === 'send' &&
            (item.status === 'failed' || item.status === 'cancelled') && (
              <Button size="sm" variant="secondary" onClick={() => onRetry(item.fileId)}>
                <RotateCcw className="h-3.5 w-3.5" />
                Coba Lagi
              </Button>
            )}

          {item.direction === 'receive' &&
            item.status === 'completed' &&
            item.verificationStatus === 'verified' &&
            item.downloadUrl && (
              <a
                href={item.downloadUrl}
                download={item.sanitizedFileName}
                className="inline-flex min-h-[40px] sm:min-h-[36px] items-center justify-center gap-1.5 rounded-xl bg-[var(--dl-primary)] px-3.5 text-sm font-semibold text-[var(--dl-primary-fg)] hover:bg-[var(--dl-primary-hover)] transition-colors shadow-sm no-underline"
              >
                <Download className="h-3.5 w-3.5" />
                Download File
              </a>
            )}

          {item.direction === 'receive' &&
            item.status === 'completed' &&
            item.savedDirectly && (
              <span className="text-xs font-medium text-[var(--dl-success)]">
                Tersimpan di disk
              </span>
            )}
        </div>
      </div>

      {/* Conditional Notices (only shown when relevant) */}
      {item.direction === 'receive' &&
        item.status === 'offering' &&
        item.fileSize > MEMORY_FALLBACK_ADVISORY_BYTES && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              File besar ({formatBytes(item.fileSize)}). Disarankan pakai{' '}
              <strong>Simpan ke...</strong> agar tidak membebani memori browser.
            </span>
          </div>
        )}

      {item.error && (
        <p className="mt-2.5 text-xs font-semibold text-[var(--dl-danger-text)]">
          {item.error}
        </p>
      )}
    </div>
  );
}
