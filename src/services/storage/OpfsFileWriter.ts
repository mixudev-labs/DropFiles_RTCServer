import type { FileWriter, FinalizedFileResult } from './FileWriter';

const OPFS_TEMP_DIR = 'droplink-temp';

/**
 * Cleans up any incomplete temporary files left in OPFS from prior sessions.
 * Called on application startup and when sessions end.
 */
export async function cleanupStaleOpfsTempFiles(): Promise<void> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.getDirectory !== 'function'
  ) {
    return;
  }

  try {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(OPFS_TEMP_DIR, { recursive: true });
  } catch {
    // Directory did not exist or OPFS not accessible
  }
}

/**
 * Streams incoming chunks directly to an ephemeral Origin Private File System (OPFS) file
 * so large transfers do not exhaust JS heap RAM. Temporary files are removed after cleanup/abort.
 */
export class OpfsFileWriter implements FileWriter {
  readonly mode = 'opfs' as const;

  private readonly tempFileName: string;
  private dirHandle: FileSystemDirectoryHandle | null = null;
  private fileHandle: FileSystemFileHandle | null = null;
  private writable: FileSystemWritableFileStream | null = null;

  constructor(transferId: string) {
    const safeId = transferId.replace(/[^A-Za-z0-9_-]/g, '');
    this.tempFileName = `tmp-${safeId || Date.now()}.bin`;
  }

  async init(): Promise<void> {
    const root = await navigator.storage.getDirectory();
    this.dirHandle = await root.getDirectoryHandle(OPFS_TEMP_DIR, { create: true });
    this.fileHandle = await this.dirHandle.getFileHandle(this.tempFileName, { create: true });
    this.writable = await this.fileHandle.createWritable();
  }

  async writeChunk(chunk: Uint8Array): Promise<void> {
    if (!this.writable) {
      throw new Error('OpfsFileWriter belum diinisialisasi.');
    }
    const copy = new Uint8Array(chunk.byteLength);
    copy.set(chunk);
    await this.writable.write(copy);
  }

  async finalize(mimeType: string): Promise<FinalizedFileResult> {
    if (!this.writable || !this.fileHandle) {
      throw new Error('OpfsFileWriter tidak aktif.');
    }
    await this.writable.close();
    this.writable = null;

    const rawFile = await this.fileHandle.getFile();
    const typedFile = new File([rawFile], rawFile.name, { type: mimeType });
    const downloadUrl = URL.createObjectURL(typedFile);

    return {
      downloadUrl,
      savedDirectly: false,
      storageMode: this.mode,
      cleanup: async () => {
        URL.revokeObjectURL(downloadUrl);
        await this.removeTempFile();
      },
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
      await this.removeTempFile();
    }
  }

  private async removeTempFile(): Promise<void> {
    if (this.dirHandle) {
      try {
        await this.dirHandle.removeEntry(this.tempFileName);
      } catch {
        // Ignore if already removed
      }
    }
    this.fileHandle = null;
  }
}
