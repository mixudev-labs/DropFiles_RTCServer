export type ConnectionState =
  | 'Idle'
  | 'Creating Session'
  | 'Waiting For Peer'
  | 'Pairing'
  | 'Connecting'
  | 'Connected'
  | 'Reconnecting'
  | 'Disconnected'
  | 'Failed'
  | 'Closed';

export type IceMode = 'best-connectivity' | 'direct-only';

export type TransportPath =
  | 'unknown'
  | 'connecting'
  | 'direct-p2p'
  | 'turn-relay'
  | 'failed';

export type PairingMethod = 'pusher' | 'local' | 'manual';

export interface IceServerEntry {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface IceConfigState {
  stunServers: IceServerEntry[];
  turnServers: IceServerEntry[];
  turnConfigured: boolean;
  turnProvider: 'metered' | 'cloudflare' | 'hmac-rest' | 'none';
  ttlSeconds?: number;
  loadedFromServer: boolean;
}

export interface DeviceInfo {
  peerId: string;
  deviceName: string;
  platform: string;
  browser: string;
}

export interface SessionInfo {
  sessionId: string;
  pairingToken: string;
  channelName: string;
  createdAt: number;
  expiresAt: number;
  role: 'sender' | 'receiver';
  pairingMethod: PairingMethod;
}
