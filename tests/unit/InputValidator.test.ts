import { describe, expect, it } from 'vitest';
import {
  ControlMessageSchema,
  ManualPairingBundleSchema,
  sanitizeFilename,
  sanitizeMimeType,
} from '@/services/security/InputValidator';

describe('InputValidator', () => {
  it('sanitizes path traversal, control characters, and Windows reserved filenames', () => {
    expect(sanitizeFilename('../../../etc/passwd')).toBe('passwd');
    expect(sanitizeFilename('..\\..\\Windows\\system32\\cmd.exe')).toBe('cmd.exe');
    expect(sanitizeFilename('CON.txt')).toBe('file_CON.txt');
    expect(sanitizeFilename('hello\x00world\n.pdf')).toBe('helloworld.pdf');
    expect(sanitizeFilename('   ...   ')).toBe('droplink-file');

    const longName = `${'a'.repeat(300)}.pdf`;
    const sanitizedLong = sanitizeFilename(longName);
    expect(sanitizedLong.length).toBeLessThanOrEqual(255);
    expect(sanitizedLong.endsWith('.pdf')).toBe(true);
  });

  it('neutralizes active HTML/SVG/JS MIME types to application/octet-stream', () => {
    expect(sanitizeMimeType('text/html; charset=utf-8')).toBe('application/octet-stream');
    expect(sanitizeMimeType('image/svg+xml')).toBe('application/octet-stream');
    expect(sanitizeMimeType('application/javascript')).toBe('application/octet-stream');
    expect(sanitizeMimeType('application/pdf')).toBe('application/pdf');
    expect(sanitizeMimeType('not-a-mime')).toBe('application/octet-stream');
  });

  it('validates versioned control messages and rejects malformed payloads', () => {
    const valid = ControlMessageSchema.safeParse({
      version: '1.0',
      type: 'FILE_OFFER',
      metadata: {
        transferId: 'tr-1234',
        fileId: 'fi-1234',
        fileName: 'report.pdf',
        fileSize: 1024,
        mimeType: 'application/pdf',
        lastModified: 1700000000,
        chunkSize: 16384,
        totalChunks: 1,
      },
    });
    expect(valid.success).toBe(true);

    const invalidVersion = ControlMessageSchema.safeParse({
      version: '0.1',
      type: 'PING',
      timestamp: 123,
    });
    expect(invalidVersion.success).toBe(false);
  });

  it('validates ManualPairingBundle protocol version', () => {
    const bad = ManualPairingBundleSchema.safeParse({
      protocolVersion: 'wrong-version',
      kind: 'offer',
      sessionId: 'sess-12345678',
      peerId: 'peer-1234',
      device: { peerId: 'peer-1234', deviceName: 'Test', platform: 'Linux', browser: 'Chrome' },
      sdp: 'v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\n',
      createdAt: Date.now(),
    });
    expect(bad.success).toBe(false);
  });
});
