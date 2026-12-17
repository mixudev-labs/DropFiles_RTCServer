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
import { isPusherConfigured } from '@/config/env';
import { cleanupStaleOpfsTempFiles } from '@/services/storage/OpfsFileWriter';
import { generateRandomBase64Url, SessionManager } from '@/services/security/SessionManager';
import { LocalRelaySignaling } from '@/services/signaling/LocalRelaySignaling';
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
  localRelayAvailable: boolean;
  autoSignalingReady: boolean;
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

function isLocalhostHostname(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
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
  const [localRelayAvailable, setLocalRelayAvailable] = useState<boolean>(false);
  const [lanOrigin, setLanOrigin] = useState<string | null>(null);
  const [items, setItems] = useState<FileTransferItem[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('droplink-theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', darkMode ? '#071110' : '#005f56');
    }
    try {
      window.localStorage.setItem('droplink-theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage errors in private mode
    }
  }, [darkMode]);
  const [pendingPeerApproval, setPendingPeerApproval] =
    useState<PendingPeerApproval | null>(null);

  useEffect(() => {
    let mounted = true;
    void cleanupStaleOpfsTempFiles();
    if (typeof fetch === 'function') {
      void webrtcRef.current?.initializeIceConfig().catch(() => {
        // Ignore ICE config fetch errors on unmount/offline
      });
      void LocalRelaySignaling.detectLocalInfo().then((info) => {
        if (!mounted) return;
        setLocalRelayAvailable(info.available);
        setLanOrigin(info.lanOrigins[0] ?? null);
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
    setDarkMode((prev) => !prev);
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

  const resolveAutoSignaling = useCallback(async (): Promise<{
    method: 'local' | 'pusher';
    resolvedLanOrigin: string | null;
  }> => {
    if (localRelayAvailable) {
      return { method: 'local', resolvedLanOrigin: lanOrigin };
    }

    const info = await LocalRelaySignaling.detectLocalInfo();
    setLocalRelayAvailable(info.available);
    const firstLan = info.lanOrigins[0] ?? null;
    setLanOrigin(firstLan);

    if (info.available) {
      return { method: 'local', resolvedLanOrigin: firstLan };
    }

    if (isPusherConfigured()) {
      return { method: 'pusher', resolvedLanOrigin: null };
    }

    throw new Error('AUTO_SIGNALING_UNAVAILABLE');
  }, [lanOrigin, localRelayAvailable]);

  const createSendSession = useCallback(async (): Promise<SessionInfo> => {
    await transferRef.current?.cleanupAll();
    const { method, resolvedLanOrigin } = await resolveAutoSignaling();
    const secrets = SessionManager.createSessionSecrets();
    const nextSession: SessionInfo = {
      sessionId: secrets.sessionId,
      pairingToken: secrets.pairingToken,
      channelName: secrets.channelName,
      createdAt: secrets.createdAt,
      expiresAt: secrets.expiresAt,
      role: 'sender',
      pairingMethod: method,
    };

    const inviteOrigin =
      typeof window !== 'undefined' &&
      isLocalhostHostname(window.location.hostname) &&
      resolvedLanOrigin
        ? resolvedLanOrigin
        : undefined;

    const url = SessionManager.buildInvitationUrl(secrets.invitationSecret, inviteOrigin);
    setSession(nextSession);
    setInvitationUrl(url);
    await webrtcRef.current!.startAutoSession(nextSession);
    return nextSession;
  }, [resolveAutoSignaling]);

  const joinReceiveSession = useCallback(
    async (rawSecret: string): Promise<SessionInfo> => {
      await transferRef.current?.cleanupAll();
      const parsed = SessionManager.parseInvitationSecret(rawSecret);
      if (!parsed) {
        throw new Error('Link undangan tidak valid atau format token rusak.');
      }
      const { method } = await resolveAutoSignaling();
      const now = Date.now();
      const nextSession: SessionInfo = {
        sessionId: parsed.sessionId,
        pairingToken: parsed.pairingToken,
        channelName: parsed.channelName,
        createdAt: now,
        expiresAt: now + 15 * 60 * 1000,
        role: 'receiver',
        pairingMethod: method,
      };
      setSession(nextSession);
      setInvitationUrl(null);
      await webrtcRef.current!.startAutoSession(nextSession);
      return nextSession;
    },
    [resolveAutoSignaling],
  );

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

  const autoSignalingReady = localRelayAvailable || isPusherConfigured();

  const value = useMemo<DropLinkSessionContextValue>(
    () => ({
      snapshot,
      session,
      invitationUrl,
      localRelayAvailable,
      autoSignalingReady,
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
      localRelayAvailable,
      autoSignalingReady,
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
