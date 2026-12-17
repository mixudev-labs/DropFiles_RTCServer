import Pusher, { type Channel } from 'pusher-js';
import { appEnv, isPusherConfigured } from '@/config/env';
import { ICE_BATCH_INTERVAL_MS } from '@/config/constants';
import { SignalingPayloadSchema } from '@/services/security/InputValidator';
import type { SignalingIceCandidate, SignalingPayload } from '@/types/signaling';
import type { SignalingAdapter, SignalingAdapterStatus } from './SignalingAdapter';

const CLIENT_SIGNAL_EVENT = 'client-droplink-signal';

/**
 * Automatic real-time signaling over Pusher Channels (private channels + client events).
 * Strictly transmits WebRTC SDP / ICE / pairing metadata only — never file bytes or names.
 */
export class PusherSignaling implements SignalingAdapter {
  readonly mode = 'pusher' as const;

  private pusher: Pusher | null = null;
  private channel: Channel | null = null;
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
    if (!isPusherConfigured()) {
      this.setStatus(
        'error',
        'Pusher belum dikonfigurasi. Gunakan Manual Pairing atau isi VITE_PUSHER_KEY & VITE_PUSHER_CLUSTER.',
      );
      throw new Error('PUSHER_NOT_CONFIGURED');
    }

    if (this.pusher && this.status === 'ready') {
      return;
    }

    this.setStatus('connecting');

    return new Promise<void>((resolve, reject) => {
      const pusher = new Pusher(appEnv.pusherKey, {
        cluster: appEnv.pusherCluster,
        forceTLS: true,
        channelAuthorization: {
          endpoint: '/api/pusher/auth',
          transport: 'ajax',
        },
      });

      this.pusher = pusher;

      let settled = false;
      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.setStatus('error', 'Waktu koneksi ke server signaling habis.');
          reject(new Error('PUSHER_CONNECT_TIMEOUT'));
        }
      }, 15_000);

      pusher.connection.bind('error', () => {
        this.setStatus('error', 'Gagal terhubung ke layanan signaling Pusher.');
      });

      const channel = pusher.subscribe(this.channelName);
      this.channel = channel;

      channel.bind('pusher:subscription_succeeded', () => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          this.setStatus('ready');
          resolve();
        }
      });

      channel.bind('pusher:subscription_error', (err: { status?: number; error?: string }) => {
        const msg =
          err?.status === 503
            ? 'Server autentikasi Pusher belum dikonfigurasi (ENV server kosong).'
            : 'Otorisasi private channel signaling ditolak.';
        this.setStatus('error', msg);
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          reject(new Error(msg));
        }
      });

      channel.bind(CLIENT_SIGNAL_EVENT, (rawData: unknown) => {
        const parsed = SignalingPayloadSchema.safeParse(rawData);
        if (!parsed.success) {
          return;
        }
        const payload = parsed.data;
        if (payload.senderPeerId === this.localPeerId) {
          return;
        }
        // Verify pairing token from URL fragment on payloads that carry it
        if ('pairingToken' in payload && payload.pairingToken !== this.pairingToken) {
          return;
        }
        for (const listener of this.messageListeners) {
          listener(payload);
        }
      });
    });
  }

  /**
   * Queues Trickle ICE candidates and flushes them in batches to respect Pusher rate limits.
   */
  queueIceCandidate(targetPeerId: string, candidate: SignalingIceCandidate): void {
    this.iceTargetPeerId = targetPeerId;
    this.pendingIceCandidates.push(candidate);

    if (this.pendingIceCandidates.length >= 20) {
      void this.flushIceCandidates();
      return;
    }

    if (!this.iceFlushTimer) {
      this.iceFlushTimer = setTimeout(() => {
        void this.flushIceCandidates();
      }, ICE_BATCH_INTERVAL_MS);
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
    if (!this.channel || this.status !== 'ready') {
      throw new Error('Pusher signaling channel is not ready.');
    }

    const validated = SignalingPayloadSchema.parse(payload);
    // Keep client-event payload well below Pusher's 10 KiB limit
    const serializedSize = new TextEncoder().encode(JSON.stringify(validated)).byteLength;
    if (serializedSize > 9500) {
      throw new Error('Signaling payload exceeds Pusher client event size limit.');
    }

    this.channel.trigger(CLIENT_SIGNAL_EVENT, validated);
  }

  async disconnect(): Promise<void> {
    if (this.iceFlushTimer) {
      clearTimeout(this.iceFlushTimer);
      this.iceFlushTimer = null;
    }
    this.pendingIceCandidates = [];
    this.iceTargetPeerId = null;

    if (this.pusher) {
      try {
        if (this.channel) {
          this.channel.unbind_all();
          this.pusher.unsubscribe(this.channelName);
        }
        this.pusher.disconnect();
      } catch {
        // Ignore teardown errors
      }
    }
    this.channel = null;
    this.pusher = null;
    this.setStatus('closed');
  }
}
