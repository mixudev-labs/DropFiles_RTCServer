import { DEFAULT_CHUNK_SIZE, MAX_CHUNK_SIZE } from '@/config/constants';

const FRAME_HEADER_OVERHEAD = 72; // Generous upper bound for binary frame header

export class ChunkManager {
  /**
   * Computes a safe chunk size bounded by RTCSctpTransport.maxMessageSize when available.
   */
  static computeSafeChunkSize(sctpMaxMessageSize: number | null): number {
    if (!sctpMaxMessageSize || !Number.isFinite(sctpMaxMessageSize) || sctpMaxMessageSize <= 0) {
      return DEFAULT_CHUNK_SIZE;
    }

    const availablePayload = Math.max(4096, sctpMaxMessageSize - FRAME_HEADER_OVERHEAD);
    return Math.min(DEFAULT_CHUNK_SIZE, MAX_CHUNK_SIZE, availablePayload);
  }

  static computeTotalChunks(fileSize: number, chunkSize: number): number {
    if (fileSize <= 0) return 0;
    return Math.ceil(fileSize / chunkSize);
  }

  /**
   * Reads a single slice from a File/Blob without loading the entire file into RAM.
   */
  static async readChunk(
    file: Blob,
    chunkIndex: number,
    chunkSize: number,
  ): Promise<Uint8Array> {
    const start = chunkIndex * chunkSize;
    const end = Math.min(start + chunkSize, file.size);
    const buffer = await file.slice(start, end).arrayBuffer();
    return new Uint8Array(buffer);
  }
}
