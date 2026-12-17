import type { FileWriter, FinalizedFileResult } from './FileWriter';

/**
 * Fallback receiver writer that stores discrete Uint8Array slices
 * (never allocating a single giant ArrayBuffer) and materializes a Blob on finalize.
 */
export class MemoryFileWriter implements FileWriter {
  readonly mode = 'memory' as const;
  private chunks: Uint8Array<ArrayBuffer>[] = [];
  private closed = false;

  async init(): Promise<void> {
    this.chunks = [];
    this.closed = false;
  }

  async writeChunk(chunk: Uint8Array): Promise<void> {
    if (this.closed) {
      throw new Error('MemoryFileWriter sudah ditutup.');
    }
    // Copy slice to a standalone ArrayBuffer so detached WebRTC buffers cannot mutate it
    const copy = new Uint8Array(chunk.byteLength);
    copy.set(chunk);
    this.chunks.push(copy);
  }

  async finalize(mimeType: string): Promise<FinalizedFileResult> {
    this.closed = true;
    const blob = new Blob(this.chunks, { type: mimeType });
    const downloadUrl = URL.createObjectURL(blob);
    // Release chunk array references promptly once Blob holds them
    this.chunks = [];

    return {
      downloadUrl,
      savedDirectly: false,
      storageMode: this.mode,
      cleanup: async () => {
        URL.revokeObjectURL(downloadUrl);
      },
    };
  }

  async abort(): Promise<void> {
    this.closed = true;
    this.chunks = [];
  }
}
