import { sha256 } from '@noble/hashes/sha2.js';

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

/**
 * Incremental SHA-256 hasher that processes chunks sequentially
 * without holding the entire file in RAM.
 */
export class IncrementalHasher {
  private readonly hasher = sha256.create();
  private finalized = false;

  update(chunk: Uint8Array): void {
    if (this.finalized) {
      throw new Error('Cannot update IncrementalHasher after digestHex() has been called.');
    }
    this.hasher.update(chunk);
  }

  digestHex(): string {
    if (this.finalized) {
      throw new Error('IncrementalHasher digestHex() has already been consumed.');
    }
    this.finalized = true;
    return bytesToHex(this.hasher.digest());
  }
}

export class HashManager {
  static createIncrementalHasher(): IncrementalHasher {
    return new IncrementalHasher();
  }

  /**
   * Computes SHA-256 of a Blob/File incrementally via File.slice().
   */
  static async hashBlob(
    blob: Blob,
    sliceSize = 256 * 1024,
    onProgress?: (hashedBytes: number) => void,
    signal?: AbortSignal,
  ): Promise<string> {
    const hasher = new IncrementalHasher();
    let offset = 0;

    while (offset < blob.size) {
      if (signal?.aborted) {
        throw new DOMException('Hashing aborted', 'AbortError');
      }
      const end = Math.min(offset + sliceSize, blob.size);
      const buffer = await blob.slice(offset, end).arrayBuffer();
      hasher.update(new Uint8Array(buffer));
      offset = end;
      onProgress?.(offset);
    }

    return hasher.digestHex();
  }
}
