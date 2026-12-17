import type { FileTransferItem } from '@/types/transfer';

interface SpeedSample {
  timestamp: number;
  bytes: number;
}

/**
 * Tracks ordered file transfer items and computes real-time throughput & ETA
 * solely from actual transferred bytes (never simulated).
 */
export class TransferQueue {
  private items: FileTransferItem[] = [];
  private speedWindows = new Map<string, SpeedSample[]>();

  getItems(): FileTransferItem[] {
    return this.items;
  }

  getItem(fileId: string): FileTransferItem | undefined {
    return this.items.find((item) => item.fileId === fileId);
  }

  addItem(item: FileTransferItem): void {
    this.items = [...this.items, item];
  }

  removeItem(fileId: string): boolean {
    const existing = this.getItem(fileId);
    if (!existing || existing.status === 'transferring') {
      return false;
    }
    this.items = this.items.filter((item) => item.fileId !== fileId);
    this.speedWindows.delete(fileId);
    return true;
  }

  updateItem(fileId: string, patch: Partial<FileTransferItem>): FileTransferItem | undefined {
    let updated: FileTransferItem | undefined;
    this.items = this.items.map((item) => {
      if (item.fileId !== fileId) return item;
      updated = { ...item, ...patch };
      return updated;
    });
    return updated;
  }

  recordProgress(fileId: string, bytesTransferred: number, chunksTransferred: number): void {
    const item = this.getItem(fileId);
    if (!item) return;

    const now = performance.now();
    const samples = this.speedWindows.get(fileId) ?? [];
    samples.push({ timestamp: now, bytes: bytesTransferred });

    // Keep a 2.5 second sliding window for smooth, accurate speed calculation
    const cutoff = now - 2500;
    while (samples.length > 2 && samples[0].timestamp < cutoff) {
      samples.shift();
    }
    this.speedWindows.set(fileId, samples);

    let speedBytesPerSec = 0;
    if (samples.length >= 2) {
      const oldest = samples[0];
      const latest = samples[samples.length - 1];
      const dtSec = (latest.timestamp - oldest.timestamp) / 1000;
      const dBytes = latest.bytes - oldest.bytes;
      if (dtSec > 0.05 && dBytes >= 0) {
        speedBytesPerSec = dBytes / dtSec;
      }
    }

    const remainingBytes = Math.max(0, item.fileSize - bytesTransferred);
    const etaSeconds =
      speedBytesPerSec > 0 ? remainingBytes / speedBytesPerSec : null;

    this.updateItem(fileId, {
      bytesTransferred,
      chunksTransferred,
      speedBytesPerSec,
      etaSeconds,
    });
  }

  nextQueuedSend(): FileTransferItem | undefined {
    return this.items.find(
      (item) => item.direction === 'send' && item.status === 'queued',
    );
  }

  clear(): void {
    this.items = [];
    this.speedWindows.clear();
  }
}
