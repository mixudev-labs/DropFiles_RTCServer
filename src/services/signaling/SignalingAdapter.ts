import type { SignalingPayload } from '@/types/signaling';

export type SignalingAdapterStatus =
  | 'idle'
  | 'connecting'
  | 'ready'
  | 'error'
  | 'closed';

export interface SignalingAdapter {
  readonly mode: 'pusher' | 'local' | 'manual';
  connect(): Promise<void>;
  send(payload: SignalingPayload): Promise<void>;
  disconnect(): Promise<void>;
  onMessage(listener: (payload: SignalingPayload) => void): () => void;
  onStatusChange(listener: (status: SignalingAdapterStatus, detail?: string) => void): () => void;
}
