import { CHUNK_FRAME_VERSION, PROTOCOL_VERSION } from '@/config/constants';
import type { ValidatedControlMessage } from '@/services/security/InputValidator';
import type { FileMetadata } from '@/types/transfer';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export interface DecodedChunkFrame {
  fileId: string;
  chunkIndex: number;
  payload: Uint8Array;
}

/**
 * Encodes a binary file chunk into a compact, self-identifying WebRTC DataChannel frame:
 * [1B version (0x01)] [1B fileIdByteLen] [fileId UTF-8 bytes] [4B chunkIndex uint32 BE] [payload bytes]
 */
export function encodeChunkFrame(
  fileId: string,
  chunkIndex: number,
  payload: Uint8Array,
): ArrayBuffer {
  const fileIdBytes = textEncoder.encode(fileId);
  if (fileIdBytes.length === 0 || fileIdBytes.length > 64) {
    throw new Error('Invalid fileId length for binary chunk frame.');
  }

  const headerSize = 2 + fileIdBytes.length + 4;
  const frameBuffer = new ArrayBuffer(headerSize + payload.byteLength);
  const frameView = new Uint8Array(frameBuffer);
  const dataView = new DataView(frameBuffer);

  frameView[0] = CHUNK_FRAME_VERSION;
  frameView[1] = fileIdBytes.length;
  frameView.set(fileIdBytes, 2);
  dataView.setUint32(2 + fileIdBytes.length, chunkIndex, false);
  frameView.set(payload, headerSize);

  return frameBuffer;
}

/**
 * Decodes a binary WebRTC DataChannel frame without copying payload bytes.
 */
export function decodeChunkFrame(buffer: ArrayBuffer): DecodedChunkFrame {
  if (buffer.byteLength < 7) {
    throw new Error('Binary frame too short.');
  }

  const bytes = new Uint8Array(buffer);
  const version = bytes[0];
  if (version !== CHUNK_FRAME_VERSION) {
    throw new Error(`Unsupported binary chunk version: ${version}`);
  }

  const fileIdLength = bytes[1];
  const headerSize = 2 + fileIdLength + 4;
  if (fileIdLength === 0 || fileIdLength > 64 || buffer.byteLength < headerSize) {
    throw new Error('Malformed binary chunk header.');
  }

  const fileId = textDecoder.decode(bytes.subarray(2, 2 + fileIdLength));
  const dataView = new DataView(buffer);
  const chunkIndex = dataView.getUint32(2 + fileIdLength, false);
  const payload = bytes.subarray(headerSize);

  return { fileId, chunkIndex, payload };
}

export const TransferControlMessages = {
  fileOffer(metadata: FileMetadata): ValidatedControlMessage {
    return { version: PROTOCOL_VERSION, type: 'FILE_OFFER', metadata };
  },
  fileAccept(transferId: string, fileId: string): ValidatedControlMessage {
    return { version: PROTOCOL_VERSION, type: 'FILE_ACCEPT', transferId, fileId };
  },
  fileReject(transferId: string, fileId: string, reason?: string): ValidatedControlMessage {
    return { version: PROTOCOL_VERSION, type: 'FILE_REJECT', transferId, fileId, reason };
  },
  fileStart(transferId: string, fileId: string): ValidatedControlMessage {
    return { version: PROTOCOL_VERSION, type: 'FILE_START', transferId, fileId };
  },
  fileEnd(params: {
    transferId: string;
    fileId: string;
    checksum: string;
    totalBytes: number;
    totalChunks: number;
  }): ValidatedControlMessage {
    return { version: PROTOCOL_VERSION, type: 'FILE_END', ...params };
  },
  fileComplete(params: {
    transferId: string;
    fileId: string;
    verified: boolean;
    checksum: string;
  }): ValidatedControlMessage {
    return { version: PROTOCOL_VERSION, type: 'FILE_COMPLETE', ...params };
  },
  fileCancel(transferId: string, fileId: string, reason?: string): ValidatedControlMessage {
    return { version: PROTOCOL_VERSION, type: 'FILE_CANCEL', transferId, fileId, reason };
  },
  fileError(transferId: string, fileId: string, message: string): ValidatedControlMessage {
    return { version: PROTOCOL_VERSION, type: 'FILE_ERROR', transferId, fileId, message };
  },
  pause(transferId: string, fileId: string): ValidatedControlMessage {
    return { version: PROTOCOL_VERSION, type: 'TRANSFER_PAUSE', transferId, fileId };
  },
  resume(transferId: string, fileId: string): ValidatedControlMessage {
    return { version: PROTOCOL_VERSION, type: 'TRANSFER_RESUME', transferId, fileId };
  },
  ping(): ValidatedControlMessage {
    return { version: PROTOCOL_VERSION, type: 'PING', timestamp: Date.now() };
  },
  pong(timestamp: number): ValidatedControlMessage {
    return { version: PROTOCOL_VERSION, type: 'PONG', timestamp };
  },
};
