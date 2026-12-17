import type { StorageMode } from '@/types/transfer';

export interface FinalizedFileResult {
  downloadUrl?: string;
  savedDirectly: boolean;
  storageMode: StorageMode;
  cleanup?: () => Promise<void>;
}

export interface FileWriter {
  readonly mode: StorageMode;
  init(): Promise<void>;
  writeChunk(chunk: Uint8Array): Promise<void>;
  finalize(mimeType: string): Promise<FinalizedFileResult>;
  abort(): Promise<void>;
}
