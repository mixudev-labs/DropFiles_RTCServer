import { BACKPRESSURE_LOW_WATERMARK } from '@/config/constants';

export interface DataChannelEvents {
  onOpen: () => void;
  onClose: () => void;
  onError: (message: string) => void;
  onTextMessage: (data: string) => void;
  onBinaryMessage: (data: ArrayBuffer) => void;
  onBufferedAmountLow: () => void;
}

/**
 * Wraps a reliable, ordered RTCDataChannel for control + binary chunk transport.
 */
export class DataChannelManager {
  private channel: RTCDataChannel | null = null;
  private events: Partial<DataChannelEvents> = {};

  setEventHandlers(events: Partial<DataChannelEvents>): void {
    this.events = events;
  }

  attach(channel: RTCDataChannel): void {
    this.detach();
    this.channel = channel;
    channel.binaryType = 'arraybuffer';
    channel.bufferedAmountLowThreshold = BACKPRESSURE_LOW_WATERMARK;

    channel.onopen = () => {
      this.events.onOpen?.();
    };

    channel.onclose = () => {
      this.events.onClose?.();
    };

    channel.onerror = () => {
      this.events.onError?.('Terjadi kesalahan pada jalur DataChannel WebRTC.');
    };

    channel.onbufferedamountlow = () => {
      this.events.onBufferedAmountLow?.();
    };

    channel.onmessage = (event: MessageEvent) => {
      if (typeof event.data === 'string') {
        this.events.onTextMessage?.(event.data);
      } else if (event.data instanceof ArrayBuffer) {
        this.events.onBinaryMessage?.(event.data);
      } else if (event.data instanceof Blob) {
        void event.data.arrayBuffer().then((buf) => {
          this.events.onBinaryMessage?.(buf);
        });
      }
    };

    if (channel.readyState === 'open') {
      this.events.onOpen?.();
    }
  }

  isOpen(): boolean {
    return this.channel !== null && this.channel.readyState === 'open';
  }

  getBufferedAmount(): number {
    return this.channel?.bufferedAmount ?? 0;
  }

  getChannel(): RTCDataChannel | null {
    return this.channel;
  }

  sendJson(message: unknown): void {
    if (!this.channel || this.channel.readyState !== 'open') {
      throw new Error('DataChannel belum terbuka.');
    }
    this.channel.send(JSON.stringify(message));
  }

  sendBinary(buffer: ArrayBuffer): void {
    if (!this.channel || this.channel.readyState !== 'open') {
      throw new Error('DataChannel belum terbuka.');
    }
    this.channel.send(buffer);
  }

  detach(): void {
    if (this.channel) {
      this.channel.onopen = null;
      this.channel.onclose = null;
      this.channel.onerror = null;
      this.channel.onbufferedamountlow = null;
      this.channel.onmessage = null;
      try {
        if (
          this.channel.readyState === 'open' ||
          this.channel.readyState === 'connecting'
        ) {
          this.channel.close();
        }
      } catch {
        // Ignore close errors
      }
      this.channel = null;
    }
  }
}
