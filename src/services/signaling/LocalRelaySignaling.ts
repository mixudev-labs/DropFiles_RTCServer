import { SignalingPayloadSchema } from '@/services/security/InputValidator';
import type { SignalingIceCandidate, SignalingPayload } from '@/types/signaling';
import type { SignalingAdapter, SignalingAdapterStatus } from './SignalingAdapter';

export interface LocalRelayInfo {
  available: boolean;
  lanOrigins: string[];
}

/**
 * Automatic real-time signaling over the PC server's local SSE + POST relay (`/api/local-signal`).
 * Enables 1-scan QR pairing on local Wi-Fi/LAN without external signaling servers.
 */
export class LocalRelaySignaling implements SignalingAdapter {
  readonly mode = 'local' as const;

  private eventSource: EventSource | null = null;
  private status: SignalingAdapterStatus = 'idle';
  private messageListeners = new Set<(payload: SignalingPayload) => void>();
  private statusListeners = new Set<(status: SignalingAdapterStatus, detail?: string) => void>();

  private pendingIceCandidates: SignalingIceCandidate[] = [];
  private iceFlushTimer: ReturnType<typeof setTimeout> | null = null;
  private iceTargetPeerId: string | null = null;

  private readonly channelName: string;
  private readonly pairingToken: string;
  private readonly localPeerId: string;

  constructor(options: {
    channelName: string;
    pairingToken: string;
    localPeerId: string;
  }) {
    this.channelName = options.channelName;
    this.pairingToken = options.pairingToken;
    this.localPeerId = options.localPeerId;
  }

  static async detectLocalInfo(): Promise<LocalRelayInfo> {
    if (typeof fetch !== 'function') {
      return { available: false, lanOrigins: [] };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    try {
      const res = await fetch('/api/local-info', {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      const contentType = res.headers.get('content-type') ?? '';
      if (!res.ok || !contentType.includes('application/json')) {
        return { available: false, lanOrigins: [] };
      }
      const data = (await res.json()) as {
        localSignaling?: boolean;
        lanOrigins?: unknown;
      };
      if (!data.localSignaling) {
        return { available: false, lanOrigins: [] };
      }
      const lanOrigins = Array.isArray(data.lanOrigins)
        ? data.lanOrigins.filter((item): item is string => typeof item === 'string')
        : [];
      return { available: true, lanOrigins };
    } catch {
      return { available: false, lanOrigins: [] };
    } finally {
      clearTimeout(timer);
    }
  }

  private setStatus(status: SignalingAdapterStatus, detail?: string): void {
    this.status = status;
    for (const listener of this.statusListeners) {
      listener(status, detail);
    }
  }

  onMessage(listener: (payload: SignalingPayload) => void): () => void {
    this.messageListeners.add(listener);
    return () => {
      this.messageListeners.delete(listener);
    };
  }

  onStatusChange(
    listener: (status: SignalingAdapterStatus, detail?: string) => void,
  ): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  async connect(): Promise<void> {
    if (this.eventSource && this.status === 'ready') {
      return;
    }

    this.setStatus('connecting');

    const streamUrl = `/api/local-signal?channel=${encodeURIComponent(this.channelName)}&peerId=${encodeURIComponent(this.localPeerId)}`;

    return new Promise<void>((resolve, reject) => {
      const es = new EventSource(streamUrl);
      this.eventSource = es;

      let settled = false;
      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          es.close();
          this.setStatus('error', 'Waktu koneksi ke signaling lokal habis.');
          reject(new Error('LOCAL_SIGNAL_TIMEOUT'));
        }
      }, 8_000);

      es.onopen = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          this.setStatus('ready');
          resolve();
        }
      };

      es.addEventListener('signal', (event: MessageEvent<string>) => {
        try {
          const rawData = JSON.parse(event.data) as unknown;
          const parsed = SignalingPayloadSchema.safeParse(rawData);
          if (!parsed.success) return;

          const payload = parsed.data;
          if (payload.senderPeerId === this.localPeerId) return;
          if ('pairingToken' in payload && payload.pairingToken !== this.pairingToken) {
            return;
          }
          for (const listener of this.messageListeners) {
            listener(payload);
          }
        } catch {
          // Ignore malformed event payloads
        }
      });

      es.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          es.close();
          const msg = 'Gagal terhubung ke relay signaling lokal.';
          this.setStatus('error', msg);
          reject(new Error(msg));
        }
      };
    });
  }

  queueIceCandidate(targetPeerId: string, candidate: SignalingIceCandidate): void {
    this.iceTargetPeerId = targetPeerId;
    this.pendingIceCandidates.push(candidate);

    if (this.pendingIceCandidates.length >= 16) {
      void this.flushIceCandidates();
      return;
    }

    if (!this.iceFlushTimer) {
      this.iceFlushTimer = setTimeout(() => {
        void this.flushIceCandidates();
      }, 60);
    }
  }

  async flushIceCandidates(): Promise<void> {
    if (this.iceFlushTimer) {
      clearTimeout(this.iceFlushTimer);
      this.iceFlushTimer = null;
    }
    if (this.pendingIceCandidates.length === 0 || !this.iceTargetPeerId) {
      return;
    }

    const candidates = this.pendingIceCandidates.splice(0, 64);
    await this.send({
      type: 'ice-batch',
      senderPeerId: this.localPeerId,
      targetPeerId: this.iceTargetPeerId,
      pairingToken: this.pairingToken,
      candidates,
    });
  }

  async send(payload: SignalingPayload): Promise<void> {
    if (this.status !== 'ready') {
      throw new Error('Channel signaling lokal belum siap.');
    }

    const validated = SignalingPayloadSchema.parse(payload);
    const res = await fetch('/api/local-signal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channelName: this.channelName,
        payload: validated,
      }),
    });

    if (!res.ok) {
      throw new Error('Gagal mengirim pesan signaling lokal.');
    }
  }

  async disconnect(): Promise<void> {
    if (this.iceFlushTimer) {
      clearTimeout(this.iceFlushTimer);
      this.iceFlushTimer = null;
    }
    this.pendingIceCandidates = [];
    this.iceTargetPeerId = null;

    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
    this.setStatus('closed');
  }
}
