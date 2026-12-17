import { generateRandomBase64Url } from '@/services/security/SessionManager';
import { IncrementalHasher } from '@/services/security/HashManager';
import {
  sanitizeFilename,
  sanitizeMimeType,
  type ValidatedControlMessage,
} from '@/services/security/InputValidator';
import { createOptimalFileWriter } from '@/services/storage';
import type { FileWriter } from '@/services/storage/FileWriter';
import type { WebRTCService } from '@/services/webrtc/WebRTCService';
import type { FileMetadata, FileTransferItem } from '@/types/transfer';
import { BackpressureManager } from './BackpressureManager';
import { ChunkManager } from './ChunkManager';
import { TransferQueue } from './TransferQueue';
import {
  decodeChunkFrame,
  encodeChunkFrame,
  TransferControlMessages,
} from './TransferProtocol';

interface ActiveReceiveContext {
  transferId: string;
  fileId: string;
  metadata: FileMetadata;
  sanitizedMime: string;
  writer: FileWriter;
  hasher: IncrementalHasher;
  receivedBytes: number;
  receivedChunks: number;
  expectedChunkIndex: number;
}

interface ActiveSendContext {
  transferId: string;
  fileId: string;
  abortController: AbortController;
  paused: boolean;
  resumeWaiters: Array<() => void>;
}

/**
 * Coordinates sequential outgoing file transfers, receiver offer approval,
 * chunk streaming with backpressure, incremental SHA-256 verification, and storage cleanup.
 */
export class TransferManager {
  readonly queue = new TransferQueue();
  private readonly backpressure = new BackpressureManager();
  private readonly webrtc: WebRTCService;

  private listeners = new Set<(items: FileTransferItem[]) => void>();
  private cleanupCallbacks: Array<() => Promise<void>> = [];

  private isSendingLoopRunning = false;
  private activeSend: ActiveSendContext | null = null;
  private pendingOfferDecisions = new Map<
    string,
    { resolve: (accepted: boolean) => void }
  >();
  private pendingCompletionVerify = new Map<
    string,
    { resolve: (result: { verified: boolean; checksum: string }) => void }
  >();

  private activeReceives = new Map<string, ActiveReceiveContext>();
  private pendingSaveHandles = new Map<string, FileSystemFileHandle | null>();
  private incomingChain: Promise<void> = Promise.resolve();

  constructor(webrtc: WebRTCService) {
    this.webrtc = webrtc;
  }

  private enqueueIncoming(task: () => Promise<void>): Promise<void> {
    const next = this.incomingChain.then(task, task);
    this.incomingChain = next.catch(() => {
      // Keep incoming chain alive across individual message errors
    });
    return next;
  }

  subscribe(listener: (items: FileTransferItem[]) => void): () => void {
    this.listeners.add(listener);
    listener(this.queue.getItems());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const items = this.queue.getItems();
    for (const listener of this.listeners) {
      listener(items);
    }
  }

  notifyBufferedAmountLow(): void {
    this.backpressure.notifyBufferLow();
  }

  enqueueFiles(files: File[]): FileTransferItem[] {
    const chunkSize = ChunkManager.computeSafeChunkSize(
      this.webrtc.getSnapshot().maxMessageSize,
    );

    const added: FileTransferItem[] = [];
    for (const file of files) {
      const fileId = generateRandomBase64Url(10);
      const transferId = generateRandomBase64Url(10);
      const totalChunks = ChunkManager.computeTotalChunks(file.size, chunkSize);

      const item: FileTransferItem = {
        transferId,
        fileId,
        fileName: file.name,
        sanitizedFileName: sanitizeFilename(file.name),
        fileSize: file.size,
        mimeType: sanitizeMimeType(file.type || 'application/octet-stream'),
        lastModified: file.lastModified || Date.now(),
        chunkSize,
        totalChunks,
        bytesTransferred: 0,
        chunksTransferred: 0,
        speedBytesPerSec: 0,
        etaSeconds: null,
        status: 'queued',
        verificationStatus: 'pending',
        direction: 'send',
        sourceFile: file,
      };

      this.queue.addItem(item);
      added.push(item);
    }

    this.emit();
    return added;
  }

  removeQueuedFile(fileId: string): boolean {
    const removed = this.queue.removeItem(fileId);
    if (removed) {
      this.emit();
    }
    return removed;
  }

  async startSendingQueue(): Promise<void> {
    if (this.isSendingLoopRunning) return;
    if (!this.webrtc.dataChannelManager.isOpen()) {
      throw new Error('Koneksi DataChannel WebRTC belum terbuka.');
    }

    this.isSendingLoopRunning = true;
    try {
      while (true) {
        const nextItem = this.queue.nextQueuedSend();
        if (!nextItem) break;
        if (!this.webrtc.dataChannelManager.isOpen()) {
          this.queue.updateItem(nextItem.fileId, {
            status: 'failed',
            error: 'Koneksi terputus sebelum file mulai dikirim.',
          });
          this.emit();
          break;
        }
        await this.sendSingleFile(nextItem);
      }
    } finally {
      this.isSendingLoopRunning = false;
    }
  }

  private async sendSingleFile(item: FileTransferItem): Promise<void> {
    const file = item.sourceFile;
    if (!file) {
      this.queue.updateItem(item.fileId, {
        status: 'failed',
        error: 'Referensi file sumber tidak ditemukan di memori browser.',
      });
      this.emit();
      return;
    }

    const abortController = new AbortController();
    this.activeSend = {
      transferId: item.transferId,
      fileId: item.fileId,
      abortController,
      paused: false,
      resumeWaiters: [],
    };

    try {
      this.queue.updateItem(item.fileId, {
        status: 'offering',
        startedAt: Date.now(),
        error: undefined,
      });
      this.emit();

      this.webrtc.sendControlMessage(
        TransferControlMessages.fileOffer({
          transferId: item.transferId,
          fileId: item.fileId,
          fileName: item.sanitizedFileName,
          fileSize: item.fileSize,
          mimeType: item.mimeType,
          lastModified: item.lastModified,
          chunkSize: item.chunkSize,
          totalChunks: item.totalChunks,
        }),
      );

      const accepted = await new Promise<boolean>((resolve) => {
        this.pendingOfferDecisions.set(item.fileId, { resolve });
        abortController.signal.addEventListener(
          'abort',
          () => {
            this.pendingOfferDecisions.delete(item.fileId);
            resolve(false);
          },
          { once: true },
        );
      });

      if (!accepted) {
        const current = this.queue.getItem(item.fileId);
        if (current && current.status !== 'cancelled' && current.status !== 'rejected') {
          this.queue.updateItem(item.fileId, { status: 'rejected' });
        }
        this.emit();
        return;
      }

      this.queue.updateItem(item.fileId, {
        status: 'transferring',
        startedAt: Date.now(),
      });
      this.emit();

      this.webrtc.sendControlMessage(
        TransferControlMessages.fileStart(item.transferId, item.fileId),
      );

      const hasher = new IncrementalHasher();
      let bytesSent = 0;

      for (let chunkIndex = 0; chunkIndex < item.totalChunks; chunkIndex++) {
        if (abortController.signal.aborted) {
          throw new DOMException('Transfer cancelled', 'AbortError');
        }

        // Wait if paused
        while (this.activeSend?.paused) {
          await new Promise<void>((resolve) => {
            this.activeSend?.resumeWaiters.push(resolve);
          });
          if (abortController.signal.aborted) {
            throw new DOMException('Transfer cancelled', 'AbortError');
          }
        }

        await this.backpressure.waitIfNeeded(
          this.webrtc.dataChannelManager,
          abortController.signal,
        );

        const chunkBytes = await ChunkManager.readChunk(file, chunkIndex, item.chunkSize);
        hasher.update(chunkBytes);

        const frame = encodeChunkFrame(item.fileId, chunkIndex, chunkBytes);
        this.webrtc.sendBinaryFrame(frame);

        bytesSent += chunkBytes.byteLength;
        this.queue.recordProgress(item.fileId, bytesSent, chunkIndex + 1);
        this.emit();
      }

      const checksum = hasher.digestHex();
      this.queue.updateItem(item.fileId, {
        status: 'verifying',
        verificationStatus: 'verifying',
        expectedChecksum: checksum,
      });
      this.emit();

      this.webrtc.sendControlMessage(
        TransferControlMessages.fileEnd({
          transferId: item.transferId,
          fileId: item.fileId,
          checksum,
          totalBytes: bytesSent,
          totalChunks: item.totalChunks,
        }),
      );

      const verifyResult = await new Promise<{ verified: boolean; checksum: string }>(
        (resolve) => {
          const timer = setTimeout(() => {
            this.pendingCompletionVerify.delete(item.fileId);
            resolve({ verified: false, checksum: '' });
          }, 15_000);

          this.pendingCompletionVerify.set(item.fileId, {
            resolve: (res) => {
              clearTimeout(timer);
              resolve(res);
            },
          });
        },
      );

      this.queue.updateItem(item.fileId, {
        status: verifyResult.verified ? 'completed' : 'failed',
        verificationStatus: verifyResult.verified ? 'verified' : 'failed',
        actualChecksum: verifyResult.checksum || undefined,
        completedAt: Date.now(),
        etaSeconds: 0,
        error: verifyResult.verified
          ? undefined
          : 'Verifikasi SHA-256 pada perangkat penerima gagal atau timeout.',
      });
      this.emit();
    } catch (err) {
      const current = this.queue.getItem(item.fileId);
      if (current?.status !== 'cancelled') {
        const message =
          err instanceof DOMException && err.name === 'AbortError'
            ? 'Transfer dibatalkan.'
            : err instanceof Error
              ? err.message
              : 'Transfer gagal.';
        this.queue.updateItem(item.fileId, {
          status:
            err instanceof DOMException && err.name === 'AbortError'
              ? 'cancelled'
              : 'failed',
          error: message,
        });
        this.emit();
      }
    } finally {
      this.activeSend = null;
    }
  }

  pauseTransfer(fileId: string): void {
    const item = this.queue.getItem(fileId);
    if (!item || item.status !== 'transferring') return;

    if (this.activeSend && this.activeSend.fileId === fileId) {
      this.activeSend.paused = true;
    }
    this.queue.updateItem(fileId, { status: 'paused' });
    this.emit();

    if (this.webrtc.dataChannelManager.isOpen()) {
      this.webrtc.sendControlMessage(
        TransferControlMessages.pause(item.transferId, item.fileId),
      );
    }
  }

  resumeTransfer(fileId: string): void {
    const item = this.queue.getItem(fileId);
    if (!item || item.status !== 'paused') return;

    if (!this.webrtc.dataChannelManager.isOpen()) {
      this.queue.updateItem(fileId, {
        status: 'failed',
        error: 'Koneksi terputus. Ulangi transfer setelah terhubung kembali.',
      });
      this.emit();
      return;
    }

    this.queue.updateItem(fileId, { status: 'transferring' });
    if (this.activeSend && this.activeSend.fileId === fileId) {
      this.activeSend.paused = false;
      const waiters = this.activeSend.resumeWaiters.splice(0);
      for (const wake of waiters) wake();
    }
    this.emit();

    this.webrtc.sendControlMessage(
      TransferControlMessages.resume(item.transferId, item.fileId),
    );
  }

  async cancelTransfer(fileId: string): Promise<void> {
    const item = this.queue.getItem(fileId);
    if (!item) return;

    if (this.activeSend && this.activeSend.fileId === fileId) {
      this.activeSend.paused = false;
      const waiters = this.activeSend.resumeWaiters.splice(0);
      for (const wake of waiters) wake();
      this.activeSend.abortController.abort();
    }

    const receiveCtx = this.activeReceives.get(fileId);
    if (receiveCtx) {
      await receiveCtx.writer.abort();
      this.activeReceives.delete(fileId);
    }

    this.queue.updateItem(fileId, {
      status: 'cancelled',
      error: 'Dibatalkan oleh pengguna.',
    });
    this.emit();

    if (this.webrtc.dataChannelManager.isOpen()) {
      this.webrtc.sendControlMessage(
        TransferControlMessages.fileCancel(item.transferId, item.fileId, 'user-cancelled'),
      );
    }
  }

  retryTransfer(fileId: string): void {
    const item = this.queue.getItem(fileId);
    if (!item || item.direction !== 'send' || !item.sourceFile) return;

    this.queue.updateItem(fileId, {
      status: 'queued',
      bytesTransferred: 0,
      chunksTransferred: 0,
      speedBytesPerSec: 0,
      etaSeconds: null,
      verificationStatus: 'pending',
      error: undefined,
    });
    this.emit();
    void this.startSendingQueue();
  }

  async acceptIncomingFile(
    fileId: string,
    saveFileHandle?: FileSystemFileHandle | null,
  ): Promise<void> {
    const item = this.queue.getItem(fileId);
    if (!item || item.direction !== 'receive') return;

    this.pendingSaveHandles.set(fileId, saveFileHandle ?? null);
    this.queue.updateItem(fileId, { status: 'accepted' });
    this.emit();

    this.webrtc.sendControlMessage(
      TransferControlMessages.fileAccept(item.transferId, item.fileId),
    );
  }

  rejectIncomingFile(fileId: string): void {
    const item = this.queue.getItem(fileId);
    if (!item || item.direction !== 'receive') return;

    this.queue.updateItem(fileId, {
      status: 'rejected',
      error: 'Ditolak oleh penerima.',
    });
    this.emit();

    this.webrtc.sendControlMessage(
      TransferControlMessages.fileReject(item.transferId, item.fileId, 'user-rejected'),
    );
  }

  handleControlMessage(message: ValidatedControlMessage): Promise<void> {
    return this.enqueueIncoming(() => this.processControlMessage(message));
  }

  private async processControlMessage(message: ValidatedControlMessage): Promise<void> {
    switch (message.type) {
      case 'PING': {
        this.webrtc.sendControlMessage(TransferControlMessages.pong(message.timestamp));
        break;
      }

      case 'FILE_OFFER': {
        const meta = message.metadata;
        const safeName = sanitizeFilename(meta.fileName);
        const safeMime = sanitizeMimeType(meta.mimeType);

        const item: FileTransferItem = {
          transferId: meta.transferId,
          fileId: meta.fileId,
          fileName: safeName,
          sanitizedFileName: safeName,
          fileSize: meta.fileSize,
          mimeType: safeMime,
          lastModified: meta.lastModified,
          chunkSize: meta.chunkSize,
          totalChunks: meta.totalChunks,
          bytesTransferred: 0,
          chunksTransferred: 0,
          speedBytesPerSec: 0,
          etaSeconds: null,
          status: 'offering',
          verificationStatus: 'pending',
          direction: 'receive',
        };
        this.queue.addItem(item);
        this.emit();
        break;
      }

      case 'FILE_ACCEPT': {
        const decision = this.pendingOfferDecisions.get(message.fileId);
        if (decision) {
          this.pendingOfferDecisions.delete(message.fileId);
          decision.resolve(true);
        }
        break;
      }

      case 'FILE_REJECT': {
        this.queue.updateItem(message.fileId, {
          status: 'rejected',
          error: 'Ditolak oleh penerima.',
        });
        this.emit();
        const decision = this.pendingOfferDecisions.get(message.fileId);
        if (decision) {
          this.pendingOfferDecisions.delete(message.fileId);
          decision.resolve(false);
        }
        break;
      }

      case 'FILE_START': {
        const item = this.queue.getItem(message.fileId);
        if (!item || item.direction !== 'receive') return;

        const saveHandle = this.pendingSaveHandles.get(message.fileId) ?? null;
        this.pendingSaveHandles.delete(message.fileId);

        const writer = await createOptimalFileWriter({
          transferId: item.transferId,
          saveFileHandle: saveHandle,
        });

        this.activeReceives.set(message.fileId, {
          transferId: item.transferId,
          fileId: item.fileId,
          metadata: {
            transferId: item.transferId,
            fileId: item.fileId,
            fileName: item.sanitizedFileName,
            fileSize: item.fileSize,
            mimeType: item.mimeType,
            lastModified: item.lastModified,
            chunkSize: item.chunkSize,
            totalChunks: item.totalChunks,
          },
          sanitizedMime: item.mimeType,
          writer,
          hasher: new IncrementalHasher(),
          receivedBytes: 0,
          receivedChunks: 0,
          expectedChunkIndex: 0,
        });

        this.queue.updateItem(message.fileId, {
          status: 'transferring',
          storageMode: writer.mode,
          startedAt: Date.now(),
        });
        this.emit();
        break;
      }

      case 'FILE_END': {
        const ctx = this.activeReceives.get(message.fileId);
        if (!ctx) return;
        this.activeReceives.delete(message.fileId);

        this.queue.updateItem(message.fileId, {
          status: 'verifying',
          verificationStatus: 'verifying',
          expectedChecksum: message.checksum,
        });
        this.emit();

        const actualChecksum = ctx.hasher.digestHex();
        const sizeMatches = ctx.receivedBytes === ctx.metadata.fileSize;
        const hashMatches =
          actualChecksum.toLowerCase() === message.checksum.toLowerCase();
        const verified = sizeMatches && hashMatches;

        if (!verified) {
          await ctx.writer.abort();
          this.queue.updateItem(message.fileId, {
            status: 'failed',
            verificationStatus: 'failed',
            actualChecksum,
            error: !sizeMatches
              ? 'Ukuran file diterima tidak sesuai dengan metadata pengirim.'
              : 'Checksum SHA-256 tidak cocok (Verification Failed).',
          });
          this.emit();

          this.webrtc.sendControlMessage(
            TransferControlMessages.fileComplete({
              transferId: ctx.transferId,
              fileId: ctx.fileId,
              verified: false,
              checksum: actualChecksum,
            }),
          );
          return;
        }

        const finalized = await ctx.writer.finalize(ctx.sanitizedMime);
        if (finalized.cleanup) {
          this.cleanupCallbacks.push(finalized.cleanup);
        }

        this.queue.updateItem(message.fileId, {
          status: 'completed',
          verificationStatus: 'verified',
          actualChecksum,
          downloadUrl: finalized.downloadUrl,
          savedDirectly: finalized.savedDirectly,
          storageMode: finalized.storageMode,
          completedAt: Date.now(),
          etaSeconds: 0,
        });
        this.emit();

        this.webrtc.sendControlMessage(
          TransferControlMessages.fileComplete({
            transferId: ctx.transferId,
            fileId: ctx.fileId,
            verified: true,
            checksum: actualChecksum,
          }),
        );
        break;
      }

      case 'FILE_COMPLETE': {
        const resolver = this.pendingCompletionVerify.get(message.fileId);
        if (resolver) {
          this.pendingCompletionVerify.delete(message.fileId);
          resolver.resolve({
            verified: message.verified,
            checksum: message.checksum,
          });
        }
        break;
      }

      case 'TRANSFER_PAUSE': {
        const item = this.queue.getItem(message.fileId);
        if (item && item.status === 'transferring') {
          this.queue.updateItem(message.fileId, { status: 'paused' });
          this.emit();
        }
        break;
      }

      case 'TRANSFER_RESUME': {
        const item = this.queue.getItem(message.fileId);
        if (item && item.status === 'paused') {
          this.queue.updateItem(message.fileId, { status: 'transferring' });
          this.emit();
        }
        break;
      }

      case 'FILE_CANCEL': {
        if (this.activeSend && this.activeSend.fileId === message.fileId) {
          this.activeSend.abortController.abort();
        }
        const ctx = this.activeReceives.get(message.fileId);
        if (ctx) {
          await ctx.writer.abort();
          this.activeReceives.delete(message.fileId);
        }
        this.queue.updateItem(message.fileId, {
          status: 'cancelled',
          error: 'Dibatalkan oleh perangkat lain.',
        });
        this.emit();
        break;
      }

      case 'FILE_ERROR': {
        const ctx = this.activeReceives.get(message.fileId);
        if (ctx) {
          await ctx.writer.abort();
          this.activeReceives.delete(message.fileId);
        }
        this.queue.updateItem(message.fileId, {
          status: 'failed',
          error: message.message,
        });
        this.emit();
        break;
      }
    }
  }

  handleBinaryMessage(buffer: ArrayBuffer): Promise<void> {
    return this.enqueueIncoming(() => this.processBinaryMessage(buffer));
  }

  private async processBinaryMessage(buffer: ArrayBuffer): Promise<void> {
    let frame;
    try {
      frame = decodeChunkFrame(buffer);
    } catch {
      return;
    }

    const ctx = this.activeReceives.get(frame.fileId);
    if (!ctx) return;

    if (frame.chunkIndex !== ctx.expectedChunkIndex) {
      await ctx.writer.abort();
      this.activeReceives.delete(frame.fileId);
      this.queue.updateItem(frame.fileId, {
        status: 'failed',
        error: `Urutan chunk tidak valid (diharapkan ${ctx.expectedChunkIndex}, diterima ${frame.chunkIndex}).`,
      });
      this.emit();
      return;
    }

    ctx.expectedChunkIndex += 1;
    ctx.receivedBytes += frame.payload.byteLength;
    ctx.receivedChunks += 1;

    ctx.hasher.update(frame.payload);
    await ctx.writer.writeChunk(frame.payload);

    this.queue.recordProgress(
      frame.fileId,
      ctx.receivedBytes,
      ctx.receivedChunks,
    );
    this.emit();
  }

  async handleDisconnect(): Promise<void> {
    if (this.activeSend) {
      this.activeSend.abortController.abort();
    }
    for (const [fileId, ctx] of this.activeReceives.entries()) {
      await ctx.writer.abort();
      this.queue.updateItem(fileId, {
        status: 'failed',
        error:
          'Koneksi terputus sebelum transfer selesai. Data sementara telah dibersihkan — silakan ulangi transfer.',
      });
    }
    this.activeReceives.clear();
    this.emit();
  }

  async cleanupAll(): Promise<void> {
    await this.handleDisconnect();
    const callbacks = this.cleanupCallbacks.splice(0);
    for (const cb of callbacks) {
      try {
        await cb();
      } catch {
        // Ignore cleanup errors
      }
    }
    this.queue.clear();
    this.emit();
  }
}
