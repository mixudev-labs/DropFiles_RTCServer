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

  const statusBadge = (() => {
    switch (item.status) {
      case 'queued':
        return <Badge variant="neutral">Dalam Antrean</Badge>;
      case 'offering':
        return (
          <Badge variant="info">
            {item.direction === 'receive' ? 'Menunggu Persetujuan Anda' : 'Menunggu Penerima'}
          </Badge>
        );
      case 'accepted':
        return <Badge variant="info">Disetujui</Badge>;
      case 'transferring':
        return <Badge variant="info">Mengirim • {percent}%</Badge>;
      case 'paused':
        return <Badge variant="warning">Dijeda</Badge>;
      case 'verifying':
        return <Badge variant="info">Memverifikasi SHA-256</Badge>;
      case 'completed':
        return (
          <Badge variant="success">
            <CheckCircle2 className="h-3.5 w-3.5" />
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
    <div className="rounded-2xl border border-[var(--dl-border)] bg-[var(--dl-surface)] p-4 sm:p-5 transition-colors">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--dl-surface-muted)] text-[var(--dl-primary)]">
            <FileIcon fileName={item.sanitizedFileName} className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold text-sm sm:text-base text-[var(--dl-text)]">
              {item.sanitizedFileName}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--dl-muted)]">
              <span>{formatBytes(item.fileSize)}</span>
              {item.status === 'transferring' || item.status === 'paused' ? (
                <>
                  <span>•</span>
                  <span>
                    {formatBytes(item.bytesTransferred)} / {formatBytes(item.fileSize)}
                  </span>
                  <span>•</span>
                  <span>{formatSpeed(item.speedBytesPerSec)}</span>
                  <span>•</span>
                  <span>Sisa {formatDuration(item.etaSeconds)}</span>
                </>
              ) : null}
              {item.storageMode && item.direction === 'receive' && (
                <>
                  <span>•</span>
                  <span>
                    Storage:{' '}
                    {item.storageMode === 'fs-access'
                      ? 'Direct Disk'
                      : item.storageMode === 'opfs'
                        ? 'OPFS Temp'
                        : 'Browser Memory'}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {statusBadge}

          {item.verificationStatus === 'verified' && (
            <Badge variant="success">
              <ShieldCheck className="h-3.5 w-3.5" />
              Verified (SHA-256)
            </Badge>
          )}
          {item.verificationStatus === 'failed' && (
            <Badge variant="danger">
              <ShieldAlert className="h-3.5 w-3.5" />
              Verification Failed
            </Badge>
          )}
        </div>
      </div>

      {(item.status === 'transferring' ||
        item.status === 'paused' ||
        item.status === 'verifying' ||
        item.status === 'completed') && (
        <div className="mt-4 space-y-1.5">
          <Progress value={percent} label={`Progress ${item.sanitizedFileName}`} />
          <div className="flex justify-between text-xs text-[var(--dl-muted)]">
            <span>
              {item.chunksTransferred} / {item.totalChunks} chunk
            </span>
            <span className="font-medium text-[var(--dl-text)]">{percent}%</span>
          </div>
        </div>
      )}

      {item.direction === 'receive' &&
        item.status === 'offering' &&
        item.fileSize > MEMORY_FALLBACK_ADVISORY_BYTES && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              File berukuran besar ({formatBytes(item.fileSize)}). Disarankan memilih{' '}
              <strong>Simpan Langsung</strong> jika browser mendukung File System Access agar tidak
              membebani memori perangkat.
            </span>
          </div>
        )}

      {item.error && (
        <p className="mt-3 text-xs font-medium text-[#c4314b] dark:text-rose-400">
          {item.error}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {item.direction === 'receive' && item.status === 'offering' && (
          <>
            <Button size="sm" variant="primary" onClick={() => onAccept(item.fileId, false)}>
              <Check className="h-4 w-4" />
              Accept
            </Button>
            {canPickSaveLocation && (
              <Button size="sm" variant="secondary" onClick={() => onAccept(item.fileId, true)}>
                <HardDriveDownload className="h-4 w-4" />
                Simpan ke Lokasi...
              </Button>
            )}
            <Button size="sm" variant="danger" onClick={() => onReject(item.fileId)}>
              <X className="h-4 w-4" />
              Reject
            </Button>
          </>
        )}

        {item.direction === 'send' && item.status === 'queued' && (
          <Button size="sm" variant="ghost" onClick={() => onRemove(item.fileId)}>
            <Trash2 className="h-4 w-4" />
            Hapus dari Antrean
          </Button>
        )}

        {item.direction === 'send' && item.status === 'transferring' && (
          <Button size="sm" variant="secondary" onClick={() => onPause(item.fileId)}>
            <Pause className="h-4 w-4" />
            Pause
          </Button>
        )}

        {item.direction === 'send' && item.status === 'paused' && (
          <Button size="sm" variant="primary" onClick={() => onResume(item.fileId)}>
            <Play className="h-4 w-4" />
            Resume
          </Button>
        )}

        {(item.status === 'transferring' ||
          item.status === 'paused' ||
          item.status === 'offering') &&
          item.direction === 'send' && (
            <Button size="sm" variant="ghost" onClick={() => onCancel(item.fileId)}>
              <X className="h-4 w-4" />
              Cancel
            </Button>
          )}

        {item.direction === 'receive' &&
          (item.status === 'transferring' || item.status === 'paused') && (
            <Button size="sm" variant="ghost" onClick={() => onCancel(item.fileId)}>
              <X className="h-4 w-4" />
              Batalkan
            </Button>
          )}

        {item.direction === 'send' &&
          (item.status === 'failed' || item.status === 'cancelled') && (
            <Button size="sm" variant="secondary" onClick={() => onRetry(item.fileId)}>
              <RotateCcw className="h-4 w-4" />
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
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[var(--dl-primary)] px-4 py-2 text-sm font-medium text-white dark:text-[#071614] hover:bg-[var(--dl-primary-hover)] transition-colors no-underline"
            >
              <Download className="h-4 w-4" />
              Download File
            </a>
          )}

        {item.direction === 'receive' &&
          item.status === 'completed' &&
          item.savedDirectly && (
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
              File sudah tersimpan langsung ke lokasi pilihan Anda.
            </span>
          )}
      </div>
    </div>
  );
}
