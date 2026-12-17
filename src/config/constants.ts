export const PROTOCOL_VERSION = '1.0' as const;
export const MANUAL_PAIRING_PROTOCOL_VERSION = 'droplink-manual/1' as const;

/** Default initial WebRTC DataChannel chunk size (16 KiB for broad browser compatibility). */
export const DEFAULT_CHUNK_SIZE = 16 * 1024;

/** Maximum chunk size ceiling when SCTP maxMessageSize allows larger payloads. */
export const MAX_CHUNK_SIZE = 64 * 1024;

/** Backpressure watermarks for RTCDataChannel.bufferedAmount. */
export const BACKPRESSURE_HIGH_WATERMARK = 1024 * 1024; // 1 MiB
export const BACKPRESSURE_LOW_WATERMARK = 256 * 1024; // 256 KiB

/** Default invitation session TTL (15 minutes). */
export const SESSION_TTL_MS = 15 * 60 * 1000;

/** Maximum sanitized filename length. */
export const MAX_FILENAME_LENGTH = 255;

/** Safe advisory threshold when browser lacks streaming FS/OPFS and falls back to Blob memory. */
export const MEMORY_FALLBACK_ADVISORY_BYTES = 200 * 1024 * 1024; // 200 MiB

/** Pusher client event batching window for Trickle ICE candidates. */
export const ICE_BATCH_INTERVAL_MS = 120;

/** Binary chunk frame header magic byte. */
export const CHUNK_FRAME_VERSION = 0x01;

/** Heartbeat interval for active DataChannel liveness checks. */
export const DATACHANNEL_PING_INTERVAL_MS = 10_000;
