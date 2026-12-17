import type { SignalingIceCandidate } from '@/types/signaling';

export interface PeerConnectionEvents {
  onIceCandidate: (candidate: SignalingIceCandidate) => void;
  onIceGatheringStateChange: (state: RTCIceGatheringState) => void;
  onIceConnectionStateChange: (state: RTCIceConnectionState) => void;
  onConnectionStateChange: (state: RTCPeerConnectionState) => void;
  onSignalingStateChange: (state: RTCSignalingState) => void;
  onDataChannel: (channel: RTCDataChannel) => void;
}

/**
 * Manages RTCPeerConnection lifecycle, SDP negotiation, and safe Trickle ICE queuing.
 */
export class PeerConnectionManager {
  private pc: RTCPeerConnection | null = null;
  private pendingRemoteCandidates: RTCIceCandidateInit[] = [];
  private events: Partial<PeerConnectionEvents> = {};

  setEventHandlers(events: Partial<PeerConnectionEvents>): void {
    this.events = events;
  }

  create(config: RTCConfiguration): RTCPeerConnection {
    this.close();
    const pc = new RTCPeerConnection(config);
    this.pc = pc;

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.events.onIceCandidate?.({
          candidate: event.candidate.candidate,
          sdpMid: event.candidate.sdpMid,
          sdpMLineIndex: event.candidate.sdpMLineIndex,
          usernameFragment: event.candidate.usernameFragment,
        });
      }
    };

    pc.onicegatheringstatechange = () => {
      this.events.onIceGatheringStateChange?.(pc.iceGatheringState);
    };

    pc.oniceconnectionstatechange = () => {
      this.events.onIceConnectionStateChange?.(pc.iceConnectionState);
    };

    pc.onconnectionstatechange = () => {
      this.events.onConnectionStateChange?.(pc.connectionState);
    };

    pc.onsignalingstatechange = () => {
      this.events.onSignalingStateChange?.(pc.signalingState);
    };

    pc.ondatachannel = (event) => {
      this.events.onDataChannel?.(event.channel);
    };

    return pc;
  }

  getPeerConnection(): RTCPeerConnection | null {
    return this.pc;
  }

  createReliableDataChannel(label = 'droplink-transfer'): RTCDataChannel {
    if (!this.pc) {
      throw new Error('RTCPeerConnection belum dibuat.');
    }
    return this.pc.createDataChannel(label, {
      ordered: true,
    });
  }

  async createOffer(): Promise<RTCSessionDescriptionInit> {
    if (!this.pc) throw new Error('RTCPeerConnection belum dibuat.');
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    return offer;
  }

  async acceptOfferAndCreateAnswer(sdp: string): Promise<RTCSessionDescriptionInit> {
    if (!this.pc) throw new Error('RTCPeerConnection belum dibuat.');
    await this.pc.setRemoteDescription({ type: 'offer', sdp });
    await this.flushRemoteCandidates();
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    return answer;
  }

  async acceptAnswer(sdp: string): Promise<void> {
    if (!this.pc) throw new Error('RTCPeerConnection belum dibuat.');
    if (this.pc.signalingState !== 'have-local-offer') {
      return;
    }
    await this.pc.setRemoteDescription({ type: 'answer', sdp });
    await this.flushRemoteCandidates();
  }

  async addIceCandidates(candidates: SignalingIceCandidate[]): Promise<void> {
    if (!this.pc) return;
    for (const candidate of candidates) {
      if (!this.pc.remoteDescription) {
        this.pendingRemoteCandidates.push(candidate);
      } else {
        try {
          await this.pc.addIceCandidate(candidate);
        } catch {
          // Ignore stale or incompatible ICE candidates
        }
      }
    }
  }

  private async flushRemoteCandidates(): Promise<void> {
    if (!this.pc || !this.pc.remoteDescription) return;
    const queued = this.pendingRemoteCandidates.splice(0);
    for (const candidate of queued) {
      try {
        await this.pc.addIceCandidate(candidate);
      } catch {
        // Ignore individual candidate failures
      }
    }
  }

  /**
   * Waits for ICE gathering to finish (or settle after receiving candidates)
   * for Manual Pairing SDP bundles.
   */
  async waitForIceGatheringComplete(timeoutMs = 5000): Promise<string> {
    if (!this.pc) throw new Error('RTCPeerConnection belum dibuat.');
    if (this.pc.iceGatheringState === 'complete' && this.pc.localDescription?.sdp) {
      return this.pc.localDescription.sdp;
    }

    return new Promise<string>((resolve, reject) => {
      const pc = this.pc;
      if (!pc) {
        reject(new Error('RTCPeerConnection ditutup sebelum ICE gathering selesai.'));
        return;
      }

      let done = false;
      let settleTimer: ReturnType<typeof setTimeout> | null = null;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (settleTimer) clearTimeout(settleTimer);
        pc.removeEventListener('icegatheringstatechange', onStateChange);
        pc.removeEventListener('icecandidate', onIceCandidate);
        const sdp = pc.localDescription?.sdp;
        if (sdp) resolve(sdp);
        else reject(new Error('Local SDP tidak tersedia setelah ICE gathering.'));
      };

      const onStateChange = () => {
        if (pc.iceGatheringState === 'complete') {
          finish();
        }
      };

      const onIceCandidate = (event: RTCPeerConnectionIceEvent) => {
        if (!event.candidate) {
          finish();
          return;
        }
        // Once at least one candidate is gathered, allow a 1.5s settle window
        // so slow unreachable STUN servers don't stall manual pairing for 6s.
        if (!settleTimer) {
          settleTimer = setTimeout(finish, 1500);
        }
      };

      const timer = setTimeout(finish, timeoutMs);
      pc.addEventListener('icegatheringstatechange', onStateChange);
      pc.addEventListener('icecandidate', onIceCandidate);
    });
  }

  getMaxMessageSize(): number | null {
    return this.pc?.sctp?.maxMessageSize ?? null;
  }

  close(): void {
    this.pendingRemoteCandidates = [];
    if (this.pc) {
      this.pc.onicecandidate = null;
      this.pc.onicegatheringstatechange = null;
      this.pc.oniceconnectionstatechange = null;
      this.pc.onconnectionstatechange = null;
      this.pc.onsignalingstatechange = null;
      this.pc.ondatachannel = null;
      try {
        this.pc.close();
      } catch {
        // Ignore close errors
      }
      this.pc = null;
    }
  }
}
