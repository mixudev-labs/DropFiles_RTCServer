import { appEnv } from '@/config/env';
import type { IceConfigState, IceMode, IceServerEntry, TransportPath } from '@/types/session';

export class ICEManager {
  private configState: IceConfigState = {
    stunServers: appEnv.stunServers,
    turnServers: [],
    turnConfigured: false,
    turnProvider: 'none',
    loadedFromServer: false,
  };

  getState(): IceConfigState {
    return this.configState;
  }

  /**
   * Fetches ephemeral TURN credentials (when configured on server) and STUN defaults.
   * Falls back safely to public STUN servers when offline or endpoint is unavailable.
   */
  async loadServerConfig(): Promise<IceConfigState> {
    if (this.configState.loadedFromServer) {
      return this.configState;
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 2500) : null;

    try {
      const response = await fetch('/api/ice-config', {
        method: 'GET',
        cache: 'no-store',
        signal: controller?.signal,
      });
      if (!response.ok) {
        return this.configState;
      }
      const data = (await response.json()) as {
        stunServers?: IceServerEntry[];
        turnServers?: IceServerEntry[];
        turnConfigured?: boolean;
        turnProvider?: 'metered' | 'cloudflare' | 'hmac-rest' | 'none';
        ttlSeconds?: number;
      };

      this.configState = {
        stunServers:
          Array.isArray(data.stunServers) && data.stunServers.length > 0
            ? data.stunServers
            : appEnv.stunServers,
        turnServers: Array.isArray(data.turnServers) ? data.turnServers : [],
        turnConfigured: Boolean(data.turnConfigured && data.turnServers?.length),
        turnProvider: data.turnProvider ?? 'none',
        ttlSeconds: data.ttlSeconds,
        loadedFromServer: true,
      };
    } catch {
      // Offline or local dev without Vercel API server: keep STUN-only defaults
    } finally {
      if (timer) clearTimeout(timer);
    }
    return this.configState;
  }

  buildRtcConfiguration(mode: IceMode): RTCConfiguration {
    const iceServers: RTCIceServer[] = [...this.configState.stunServers];

    if (mode === 'best-connectivity' && this.configState.turnServers.length > 0) {
      iceServers.push(...this.configState.turnServers);
    }

    return {
      iceServers,
      iceTransportPolicy: 'all',
      iceCandidatePoolSize: 2,
    };
  }

  /**
   * Inspects RTCPeerConnection.getStats() to determine whether the active selected
   * candidate pair is Direct P2P (host/srflx/prflx) or relayed through TURN (relay).
   */
  async detectActiveTransportPath(pc: RTCPeerConnection): Promise<TransportPath> {
    if (pc.connectionState === 'failed' || pc.iceConnectionState === 'failed') {
      return 'failed';
    }
    if (pc.connectionState !== 'connected' && pc.iceConnectionState !== 'connected' && pc.iceConnectionState !== 'completed') {
      return 'connecting';
    }

    try {
      const stats = await pc.getStats();
      let selectedPair: Record<string, unknown> | undefined;
      const localCandidates = new Map<string, Record<string, unknown>>();
      const remoteCandidates = new Map<string, Record<string, unknown>>();

      stats.forEach((report) => {
        const rec = report as unknown as Record<string, unknown>;
        if (rec.type === 'local-candidate' && typeof rec.id === 'string') {
          localCandidates.set(rec.id, rec);
        } else if (rec.type === 'remote-candidate' && typeof rec.id === 'string') {
          remoteCandidates.set(rec.id, rec);
        } else if (
          rec.type === 'candidate-pair' &&
          (rec.selected === true || rec.nominated === true) &&
          rec.state === 'succeeded'
        ) {
          selectedPair = rec;
        }
      });

      if (!selectedPair) {
        stats.forEach((report) => {
          const rec = report as unknown as Record<string, unknown>;
          if (rec.type === 'transport' && typeof rec.selectedCandidatePairId === 'string') {
            const pair = stats.get(rec.selectedCandidatePairId) as unknown as
              | Record<string, unknown>
              | undefined;
            if (pair) selectedPair = pair;
          }
        });
      }

      if (!selectedPair) {
        return 'connecting';
      }

      const localId = typeof selectedPair.localCandidateId === 'string' ? selectedPair.localCandidateId : '';
      const remoteId = typeof selectedPair.remoteCandidateId === 'string' ? selectedPair.remoteCandidateId : '';
      const local = localCandidates.get(localId);
      const remote = remoteCandidates.get(remoteId);

      if (local?.candidateType === 'relay' || remote?.candidateType === 'relay') {
        return 'turn-relay';
      }
      if (local?.candidateType || remote?.candidateType) {
        return 'direct-p2p';
      }
    } catch {
      // Some browsers restrict detailed candidate stats
    }

    return 'unknown';
  }
}
