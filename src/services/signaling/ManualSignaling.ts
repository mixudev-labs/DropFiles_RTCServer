import { MANUAL_PAIRING_PROTOCOL_VERSION } from '@/config/constants';
import { ManualPairingBundleSchema } from '@/services/security/InputValidator';
import type { DeviceInfo } from '@/types/session';
import type { ManualPairingBundle, SignalingPayload } from '@/types/signaling';
import type { SignalingAdapter, SignalingAdapterStatus } from './SignalingAdapter';

/**
 * Credential-free, two-way Manual Pairing signaling adapter.
 * Exchanges full ICE-gathered SDP Offer and Answer via QR Code, Copy/Paste, or JSON file.
 */
export class ManualSignaling implements SignalingAdapter {
  readonly mode = 'manual' as const;

  private status: SignalingAdapterStatus = 'idle';
  private messageListeners = new Set<(payload: SignalingPayload) => void>();
  private statusListeners = new Set<(status: SignalingAdapterStatus, detail?: string) => void>();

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
    this.status = 'ready';
    for (const l of this.statusListeners) l('ready');
  }

  async send(_payload: SignalingPayload): Promise<void> {
    // Manual mode exchanges complete SDP bundles via user-mediated QR/text/JSON.
  }

  async disconnect(): Promise<void> {
    this.status = 'closed';
    for (const l of this.statusListeners) l('closed');
  }

  static serializeBundle(params: {
    kind: 'offer' | 'answer';
    sessionId: string;
    peerId: string;
    device: DeviceInfo;
    sdp: string;
  }): string {
    const bundle: ManualPairingBundle = {
      protocolVersion: MANUAL_PAIRING_PROTOCOL_VERSION,
      kind: params.kind,
      sessionId: params.sessionId,
      peerId: params.peerId,
      device: params.device,
      sdp: params.sdp,
      createdAt: Date.now(),
    };
    return JSON.stringify(bundle);
  }

  static parseBundle(
    rawInput: string,
    expectedKind?: 'offer' | 'answer',
  ): { ok: true; bundle: ManualPairingBundle } | { ok: false; error: string } {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      return { ok: false, error: 'Data pairing kosong. Tempel teks JSON atau pindai QR Code.' };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(trimmed);
    } catch {
      return {
        ok: false,
        error: 'Format data tidak valid. Pastikan Anda menyalin seluruh teks JSON pairing.',
      };
    }

    if (
      typeof parsedJson === 'object' &&
      parsedJson !== null &&
      'protocolVersion' in parsedJson &&
      (parsedJson as { protocolVersion?: unknown }).protocolVersion !==
        MANUAL_PAIRING_PROTOCOL_VERSION
    ) {
      return {
        ok: false,
        error: `Versi protokol tidak cocok. Dibutuhkan ${MANUAL_PAIRING_PROTOCOL_VERSION}.`,
      };
    }

    const result = ManualPairingBundleSchema.safeParse(parsedJson);
    if (!result.success) {
      return {
        ok: false,
        error: 'Struktur payload SDP manual tidak valid atau tidak lengkap.',
      };
    }

    if (expectedKind && result.data.kind !== expectedKind) {
      return {
        ok: false,
        error:
          expectedKind === 'offer'
            ? 'Yang Anda masukkan adalah Answer, bukan Offer dari perangkat pengirim.'
            : 'Yang Anda masukkan adalah Offer, bukan Answer dari perangkat penerima.',
      };
    }

    return { ok: true, bundle: result.data };
  }
}
