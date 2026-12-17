import type { DeviceInfo } from './session';

export interface SignalingIceCandidate {
  candidate: string;
  sdpMid: string | null;
  sdpMLineIndex: number | null;
  usernameFragment?: string | null;
}

export interface SignalingHelloPayload {
  type: 'hello';
  senderPeerId: string;
  pairingToken: string;
  device: DeviceInfo;
  sentAt: number;
}

export interface SignalingOfferPayload {
  type: 'offer';
  senderPeerId: string;
  targetPeerId: string;
  pairingToken: string;
  sdp: string;
}

export interface SignalingAnswerPayload {
  type: 'answer';
  senderPeerId: string;
  targetPeerId: string;
  pairingToken: string;
  sdp: string;
}

export interface SignalingIceBatchPayload {
  type: 'ice-batch';
  senderPeerId: string;
  targetPeerId: string;
  pairingToken: string;
  candidates: SignalingIceCandidate[];
}

export interface SignalingPairingRejectPayload {
  type: 'pairing-reject';
  senderPeerId: string;
  reason: 'session-busy' | 'user-rejected' | 'expired' | 'invalid-token';
}

export interface SignalingSessionClosePayload {
  type: 'session-close';
  senderPeerId: string;
  reason: string;
}

export type SignalingPayload =
  | SignalingHelloPayload
  | SignalingOfferPayload
  | SignalingAnswerPayload
  | SignalingIceBatchPayload
  | SignalingPairingRejectPayload
  | SignalingSessionClosePayload;

export interface ManualPairingBundle {
  protocolVersion: 'droplink-manual/1';
  kind: 'offer' | 'answer';
  sessionId: string;
  peerId: string;
  device: DeviceInfo;
  sdp: string;
  createdAt: number;
}
