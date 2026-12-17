import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { cleanupStaleOpfsTempFiles } from '@/services/storage/OpfsFileWriter';
import { generateRandomBase64Url, SessionManager } from '@/services/security/SessionManager';
import { TransferManager } from '@/services/transfer/TransferManager';
import { WebRTCService, type WebRTCServiceSnapshot } from '@/services/webrtc/WebRTCService';
import type { DeviceInfo, IceMode, SessionInfo } from '@/types/session';
import type { FileTransferItem } from '@/types/transfer';
import { detectDeviceInfo } from '@/utils/format';

interface PendingPeerApproval {
  device: DeviceInfo;
  resolve: (accepted: boolean) => void;
}

interface DropLinkSessionContextValue {
  snapshot: WebRTCServiceSnapshot;
  session: SessionInfo | null;
  invitationUrl: string | null;
  items: FileTransferItem[];
  isOnline: boolean;
  darkMode: boolean;
  toggleDarkMode: () => void;
  pendingPeerApproval: PendingPeerApproval | null;
  requirePeerApproval: boolean;
  setRequirePeerApproval: (enabled: boolean) => void;
  respondToPeerApproval: (accepted: boolean) => void;
  setIceMode: (mode: IceMode) => void;
  createSendSession: () => Promise<SessionInfo>;
  joinReceiveSession: (rawSecret: string) => Promise<SessionInfo>;
  createManualOffer: () => Promise<{ offerBundle: string; sessionId: string }>;
  acceptManualOffer: (rawOffer: string) => Promise<string>;
  acceptManualAnswer: (rawAnswer: string) => Promise<void>;
  enqueueAndSendFiles: (files: File[]) => Promise<void>;
  removeQueuedFile: (fileId: string) => void;
  pauseTransfer: (fileId: string) => void;
  resumeTransfer: (fileId: string) => void;
  cancelTransfer: (fileId: string) => Promise<void>;
  retryTransfer: (fileId: string) => void;
  acceptIncomingFile: (fileId: string, useFilePicker?: boolean) => Promise<void>;
  rejectIncomingFile: (fileId: string) => void;
  endSession: () => Promise<void>;
}

const DropLinkSessionContext = createContext<DropLinkSessionContextValue | null>(null);

export function DropLinkSessionProvider({ children }: { children: ReactNode }) {
  const localDeviceRef = useRef<DeviceInfo>(detectDeviceInfo(generateRandomBase64Url(12)));
  const transferRef = useRef<TransferManager | null>(null);
  const webrtcRef = useRef<WebRTCService | null>(null);

  if (!webrtcRef.current) {
    const webrtc = new WebRTCService(localDeviceRef.current, {
      onSnapshotChange: (next) => setSnapshot(next),
      onControlMessage: (msg) => {
        void transferRef.current?.handleControlMessage(msg);
      },
      onBinaryMessage: (buf) => {
        void transferRef.current?.handleBinaryMessage(buf);
      },
      onBufferedAmountLow: () => {
        transferRef.current?.notifyBufferedAmountLow();
      },
      onIncomingPeerRequest: async (device) => {
        if (!requirePeerApprovalRef.current) {
          return true;
        }
        return new Promise<boolean>((resolve) => {
          setPendingPeerApproval({ device, resolve });
        });
      },
    });
    webrtcRef.current = webrtc;
    transferRef.current = new TransferManager(webrtc);
  }

  const requirePeerApprovalRef = useRef<boolean>(false);
  const [requirePeerApproval, setRequirePeerApprovalState] = useState<boolean>(false);

  const [snapshot, setSnapshot] = useState<WebRTCServiceSnapshot>(() =>
    webrtcRef.current!.getSnapshot(),
  );
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [invitationUrl, setInvitationUrl] = useState<string | null>(null);
  const [items, setItems] = useState<FileTransferItem[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [darkMode, setDarkMode] = useState<boolean>(false);
  const [pendingPeerApproval, setPendingPeerApproval] =
    useState<PendingPeerApproval | null>(null);

  useEffect(() => {
    let mounted = true;
    void cleanupStaleOpfsTempFiles();
    if (typeof fetch === 'function') {
      void webrtcRef.current?.initializeIceConfig().catch(() => {
        // Ignore ICE config fetch errors on unmount/offline
      });
    }

    const transfer = transferRef.current!;
    const unsubTransfer = transfer.subscribe((nextItems) => {
      if (mounted) {
        setItems([...nextItems]);
      }
    });

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      mounted = false;
      unsubTransfer();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Abort active receive/send cleanup when DataChannel disconnects unexpectedly
  useEffect(() => {
    if (
      snapshot.connectionState === 'Disconnected' ||
      snapshot.connectionState === 'Failed' ||
      snapshot.connectionState === 'Closed'
    ) {
      void transferRef.current?.handleDisconnect();
    }
  }, [snapshot.connectionState]);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      return next;
    });
  }, []);

  const respondToPeerApproval = useCallback(
    (accepted: boolean) => {
      if (!pendingPeerApproval) return;
      const { resolve } = pendingPeerApproval;
      setPendingPeerApproval(null);
      resolve(accepted);
    },
    [pendingPeerApproval],
  );

  const setIceMode = useCallback((mode: IceMode) => {
    webrtcRef.current?.setIceMode(mode);
  }, []);

  const setRequirePeerApproval = useCallback((enabled: boolean) => {
    requirePeerApprovalRef.current = enabled;
    setRequirePeerApprovalState(enabled);
  }, []);

  const createSendSession = useCallback(async (): Promise<SessionInfo> => {
    await transferRef.current?.cleanupAll();
    const secrets = SessionManager.createSessionSecrets();
    const nextSession: SessionInfo = {
      sessionId: secrets.sessionId,
      pairingToken: secrets.pairingToken,
      channelName: secrets.channelName,
      createdAt: secrets.createdAt,
      expiresAt: secrets.expiresAt,
      role: 'sender',
      pairingMethod: 'pusher',
    };

    let inviteOrigin: string | undefined;
    if (
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ) {
      try {
        const res = await fetch('/api/dev-origin', { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as { lanOrigin?: string | null };
          if (data.lanOrigin) {
            inviteOrigin = data.lanOrigin;
          }
        }
      } catch {
        // Ignore if dev-origin helper is unavailable
      }
    }

    const url = SessionManager.buildInvitationUrl(secrets.invitationSecret, inviteOrigin);
    setSession(nextSession);
    setInvitationUrl(url);
    await webrtcRef.current!.startPusherSession(nextSession);
    return nextSession;
  }, []);

  const joinReceiveSession = useCallback(async (rawSecret: string): Promise<SessionInfo> => {
    await transferRef.current?.cleanupAll();
    const parsed = SessionManager.parseInvitationSecret(rawSecret);
    if (!parsed) {
      throw new Error('Link undangan tidak valid atau format token rusak.');
    }
    const now = Date.now();
    const nextSession: SessionInfo = {
      sessionId: parsed.sessionId,
      pairingToken: parsed.pairingToken,
      channelName: parsed.channelName,
      createdAt: now,
      expiresAt: now + 15 * 60 * 1000,
      role: 'receiver',
      pairingMethod: 'pusher',
    };
    setSession(nextSession);
    setInvitationUrl(null);
    await webrtcRef.current!.startPusherSession(nextSession);
    return nextSession;
  }, []);

  const createManualOffer = useCallback(async () => {
    await transferRef.current?.cleanupAll();
    const sessionId = generateRandomBase64Url(12);
    const nextSession: SessionInfo = {
      sessionId,
      pairingToken: sessionId,
      channelName: `manual-${sessionId}`,
      createdAt: Date.now(),
      expiresAt: Date.now() + 30 * 60 * 1000,
      role: 'sender',
      pairingMethod: 'manual',
    };
    setSession(nextSession);
    setInvitationUrl(null);
    const offerBundle = await webrtcRef.current!.createManualOffer(sessionId);
    return { offerBundle, sessionId };
  }, []);

  const acceptManualOffer = useCallback(async (rawOffer: string) => {
    await transferRef.current?.cleanupAll();
    const answerBundle = await webrtcRef.current!.acceptManualOfferAndCreateAnswer(rawOffer);
    const now = Date.now();
    setSession({
      sessionId: 'manual',
      pairingToken: 'manual',
      channelName: 'manual',
      createdAt: now,
      expiresAt: now + 30 * 60 * 1000,
      role: 'receiver',
      pairingMethod: 'manual',
    });
    setInvitationUrl(null);
    return answerBundle;
  }, []);

  const acceptManualAnswer = useCallback(async (rawAnswer: string) => {
    await webrtcRef.current!.acceptManualAnswer(rawAnswer);
  }, []);

  const enqueueAndSendFiles = useCallback(async (files: File[]) => {
    if (files.length === 0) return;
    transferRef.current!.enqueueFiles(files);
    if (webrtcRef.current!.dataChannelManager.isOpen()) {
      await transferRef.current!.startSendingQueue();
    }
  }, []);

  const removeQueuedFile = useCallback((fileId: string) => {
    transferRef.current?.removeQueuedFile(fileId);
  }, []);

  const pauseTransfer = useCallback((fileId: string) => {
    transferRef.current?.pauseTransfer(fileId);
  }, []);

  const resumeTransfer = useCallback((fileId: string) => {
    transferRef.current?.resumeTransfer(fileId);
  }, []);

  const cancelTransfer = useCallback(async (fileId: string) => {
    await transferRef.current?.cancelTransfer(fileId);
  }, []);

  const retryTransfer = useCallback((fileId: string) => {
    transferRef.current?.retryTransfer(fileId);
  }, []);

  const acceptIncomingFile = useCallback(async (fileId: string, useFilePicker = false) => {
    let saveHandle: FileSystemFileHandle | null = null;
    if (
      useFilePicker &&
      typeof window !== 'undefined' &&
      'showSaveFilePicker' in window
    ) {
      const target = transferRef.current?.queue.getItem(fileId);
      const picker = (
        window as unknown as {
          showSaveFilePicker: (opts: { suggestedName?: string }) => Promise<FileSystemFileHandle>;
        }
      ).showSaveFilePicker;
      try {
        saveHandle = await picker({
          suggestedName: target?.sanitizedFileName ?? 'droplink-file',
        });
      } catch (err) {
        // If user cancelled the native save picker, do not start transfer yet
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
      }
    }
    await transferRef.current?.acceptIncomingFile(fileId, saveHandle);
  }, []);

  const rejectIncomingFile = useCallback((fileId: string) => {
    transferRef.current?.rejectIncomingFile(fileId);
  }, []);

  const endSession = useCallback(async () => {
    setPendingPeerApproval(null);
    await transferRef.current?.cleanupAll();
    await webrtcRef.current?.endSession(true);
    await cleanupStaleOpfsTempFiles();
    setSession(null);
    setInvitationUrl(null);
  }, []);

  const value = useMemo<DropLinkSessionContextValue>(
    () => ({
      snapshot,
      session,
      invitationUrl,
      items,
      isOnline,
      darkMode,
      toggleDarkMode,
      pendingPeerApproval,
      requirePeerApproval,
      setRequirePeerApproval,
      respondToPeerApproval,
      setIceMode,
      createSendSession,
      joinReceiveSession,
      createManualOffer,
      acceptManualOffer,
      acceptManualAnswer,
      enqueueAndSendFiles,
      removeQueuedFile,
      pauseTransfer,
      resumeTransfer,
      cancelTransfer,
      retryTransfer,
      acceptIncomingFile,
      rejectIncomingFile,
      endSession,
    }),
    [
      snapshot,
      session,
      invitationUrl,
      items,
      isOnline,
      darkMode,
      toggleDarkMode,
      pendingPeerApproval,
      requirePeerApproval,
      setRequirePeerApproval,
      respondToPeerApproval,
      setIceMode,
      createSendSession,
      joinReceiveSession,
      createManualOffer,
      acceptManualOffer,
      acceptManualAnswer,
      enqueueAndSendFiles,
      removeQueuedFile,
      pauseTransfer,
      resumeTransfer,
      cancelTransfer,
      retryTransfer,
      acceptIncomingFile,
      rejectIncomingFile,
      endSession,
    ],
  );

  return (
    <DropLinkSessionContext.Provider value={value}>
      {children}
    </DropLinkSessionContext.Provider>
  );
}

export function useDropLinkSession(): DropLinkSessionContextValue {
  const ctx = useContext(DropLinkSessionContext);
  if (!ctx) {
    throw new Error('useDropLinkSession must be used within DropLinkSessionProvider.');
  }
  return ctx;
}
