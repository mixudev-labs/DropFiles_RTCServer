import {
  BACKPRESSURE_HIGH_WATERMARK,
  BACKPRESSURE_LOW_WATERMARK,
} from '@/config/constants';
import type { DataChannelManager } from '@/services/webrtc/DataChannelManager';

/**
 * Regulates RTCDataChannel send throughput using bufferedAmount watermarks
 * and the bufferedamountlow event so large transfers never overflow memory.
 */
export class BackpressureManager {
  private readonly highWatermark: number;
  private readonly lowWatermark: number;
  private drainResolvers: Array<() => void> = [];

  constructor(
    highWatermark = BACKPRESSURE_HIGH_WATERMARK,
    lowWatermark = BACKPRESSURE_LOW_WATERMARK,
  ) {
    this.highWatermark = highWatermark;
    this.lowWatermark = lowWatermark;
  }

  notifyBufferLow(): void {
    const resolvers = this.drainResolvers.splice(0);
    for (const resolve of resolvers) {
      resolve();
    }
  }

  async waitIfNeeded(
    dataChannel: DataChannelManager,
    signal?: AbortSignal,
  ): Promise<void> {
    if (signal?.aborted) {
      throw new DOMException('Transfer aborted', 'AbortError');
    }

    if (dataChannel.getBufferedAmount() < this.highWatermark) {
      return;
    }

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      let pollTimer: ReturnType<typeof setInterval> | null = null;

      const cleanup = () => {
        if (pollTimer) {
          clearInterval(pollTimer);
          pollTimer = null;
        }
        signal?.removeEventListener('abort', onAbort);
      };

      const finish = () => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve();
      };

      const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new DOMException('Transfer aborted', 'AbortError'));
      };

      signal?.addEventListener('abort', onAbort, { once: true });
      this.drainResolvers.push(finish);

      // Safety fallback in case a browser delays or misses bufferedamountlow
      pollTimer = setInterval(() => {
        if (!dataChannel.isOpen()) {
          if (!settled) {
            settled = true;
            cleanup();
            reject(new Error('DataChannel terputus saat menunggu drain buffer.'));
          }
          return;
        }
        if (dataChannel.getBufferedAmount() <= this.lowWatermark) {
          finish();
        }
      }, 40);
    });
  }
}
