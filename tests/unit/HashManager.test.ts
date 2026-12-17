import { describe, expect, it } from 'vitest';
import { HashManager, IncrementalHasher } from '@/services/security/HashManager';

describe('HashManager & IncrementalHasher', () => {
  it('computes identical SHA-256 across incremental chunks and Blob slicing', async () => {
    const part1 = new TextEncoder().encode('DropLink-');
    const part2 = new TextEncoder().encode('PeerToPeer-');
    const part3 = new TextEncoder().encode('WebRTC-SHA256');

    const inc = new IncrementalHasher();
    inc.update(part1);
    inc.update(part2);
    inc.update(part3);
    const expectedHex = inc.digestHex();

    const blob = new Blob([part1, part2, part3]);
    const hashedBlob = await HashManager.hashBlob(blob, 7);

    expect(hashedBlob).toBe(expectedHex);
    expect(hashedBlob).toMatch(/^[a-f0-9]{64}$/);
  });

  it('rejects updates after digestHex() is finalized', () => {
    const inc = new IncrementalHasher();
    inc.update(new Uint8Array([1, 2, 3]));
    inc.digestHex();
    expect(() => inc.update(new Uint8Array([4]))).toThrow();
  });
});
