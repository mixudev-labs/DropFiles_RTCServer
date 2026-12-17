import { describe, expect, it } from 'vitest';
import { decodeChunkFrame, encodeChunkFrame } from '@/services/transfer/TransferProtocol';

describe('TransferProtocol binary chunk framing', () => {
  it('round-trips fileId, chunkIndex, and binary payload accurately', () => {
    const payload = new Uint8Array([0, 1, 2, 3, 250, 251, 255]);
    const encoded = encodeChunkFrame('file_abc123', 42, payload);
    const decoded = decodeChunkFrame(encoded);

    expect(decoded.fileId).toBe('file_abc123');
    expect(decoded.chunkIndex).toBe(42);
    expect(Array.from(decoded.payload)).toEqual([0, 1, 2, 3, 250, 251, 255]);
  });

  it('throws on truncated or unsupported version frames', () => {
    const bad = new Uint8Array([0x09, 0x04, 0x61, 0x62, 0x63, 0x64, 0, 0, 0, 0]).buffer;
    expect(() => decodeChunkFrame(bad)).toThrow();
    expect(() => decodeChunkFrame(new ArrayBuffer(3))).toThrow();
  });
});
