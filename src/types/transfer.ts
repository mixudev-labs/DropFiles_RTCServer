export type ControlMessageType =
  | 'HELLO'
  | 'DEVICE_INFO'
  | 'FILE_OFFER'
  | 'FILE_ACCEPT'
  | 'FILE_REJECT'
  | 'FILE_START'
  | 'FILE_END'
  | 'FILE_COMPLETE'
  | 'FILE_CANCEL'
  | 'FILE_ERROR'
  | 'TRANSFER_PAUSE'
  | 'TRANSFER_RESUME'
  | 'PING'
  | 'PONG';

export type TransferStatus =
  | 'queued'
  | 'offering'
  | 'accepted'
  | 'rejected'
  | 'transferring'
  | 'paused'
  | 'verifying'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type VerificationStatus = 'pending' | 'verifying' | 'verified' | 'failed';

export type StorageMode = 'fs-access' | 'opfs' | 'memory';

export interface FileMetadata {
  transferId: string;
  fileId: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  lastModified: number;
  chunkSize: number;
  totalChunks: number;
  checksum?: string;
}

export interface FileTransferItem {
  transferId: string;
  fileId: string;
  fileName: string;
  sanitizedFileName: string;
  fileSize: number;
  mimeType: string;
  lastModified: number;
  chunkSize: number;
  totalChunks: number;
  bytesTransferred: number;
  chunksTransferred: number;
  speedBytesPerSec: number;
  etaSeconds: number | null;
  expectedChecksum?: string;
  actualChecksum?: string;
  status: TransferStatus;
  verificationStatus: VerificationStatus;
  storageMode?: StorageMode;
  error?: string;
  startedAt?: number;
  completedAt?: number;
  downloadUrl?: string;
  savedDirectly?: boolean;
  direction: 'send' | 'receive';
  /** Present only for outgoing transfers (never serialized over signaling). */
  sourceFile?: File;
}
