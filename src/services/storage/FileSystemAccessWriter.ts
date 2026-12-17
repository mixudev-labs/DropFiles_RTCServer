import type { FileWriter, FinalizedFileResult } from './FileWriter';

/**
 * Streams incoming chunks directly to a user-selected disk file via the File System Access API.
 * Only available when the user invokes window.showSaveFilePicker() before transfer begins.
 */
export class FileSystemAccessWriter implements FileWriter {
  readonly mode = 'fs-access' as const;

  private readonly fileHandle: FileSystemFileHandle;
  private writable: FileSystemWritableFileStream | null = null;

  constructor(fileHandle: FileSystemFileHandle) {
    this.fileHandle = fileHandle;
  }

  async init(): Promise<void> {
    this.writable = await this.fileHandle.createWritable();
  }

  async writeChunk(chunk: Uint8Array): Promise<void> {
    if (!this.writable) {
      throw new Error('FileSystemAccessWriter belum diinisialisasi.');
    }
    const copy = new Uint8Array(chunk.byteLength);
    copy.set(chunk);
    await this.writable.write(copy);
  }

  async finalize(_mimeType: string): Promise<FinalizedFileResult> {
    if (!this.writable) {
      throw new Error('FileSystemAccessWriter tidak aktif.');
    }
    await this.writable.close();
    this.writable = null;
    return {
      savedDirectly: true,
      storageMode: this.mode,
    };
  }

  async abort(): Promise<void> {
    try {
      if (this.writable) {
        await this.writable.abort();
      }
    } catch {
      // Ignore abort errors
    } finally {
      this.writable = null;
    }
  }
}
