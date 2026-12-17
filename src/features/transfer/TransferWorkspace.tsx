import { useRef } from 'react';
import { ArrowRight, Play, ShieldCheck } from 'lucide-react';
import { ConnectionStatusBar } from '@/components/connection/ConnectionStatusBar';
import { FileDropZone } from '@/components/transfer/FileDropZone';
import { TransferItemCard } from '@/components/transfer/TransferItemCard';
import { TransferSuccessSummary } from '@/components/transfer/TransferSuccessSummary';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { useDropLinkSession } from '@/hooks/useDropLinkSession';

interface TransferWorkspaceProps {
  role: 'sender' | 'receiver';
  onSessionEnded?: () => void;
}

export function TransferWorkspace({ role, onSessionEnded }: TransferWorkspaceProps) {
  const {
    snapshot,
    items,
    enqueueAndSendFiles,
    removeQueuedFile,
    pauseTransfer,
    resumeTransfer,
    cancelTransfer,
    retryTransfer,
    acceptIncomingFile,
    rejectIncomingFile,
    endSession,
  } = useDropLinkSession();

  const fileDropAnchorRef = useRef<HTMLDivElement | null>(null);

  const isConnected = snapshot.connectionState === 'Connected';
  const completedItems = items.filter(
    (item) => item.status === 'completed' && item.verificationStatus === 'verified',
  );
  const queuedSendCount = items.filter(
    (item) => item.direction === 'send' && item.status === 'queued',
  ).length;

  const handleEnd = async () => {
    await endSession();
    onSessionEnded?.();
  };

  return (
    <div className="space-y-6">
      <ConnectionStatusBar snapshot={snapshot} onEndSession={() => void handleEnd()} />

      {snapshot.errorMessage && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200"
        >
          {snapshot.errorMessage}
        </div>
      )}

      {completedItems.length > 0 && (
        <TransferSuccessSummary
          completedItems={completedItems}
          onSendAnother={
            isConnected
              ? () => fileDropAnchorRef.current?.scrollIntoView({ behavior: 'smooth' })
              : undefined
          }
          onEndSession={() => void handleEnd()}
        />
      )}

      <div ref={fileDropAnchorRef}>
        <FileDropZone
          onFilesSelected={(files) => void enqueueAndSendFiles(files)}
          disabled={!isConnected}
        />
      </div>

      {items.length > 0 ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[var(--dl-text)]">
              Antrean Transfer ({items.length})
            </h2>
            <span className="text-xs text-[var(--dl-muted)]">
              {completedItems.length} dari {items.length} file terverifikasi
            </span>
            {queuedSendCount > 0 && isConnected && (
              <Button
                size="sm"
                onClick={() => void enqueueAndSendFiles([])}
                className="hidden"
              >
                <Play className="h-4 w-4" />
                Kirim Antrean
              </Button>
            )}
          </div>

          <div className="space-y-3">
            {items.map((item) => (
              <TransferItemCard
                key={item.fileId}
                item={item}
                onPause={pauseTransfer}
                onResume={resumeTransfer}
                onCancel={(id) => void cancelTransfer(id)}
                onRemove={removeQueuedFile}
                onRetry={retryTransfer}
                onAccept={(id, usePicker) => void acceptIncomingFile(id, usePicker)}
                onReject={rejectIncomingFile}
              />
            ))}
          </div>
        </div>
      ) : (
        <Card>
          <CardContent className="p-6 text-center text-sm text-[var(--dl-muted)]">
            <div className="space-y-2">
              <p className="font-medium text-[var(--dl-text)] flex items-center justify-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[var(--dl-secondary)]" />
                Koneksi Dua Arah Aktif ({role === 'sender' ? 'Mode Pengirim' : 'Mode Penerima'})
              </p>
              <p className="flex items-center justify-center gap-1.5">
                <span>
                  Pilih file di atas untuk mengirim, atau tunggu perangkat lawan menawarkan file
                </span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
