import { describe, expect, it, vi } from 'vitest';
import { TransferManager } from '@/services/transfer/TransferManager';
import { HashManager } from '@/services/security/HashManager';
import type { WebRTCService } from '@/services/webrtc/WebRTCService';
import type { ValidatedControlMessage } from '@/services/security/InputValidator';

/**
 * Paired in-memory DataChannel harness for unit testing TransferManager protocol logic
 * (chunking, receiver acceptance, SHA-256 verification, rejection, cancellation).
 */
function createPairedTransferManagers() {
  let senderMgr: TransferManager;
  let receiverMgr: TransferManager;

  const makeMockWebRTC = (peerSide: 'sender' | 'receiver'): WebRTCService => {
    const deliverControl = (msg: ValidatedControlMessage) => {
      const target = peerSide === 'sender' ? receiverMgr : senderMgr;
      void target.handleControlMessage(msg);
    };
    const deliverBinary = (buf: ArrayBuffer) => {
      const target = peerSide === 'sender' ? receiverMgr : senderMgr;
      void target.handleBinaryMessage(buf);
    };

    return {
      getSnapshot: () => ({ maxMessageSize: 65536 }),
      dataChannelManager: {
        isOpen: () => true,
        getBufferedAmount: () => 0,
      },
      sendControlMessage: (msg: ValidatedControlMessage) => {
        queueMicrotask(() => deliverControl(msg));
      },
      sendBinaryFrame: (buf: ArrayBuffer) => {
        queueMicrotask(() => deliverBinary(buf));
      },
    } as unknown as WebRTCService;
  };

  senderMgr = new TransferManager(makeMockWebRTC('sender'));
  receiverMgr = new TransferManager(makeMockWebRTC('receiver'));

  return { senderMgr, receiverMgr };
}

describe('TransferManager unit protocol', () => {
  it('requires receiver acceptance and verifies SHA-256 end-to-end', async () => {
    // Polyfill URL.createObjectURL in jsdom if needed
    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn(() => 'blob:mock-url');
      URL.revokeObjectURL = vi.fn();
    }

    const { senderMgr, receiverMgr } = createPairedTransferManagers();
    const content = new Uint8Array(40_000);
    for (let i = 0; i < content.length; i++) {
      content[i] = i % 251;
    }
    const file = new File([content], '../evil/test-doc.bin', {
      type: 'application/octet-stream',
    });
    const expectedHash = await HashManager.hashBlob(file);

    senderMgr.enqueueFiles([file]);

    const sendPromise = senderMgr.startSendingQueue();

    // Wait for receiver to receive FILE_OFFER
    await vi.waitFor(() => {
      const items = receiverMgr.queue.getItems();
      expect(items.length).toBe(1);
      expect(items[0].status).toBe('offering');
    });

    const offeredItem = receiverMgr.queue.getItems()[0];
    expect(offeredItem.sanitizedFileName).toBe('test-doc.bin');

    await receiverMgr.acceptIncomingFile(offeredItem.fileId, false);
    await sendPromise;

    await vi.waitFor(() => {
      const recv = receiverMgr.queue.getItems()[0];
      const send = senderMgr.queue.getItems()[0];
      expect(recv.status).toBe('completed');
      expect(recv.verificationStatus).toBe('verified');
      expect(recv.actualChecksum).toBe(expectedHash);
      expect(send.status).toBe('completed');
      expect(send.verificationStatus).toBe('verified');
    });
  });

  it('aborts transfer cleanly when receiver rejects FILE_OFFER', async () => {
    const { senderMgr, receiverMgr } = createPairedTransferManagers();
    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' });

    senderMgr.enqueueFiles([file]);
    const sendPromise = senderMgr.startSendingQueue();

    await vi.waitFor(() => {
      expect(receiverMgr.queue.getItems()[0]?.status).toBe('offering');
    });

    const offered = receiverMgr.queue.getItems()[0];
    receiverMgr.rejectIncomingFile(offered.fileId);

    await sendPromise;
    expect(senderMgr.queue.getItems()[0].status).toBe('rejected');
    expect(receiverMgr.queue.getItems()[0].status).toBe('rejected');
  });
});
