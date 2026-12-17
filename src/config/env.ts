import type { IceServerEntry } from '@/types/session';

const DEFAULT_STUN_SERVERS: IceServerEntry[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

function parseStunServers(raw: string | undefined): IceServerEntry[] {
  if (!raw || raw.trim().length === 0) {
    return DEFAULT_STUN_SERVERS;
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.filter(
        (entry): entry is IceServerEntry =>
          typeof entry === 'object' &&
          entry !== null &&
          ('urls' in entry),
      );
    }
  } catch {
    // Fall back to default public STUN servers if env JSON is malformed
  }
  return DEFAULT_STUN_SERVERS;
}

export const appEnv = {
  appName: (import.meta.env.VITE_APP_NAME as string | undefined)?.trim() || 'DropLink',
  appUrl: (import.meta.env.VITE_APP_URL as string | undefined)?.trim() || '',
  pusherKey: (import.meta.env.VITE_PUSHER_KEY as string | undefined)?.trim() ?? '',
  pusherCluster: (import.meta.env.VITE_PUSHER_CLUSTER as string | undefined)?.trim() ?? '',
  stunServers: parseStunServers(import.meta.env.VITE_STUN_SERVERS as string | undefined),
  isDev: Boolean(import.meta.env.DEV),
};

export function isPusherConfigured(): boolean {
  return appEnv.pusherKey.length > 0 && appEnv.pusherCluster.length > 0;
}
