import { hasOpfsSupport } from '@/utils/format';
import { FileSystemAccessWriter } from './FileSystemAccessWriter';
import type { FileWriter } from './FileWriter';
import { MemoryFileWriter } from './MemoryFileWriter';
import { OpfsFileWriter } from './OpfsFileWriter';

/**
 * Selects the optimal browser storage writer:
 * 1. File System Access API (when user provided a save FileHandle)
 * 2. Origin Private File System (OPFS) temporary streaming file
 * 3. Discrete-chunk Memory Blob fallback
 */
export async function createOptimalFileWriter(options: {
  transferId: string;
  saveFileHandle?: FileSystemFileHandle | null;
}): Promise<FileWriter> {
  if (options.saveFileHandle) {
    const writer = new FileSystemAccessWriter(options.saveFileHandle);
    await writer.init();
    return writer;
  }

  if (await hasOpfsSupport()) {
    try {
      const opfsWriter = new OpfsFileWriter(options.transferId);
      await opfsWriter.init();
      return opfsWriter;
    } catch {
      // Fallback to MemoryFileWriter if OPFS quota/writable stream fails (e.g. private browsing)
    }
  }

  const memWriter = new MemoryFileWriter();
  await memWriter.init();
  return memWriter;
}
