import { z } from 'zod';
import { MANUAL_PAIRING_PROTOCOL_VERSION, MAX_FILENAME_LENGTH, PROTOCOL_VERSION } from '@/config/constants';

const WINDOWS_RESERVED_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
]);

const MIME_TYPE_REGEX = /^[a-zA-Z0-9!#$&^_.+-]+\/[a-zA-Z0-9!#$&^_.+-]+$/;
const ACTIVE_CONTENT_MIMES = new Set([
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'application/javascript',
  'text/javascript',
]);

/**
 * Sanitizes an untrusted remote filename before displaying or writing to disk/download.
 * Prevents path traversal, control-character injection, and reserved device names.
 */
export function sanitizeFilename(rawName: string): string {
  // Strip control characters and null bytes
  let cleaned = rawName.replace(/[\x00-\x1f\x7f]/g, '');

  // Take only the base name if any path separators exist
  const segments = cleaned.split(/[\\/]+/);
  cleaned = segments[segments.length - 1] ?? '';

  // Remove traversal sequences and dangerous characters on Windows/macOS/Linux
  cleaned = cleaned
    .trim()
    .replace(/\.\.+/g, '.')
    .replace(/[<>:"|?*]/g, '_')
    .replace(/^[.\s]+|[.\s]+$/g, '');

  if (!cleaned) {
    return 'droplink-file';
  }

  // Guard Windows reserved names (ignoring extension)
  const dotIdx = cleaned.lastIndexOf('.');
  const stem = dotIdx > 0 ? cleaned.slice(0, dotIdx) : cleaned;
  const ext = dotIdx > 0 ? cleaned.slice(dotIdx) : '';

  if (WINDOWS_RESERVED_NAMES.has(stem.toUpperCase())) {
    cleaned = `file_${cleaned}`;
  }

  if (cleaned.length > MAX_FILENAME_LENGTH) {
    const safeExt = ext.slice(0, 24);
    const maxStemLen = Math.max(1, MAX_FILENAME_LENGTH - safeExt.length);
    cleaned = `${stem.slice(0, maxStemLen)}${safeExt}`;
  }

  return cleaned;
}

/**
 * Sanitizes untrusted MIME types and neutralizes active HTML/SVG/JS types
 * when constructing downloadable Blob URLs.
 */
export function sanitizeMimeType(rawMime: string): string {
  const normalized = rawMime.split(';')[0].trim().toLowerCase();
  if (!MIME_TYPE_REGEX.test(normalized)) {
    return 'application/octet-stream';
  }
  if (ACTIVE_CONTENT_MIMES.has(normalized)) {
    return 'application/octet-stream';
  }
  return normalized;
}

export const DeviceInfoSchema = z.object({
  peerId: z.string().min(4).max(64),
  deviceName: z.string().min(1).max(100),
  platform: z.string().min(1).max(40),
  browser: z.string().min(1).max(40),
});

export const IceCandidateSchema = z.object({
  candidate: z.string().max(4096),
  sdpMid: z.string().max(64).nullable(),
  sdpMLineIndex: z.number().int().min(0).max(64).nullable(),
  usernameFragment: z.string().max(128).nullable().optional(),
});

export const SignalingPayloadSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('hello'),
    senderPeerId: z.string().min(4).max(64),
    pairingToken: z.string().min(16).max(128),
    device: DeviceInfoSchema,
    sentAt: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('offer'),
    senderPeerId: z.string().min(4).max(64),
    targetPeerId: z.string().min(4).max(64),
    pairingToken: z.string().min(16).max(128),
    sdp: z.string().min(10).max(32768),
  }),
  z.object({
    type: z.literal('answer'),
    senderPeerId: z.string().min(4).max(64),
    targetPeerId: z.string().min(4).max(64),
    pairingToken: z.string().min(16).max(128),
    sdp: z.string().min(10).max(32768),
  }),
  z.object({
    type: z.literal('ice-batch'),
    senderPeerId: z.string().min(4).max(64),
    targetPeerId: z.string().min(4).max(64),
    pairingToken: z.string().min(16).max(128),
    candidates: z.array(IceCandidateSchema).min(1).max(64),
  }),
  z.object({
    type: z.literal('pairing-reject'),
    senderPeerId: z.string().min(4).max(64),
    reason: z.enum(['session-busy', 'user-rejected', 'expired', 'invalid-token']),
  }),
  z.object({
    type: z.literal('session-close'),
    senderPeerId: z.string().min(4).max(64),
    reason: z.string().max(120),
  }),
]);

export const ManualPairingBundleSchema = z.object({
  protocolVersion: z.literal(MANUAL_PAIRING_PROTOCOL_VERSION),
  kind: z.enum(['offer', 'answer']),
  sessionId: z.string().min(8).max(64),
  peerId: z.string().min(4).max(64),
  device: DeviceInfoSchema,
  sdp: z.string().min(10).max(65536),
  createdAt: z.number().int().positive(),
});

export const FileMetadataSchema = z.object({
  transferId: z.string().min(4).max(64),
  fileId: z.string().min(4).max(64),
  fileName: z.string().min(1).max(512),
  fileSize: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  mimeType: z.string().max(128),
  lastModified: z.number().int().min(0),
  chunkSize: z.number().int().min(1024).max(262144),
  totalChunks: z.number().int().min(0),
  checksum: z.string().regex(/^[a-f0-9]{64}$/i).optional(),
});

export const ControlMessageSchema = z.discriminatedUnion('type', [
  z.object({
    version: z.literal(PROTOCOL_VERSION),
    type: z.literal('HELLO'),
    device: DeviceInfoSchema,
  }),
  z.object({
    version: z.literal(PROTOCOL_VERSION),
    type: z.literal('DEVICE_INFO'),
    device: DeviceInfoSchema,
  }),
  z.object({
    version: z.literal(PROTOCOL_VERSION),
    type: z.literal('FILE_OFFER'),
    metadata: FileMetadataSchema,
  }),
  z.object({
    version: z.literal(PROTOCOL_VERSION),
    type: z.literal('FILE_ACCEPT'),
    transferId: z.string().min(4).max(64),
    fileId: z.string().min(4).max(64),
  }),
  z.object({
    version: z.literal(PROTOCOL_VERSION),
    type: z.literal('FILE_REJECT'),
    transferId: z.string().min(4).max(64),
    fileId: z.string().min(4).max(64),
    reason: z.string().max(200).optional(),
  }),
  z.object({
    version: z.literal(PROTOCOL_VERSION),
    type: z.literal('FILE_START'),
    transferId: z.string().min(4).max(64),
    fileId: z.string().min(4).max(64),
  }),
  z.object({
    version: z.literal(PROTOCOL_VERSION),
    type: z.literal('FILE_END'),
    transferId: z.string().min(4).max(64),
    fileId: z.string().min(4).max(64),
    checksum: z.string().regex(/^[a-f0-9]{64}$/i),
    totalBytes: z.number().int().min(0),
    totalChunks: z.number().int().min(0),
  }),
  z.object({
    version: z.literal(PROTOCOL_VERSION),
    type: z.literal('FILE_COMPLETE'),
    transferId: z.string().min(4).max(64),
    fileId: z.string().min(4).max(64),
    verified: z.boolean(),
    checksum: z.string().regex(/^[a-f0-9]{64}$/i),
  }),
  z.object({
    version: z.literal(PROTOCOL_VERSION),
    type: z.literal('FILE_CANCEL'),
    transferId: z.string().min(4).max(64),
    fileId: z.string().min(4).max(64),
    reason: z.string().max(200).optional(),
  }),
  z.object({
    version: z.literal(PROTOCOL_VERSION),
    type: z.literal('FILE_ERROR'),
    transferId: z.string().min(4).max(64),
    fileId: z.string().min(4).max(64),
    message: z.string().max(300),
  }),
  z.object({
    version: z.literal(PROTOCOL_VERSION),
    type: z.literal('TRANSFER_PAUSE'),
    transferId: z.string().min(4).max(64),
    fileId: z.string().min(4).max(64),
  }),
  z.object({
    version: z.literal(PROTOCOL_VERSION),
    type: z.literal('TRANSFER_RESUME'),
    transferId: z.string().min(4).max(64),
    fileId: z.string().min(4).max(64),
  }),
  z.object({
    version: z.literal(PROTOCOL_VERSION),
    type: z.literal('PING'),
    timestamp: z.number().int().positive(),
  }),
  z.object({
    version: z.literal(PROTOCOL_VERSION),
    type: z.literal('PONG'),
    timestamp: z.number().int().positive(),
  }),
]);

export type ValidatedControlMessage = z.infer<typeof ControlMessageSchema>;
