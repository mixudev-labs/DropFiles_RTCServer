import { DEFAULT_CHUNK_SIZE, MAX_CHUNK_SIZE, PROTOCOL_VERSION } from '@/config/constants';
import { ControlMessageSchema } from '@/services/security/InputValidator';
import { LocalRelaySignaling } from '@/services/signaling/LocalRelaySignaling';
import { ManualSignaling } from '@/services/signaling/ManualSignaling';
import { PusherSignaling } from '@/services/signaling/PusherSignaling';
import type { SignalingAdapter } from '@/services/signaling/SignalingAdapter';
import type {
  ConnectionState,
  DeviceInfo,
  IceConfigState,
  IceMode,
  SessionInfo,
  TransportPath,
} from '@/types/session';
import type { SignalingPayload } from '@/types/signaling';
import { DataChannelManager } from './DataChannelManager';
import { ICEManager } from './ICEManager';
import { PeerConnectionManager } from './PeerConnectionManager';

export interface WebRTCServiceSnapshot {
  connectionState: ConnectionState;
  transportPath: TransportPath;
  iceMode: IceMode;
  iceConfig: IceConfigState;
  localDevice: DeviceInfo;
  remoteDevice: DeviceInfo | null;
  maxMessageSize: number | null;
  recommendedChunkSize: number;
  errorMessage: string | null;
}

export interface WebRTCServiceCallbacks {
  onSnapshotChange: (snapshot: WebRTCServiceSnapshot) => void;
  onControlMessage: (message: ReturnType<typeof ControlMessageSchema.parse>) => void;
  onBinaryMessage: (buffer: ArrayBuffer) => void;
  onBufferedAmountLow: () => void;
  onIncomingPeerRequest?: (device: DeviceInfo) => Promise<boolean>;
}

/**
 * Orchestrates SignalingAdapter, ICEManager, PeerConnectionManager, and DataChannelManager.
 * Never marks ConnectionState as Connected until RTCDataChannel is genuinely open.
 */
export class WebRTCService {
  readonly iceManager = new ICEManager();
  readonly peerManager = new PeerConnectionManager();
  readonly dataChannelManager = new DataChannelManager();

  private signaling: SignalingAdapter | null = null;
  private session: SessionInfo | null = null;
  private remotePeerId: string | null = null;
  private statsInterval: ReturnType<typeof setInterval> | null = null;
  private unsubSignalingMsg: (() => void) | null = null;
  private unsubSignalingStatus: (() => void) | null = null;

  private snapshot: WebRTCServiceSnapshot;
  private readonly callbacks: WebRTCServiceCallbacks;

  constructor(localDevice: DeviceInfo, callbacks: WebRTCServiceCallbacks) {
    this.callbacks = callbacks;
    this.snapshot = {
      connectionState: 'Idle',
      transportPath: 'unknown',
      iceMode: 'best-connectivity',
      iceConfig: this.iceManager.getState(),
      localDevice,
      remoteDevice: null,
      maxMessageSize: null,
      recommendedChunkSize: DEFAULT_CHUNK_SIZE,
      errorMessage: null,
    };
  }

  getSnapshot(): WebRTCServiceSnapshot {
    return this.snapshot;
  }

  private updateSnapshot(patch: Partial<WebRTCServiceSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    this.callbacks.onSnapshotChange(this.snapshot);
  }

  setIceMode(mode: IceMode): void {
    this.updateSnapshot({ iceMode: mode });
  }

  async initializeIceConfig(): Promise<IceConfigState> {
    const iceConfig = await this.iceManager.loadServerConfig();
    this.updateSnapshot({ iceConfig });
    return iceConfig;
  }

  /**
   * Starts an automatic 1-scan signaling session (Local Relay on PC or Pusher in cloud)
   * as Sender or Receiver.
   */
  async startAutoSession(session: SessionInfo): Promise<void> {
    await this.teardown(false);
    this.session = session;
    this.remotePeerId = null;

    this.updateSnapshot({
      connectionState: 'Creating Session',
      transportPath: 'unknown',
      remoteDevice: null,
      errorMessage: null,
    });

    await this.initializeIceConfig();

    const autoSignaling =
      session.pairingMethod === 'local'
        ? new LocalRelaySignaling({
            channelName: session.channelName,
            pairingToken: session.pairingToken,
            localPeerId: this.snapshot.localDevice.peerId,
          })
        : new PusherSignaling({
            channelName: session.channelName,
            pairingToken: session.pairingToken,
            localPeerId: this.snapshot.localDevice.peerId,
          });
    this.signaling = autoSignaling;

    this.unsubSignalingMsg = autoSignaling.onMessage((payload) => {
      void this.handleSignalingPayload(payload);
    });

    this.unsubSignalingStatus = autoSignaling.onStatusChange((status, detail) => {
      if (status === 'error') {
        this.updateSnapshot({
          connectionState: 'Failed',
          transportPath: 'failed',
          errorMessage: detail ?? 'Koneksi signaling gagal.',
        });
      }
    });

    await autoSignaling.connect();

    if (session.role === 'sender') {
      this.updateSnapshot({ connectionState: 'Waiting For Peer' });
    } else {
      this.updateSnapshot({ connectionState: 'Pairing' });
      await autoSignaling.send({
        type: 'hello',
        senderPeerId: this.snapshot.localDevice.peerId,
        pairingToken: session.pairingToken,
        device: this.snapshot.localDevice,
        sentAt: Date.now(),
      });
    }
  }

  /**
   * Backwards-compatible alias for starting a Pusher signaling session.
   */
  async startPusherSession(session: SessionInfo): Promise<void> {
    await this.startAutoSession(session);
  }

  /**
   * Manual Pairing Step 1 (Sender): creates Offer and waits for ICE gathering to finish.
   */
  async createManualOffer(sessionId: string): Promise<string> {
    await this.teardown(false);
    this.session = {
      sessionId,
      pairingToken: sessionId,
      channelName: `manual-${sessionId}`,
      createdAt: Date.now(),
      expiresAt: Date.now() + 30 * 60 * 1000,
      role: 'sender',
      pairingMethod: 'manual',
    };

    this.updateSnapshot({
      connectionState: 'Creating Session',
      transportPath: 'connecting',
      remoteDevice: null,
      errorMessage: null,
    });

    await this.initializeIceConfig();
    const manualSignaling = new ManualSignaling();
    await manualSignaling.connect();
    this.signaling = manualSignaling;

    this.setupPeerConnection();
    const channel = this.peerManager.createReliableDataChannel('droplink-transfer');
    this.attachDataChannel(channel);

    await this.peerManager.createOffer();
    const gatheredSdp = await this.peerManager.waitForIceGatheringComplete(6000);

    this.updateSnapshot({ connectionState: 'Waiting For Peer' });

    return ManualSignaling.serializeBundle({
      kind: 'offer',
      sessionId,
      peerId: this.snapshot.localDevice.peerId,
      device: this.snapshot.localDevice,
      sdp: gatheredSdp,
    });
  }

  /**
   * Manual Pairing Step 2 (Receiver): accepts Offer bundle, produces Answer bundle.
   */
  async acceptManualOfferAndCreateAnswer(rawOffer: string): Promise<string> {
    const parsed = ManualSignaling.parseBundle(rawOffer, 'offer');
    if (!parsed.ok) {
      throw new Error(parsed.error);
    }

    await this.teardown(false);
    const { bundle } = parsed;
    this.session = {
      sessionId: bundle.sessionId,
      pairingToken: bundle.sessionId,
      channelName: `manual-${bundle.sessionId}`,
      createdAt: Date.now(),
      expiresAt: Date.now() + 30 * 60 * 1000,
      role: 'receiver',
      pairingMethod: 'manual',
    };
    this.remotePeerId = bundle.peerId;

    this.updateSnapshot({
      connectionState: 'Connecting',
      transportPath: 'connecting',
      remoteDevice: bundle.device,
      errorMessage: null,
    });

    await this.initializeIceConfig();
    const manualSignaling = new ManualSignaling();
    await manualSignaling.connect();
    this.signaling = manualSignaling;

    this.setupPeerConnection();
    await this.peerManager.acceptOfferAndCreateAnswer(bundle.sdp);
    const gatheredAnswerSdp = await this.peerManager.waitForIceGatheringComplete(6000);

    return ManualSignaling.serializeBundle({
      kind: 'answer',
      sessionId: bundle.sessionId,
      peerId: this.snapshot.localDevice.peerId,
      device: this.snapshot.localDevice,
      sdp: gatheredAnswerSdp,
    });
  }

  /**
   * Manual Pairing Step 3 (Sender): applies receiver's Answer bundle.
   */
  async acceptManualAnswer(rawAnswer: string): Promise<void> {
    const parsed = ManualSignaling.parseBundle(rawAnswer, 'answer');
    if (!parsed.ok) {
      throw new Error(parsed.error);
    }

    const { bundle } = parsed;
    if (this.session && bundle.sessionId !== this.session.sessionId) {
      throw new Error('Answer berasal dari sesi yang berbeda.');
    }

    this.remotePeerId = bundle.peerId;
    this.updateSnapshot({
      connectionState: 'Connecting',
      transportPath: 'connecting',
      remoteDevice: bundle.device,
      errorMessage: null,
    });

    await this.peerManager.acceptAnswer(bundle.sdp);
  }

  private setupPeerConnection(): void {
    const rtcConfig = this.iceManager.buildRtcConfiguration(this.snapshot.iceMode);
    this.peerManager.setEventHandlers({
      onIceCandidate: (candidate) => {
        if (
          (this.signaling instanceof PusherSignaling ||
            this.signaling instanceof LocalRelaySignaling) &&
          this.remotePeerId
        ) {
          this.signaling.queueIceCandidate(this.remotePeerId, candidate);
        }
      },
      onIceConnectionStateChange: (iceState) => {
        if (iceState === 'disconnected') {
          if (this.snapshot.connectionState === 'Connected') {
            this.updateSnapshot({ connectionState: 'Reconnecting' });
          }
        } else if (iceState === 'failed') {
          this.updateSnapshot({
            connectionState: 'Failed',
            transportPath: 'failed',
            errorMessage:
              this.snapshot.iceMode === 'direct-only'
                ? 'Koneksi langsung (Direct Only) diblokir oleh jaringan/NAT. Coba mode Best Connectivity.'
                : 'Koneksi ICE gagal menemukan jalur jaringan antara kedua perangkat.',
          });
        }
      },
      onConnectionStateChange: (connState) => {
        if (connState === 'failed') {
          this.updateSnapshot({
            connectionState: 'Failed',
            transportPath: 'failed',
            errorMessage:
              this.snapshot.errorMessage ?? 'Koneksi peer-to-peer WebRTC gagal dibuat.',
          });
        } else if (connState === 'disconnected') {
          if (this.snapshot.connectionState === 'Connected') {
            this.updateSnapshot({ connectionState: 'Reconnecting' });
          }
        } else if (connState === 'closed') {
          if (this.snapshot.connectionState !== 'Closed') {
            this.updateSnapshot({ connectionState: 'Disconnected' });
          }
        }
      },
      onDataChannel: (channel) => {
        this.attachDataChannel(channel);
      },
    });

    this.peerManager.create(rtcConfig);
  }

  private attachDataChannel(channel: RTCDataChannel): void {
    this.dataChannelManager.setEventHandlers({
      onOpen: () => {
        const maxMsg = this.peerManager.getMaxMessageSize();
        const safeChunk =
          maxMsg && maxMsg > 4096
            ? Math.min(DEFAULT_CHUNK_SIZE, Math.max(4096, Math.floor(maxMsg / 2)))
            : DEFAULT_CHUNK_SIZE;

        this.updateSnapshot({
          connectionState: 'Connected',
          maxMessageSize: maxMsg,
          recommendedChunkSize: Math.min(MAX_CHUNK_SIZE, safeChunk),
          errorMessage: null,
        });

        this.sendControlMessage({
          version: PROTOCOL_VERSION,
          type: 'HELLO',
          device: this.snapshot.localDevice,
        });

        this.startTransportPathMonitor();
      },
      onClose: () => {
        this.stopTransportPathMonitor();
        if (this.snapshot.connectionState !== 'Closed') {
          this.updateSnapshot({ connectionState: 'Disconnected' });
        }
      },
      onError: (msg) => {
        this.updateSnapshot({
          connectionState: 'Failed',
          errorMessage: msg,
        });
      },
      onTextMessage: (rawText) => {
        try {
          const json = JSON.parse(rawText) as unknown;
          const parsed = ControlMessageSchema.safeParse(json);
          if (!parsed.success) return;
          if (parsed.data.type === 'HELLO' || parsed.data.type === 'DEVICE_INFO') {
            this.updateSnapshot({ remoteDevice: parsed.data.device });
          }
          this.callbacks.onControlMessage(parsed.data);
        } catch {
          // Ignore malformed JSON control frames
        }
      },
      onBinaryMessage: (buffer) => {
        this.callbacks.onBinaryMessage(buffer);
      },
      onBufferedAmountLow: () => {
        this.callbacks.onBufferedAmountLow();
      },
    });

    this.dataChannelManager.attach(channel);
  }

  private async handleSignalingPayload(payload: SignalingPayload): Promise<void> {
    if (!this.session) return;

    if (payload.type === 'hello') {
      if (this.session.role !== 'sender') return;

      // Reject 3rd device if session is already paired with another peer
      if (this.remotePeerId && this.remotePeerId !== payload.senderPeerId) {
        await this.signaling?.send({
          type: 'pairing-reject',
          senderPeerId: this.snapshot.localDevice.peerId,
          reason: 'session-busy',
        });
        return;
      }

      if (this.callbacks.onIncomingPeerRequest) {
        const accepted = await this.callbacks.onIncomingPeerRequest(payload.device);
        if (!accepted) {
          await this.signaling?.send({
            type: 'pairing-reject',
            senderPeerId: this.snapshot.localDevice.peerId,
            reason: 'user-rejected',
          });
          return;
        }
      }

      this.remotePeerId = payload.senderPeerId;
      this.updateSnapshot({
        connectionState: 'Connecting',
        transportPath: 'connecting',
        remoteDevice: payload.device,
      });

      this.setupPeerConnection();
      const channel = this.peerManager.createReliableDataChannel('droplink-transfer');
      this.attachDataChannel(channel);

      const offer = await this.peerManager.createOffer();
      if (offer.sdp) {
        await this.signaling?.send({
          type: 'offer',
          senderPeerId: this.snapshot.localDevice.peerId,
          targetPeerId: payload.senderPeerId,
          pairingToken: this.session.pairingToken,
          sdp: offer.sdp,
        });
      }
      return;
    }

    if (payload.type === 'offer') {
      if (this.session.role !== 'receiver') return;
      if (payload.targetPeerId !== this.snapshot.localDevice.peerId) return;

      this.remotePeerId = payload.senderPeerId;
      this.updateSnapshot({
        connectionState: 'Connecting',
        transportPath: 'connecting',
      });

      this.setupPeerConnection();
      const answer = await this.peerManager.acceptOfferAndCreateAnswer(payload.sdp);
      if (answer.sdp) {
        await this.signaling?.send({
          type: 'answer',
          senderPeerId: this.snapshot.localDevice.peerId,
          targetPeerId: payload.senderPeerId,
          pairingToken: this.session.pairingToken,
          sdp: answer.sdp,
        });
      }
      return;
    }

    if (payload.type === 'answer') {
      if (this.session.role !== 'sender') return;
      if (payload.targetPeerId !== this.snapshot.localDevice.peerId) return;
      if (payload.senderPeerId !== this.remotePeerId) return;

      await this.peerManager.acceptAnswer(payload.sdp);
      return;
    }

    if (payload.type === 'ice-batch') {
      if (payload.targetPeerId !== this.snapshot.localDevice.peerId) return;
      if (this.remotePeerId && payload.senderPeerId !== this.remotePeerId) return;
      await this.peerManager.addIceCandidates(payload.candidates);
      return;
    }

    if (payload.type === 'pairing-reject') {
      const msg =
        payload.reason === 'session-busy'
          ? 'Sesi sudah terhubung dengan perangkat lain (batas 1-ke-1).'
          : payload.reason === 'user-rejected'
            ? 'Permintaan koneksi ditolak oleh pengirim.'
            : 'Sesi undangan ditolak atau kedaluwarsa.';
      this.updateSnapshot({
        connectionState: 'Failed',
        transportPath: 'failed',
        errorMessage: msg,
      });
      return;
    }

    if (payload.type === 'session-close') {
      this.updateSnapshot({
        connectionState: 'Closed',
        errorMessage: 'Sesi diakhiri oleh perangkat lain.',
      });
      await this.teardown(false);
    }
  }

  sendControlMessage(message: ReturnType<typeof ControlMessageSchema.parse>): void {
    if (this.dataChannelManager.isOpen()) {
      this.dataChannelManager.sendJson(message);
    }
  }

  sendBinaryFrame(frame: ArrayBuffer): void {
    this.dataChannelManager.sendBinary(frame);
  }

  private startTransportPathMonitor(): void {
    this.stopTransportPathMonitor();
    const inspect = async () => {
      const pc = this.peerManager.getPeerConnection();
      if (!pc) return;
      const path = await this.iceManager.detectActiveTransportPath(pc);
      if (path !== this.snapshot.transportPath) {
        this.updateSnapshot({ transportPath: path });
      }
    };
    void inspect();
    this.statsInterval = setInterval(() => {
      void inspect();
    }, 3000);
  }

  private stopTransportPathMonitor(): void {
    if (this.statsInterval) {
      clearInterval(this.statsInterval);
      this.statsInterval = null;
    }
  }

  async endSession(notifyPeer = true): Promise<void> {
    if (notifyPeer && this.signaling && this.session) {
      try {
        await this.signaling.send({
          type: 'session-close',
          senderPeerId: this.snapshot.localDevice.peerId,
          reason: 'user-ended',
        });
      } catch {
        // Ignore if signaling already disconnected
      }
    }
    await this.teardown(false);
    this.updateSnapshot({
      connectionState: 'Idle',
      transportPath: 'unknown',
      remoteDevice: null,
      errorMessage: null,
    });
  }

  private async teardown(keepClosedState: boolean): Promise<void> {
    this.stopTransportPathMonitor();
    if (this.unsubSignalingMsg) {
      this.unsubSignalingMsg();
      this.unsubSignalingMsg = null;
    }
    if (this.unsubSignalingStatus) {
      this.unsubSignalingStatus();
      this.unsubSignalingStatus = null;
    }
    this.dataChannelManager.detach();
    this.peerManager.close();
    if (this.signaling) {
      await this.signaling.disconnect();
      this.signaling = null;
    }
    this.remotePeerId = null;
    if (!keepClosedState) {
      this.session = null;
    }
  }
}
