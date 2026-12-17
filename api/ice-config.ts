import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';

export interface IceServerEntry {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface IceConfigResponseBody {
  stunServers: IceServerEntry[];
  turnServers: IceServerEntry[];
  turnConfigured: boolean;
  turnProvider: 'metered' | 'cloudflare' | 'hmac-rest' | 'none';
  ttlSeconds?: number;
}

const DEFAULT_PUBLIC_STUN: IceServerEntry[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

/**
 * Generates short-lived Coturn / TURN REST API HMAC-SHA1 credentials.
 * Permanent shared secret never leaves the server.
 */
export function buildEphemeralHmacTurnCredentials(
  turnUrlsCsv: string,
  sharedSecret: string,
  ttlSeconds = 3600,
): IceServerEntry[] {
  const urls = turnUrlsCsv
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);

  if (urls.length === 0) {
    return [];
  }

  const expiry = Math.floor(Date.now() / 1000) + ttlSeconds;
  const randomTag = crypto.randomBytes(6).toString('hex');
  const username = `${expiry}:${randomTag}`;
  const credential = crypto.createHmac('sha1', sharedSecret).update(username).digest('base64');

  return [
    {
      urls,
      username,
      credential,
    },
  ];
}

export interface IceConfigEnv {
  TURN_CREDENTIAL_TTL_SECONDS?: string;
  METERED_DOMAIN?: string;
  VITE_METERED_DOMAIN?: string;
  METERED_TURN_API_KEY?: string;
  VITE_METERED_TURN_API_KEY?: string;
  TURN_KEY_ID?: string;
  TURN_API_TOKEN?: string;
  TURN_URLS?: string;
  TURN_SHARED_SECRET?: string;
}

export async function resolveIceConfig(env: IceConfigEnv): Promise<IceConfigResponseBody> {
  const ttlSecondsRaw = Number.parseInt(env.TURN_CREDENTIAL_TTL_SECONDS ?? '3600', 10);
  const ttlSeconds = Number.isFinite(ttlSecondsRaw) && ttlSecondsRaw > 60 ? ttlSecondsRaw : 3600;

  // Option A: Metered.ca ephemeral TURN credentials fetched server-side
  // Never expose METERED_TURN_API_KEY in client VITE_* bundle.
  const meteredDomain = (env.METERED_DOMAIN ?? env.VITE_METERED_DOMAIN)?.trim();
  const meteredApiKey = (env.METERED_TURN_API_KEY ?? env.VITE_METERED_TURN_API_KEY)?.trim();

  if (meteredDomain && meteredApiKey) {
    try {
      const meteredUrl = `https://${encodeURIComponent(meteredDomain)}/api/v1/turn/credentials?apiKey=${encodeURIComponent(meteredApiKey)}`;
      const meteredResponse = await fetch(meteredUrl, { method: 'GET' });
      if (meteredResponse.ok) {
        const list = (await meteredResponse.json()) as unknown;
        if (Array.isArray(list)) {
          const stunServers: IceServerEntry[] = [];
          const turnServers: IceServerEntry[] = [];
          for (const item of list) {
            if (!item || typeof item !== 'object' || !('urls' in item)) continue;
            const entry = item as IceServerEntry;
            const urlsStr = Array.isArray(entry.urls) ? entry.urls.join(',') : String(entry.urls);
            if (urlsStr.toLowerCase().includes('turn:') || urlsStr.toLowerCase().includes('turns:')) {
              turnServers.push(entry);
            } else {
              stunServers.push(entry);
            }
          }

          if (turnServers.length > 0) {
            return {
              stunServers: stunServers.length > 0 ? stunServers : DEFAULT_PUBLIC_STUN,
              turnServers,
              turnConfigured: true,
              turnProvider: 'metered',
              ttlSeconds,
            };
          }
        }
      }
    } catch {
      // Fall through cleanly if Metered API is unreachable
    }
  }

  // Option B: Cloudflare Calls / Realtime TURN short-lived credential generation
  const turnKeyId = env.TURN_KEY_ID?.trim();
  const turnApiToken = env.TURN_API_TOKEN?.trim();
  if (turnKeyId && turnApiToken) {
    try {
      const cfResponse = await fetch(
        `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(turnKeyId)}/credentials/generate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${turnApiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ ttl: ttlSeconds }),
        },
      );

      if (cfResponse.ok) {
        const cfData = (await cfResponse.json()) as {
          iceServers?: IceServerEntry | IceServerEntry[];
        };
        const servers = Array.isArray(cfData.iceServers)
          ? cfData.iceServers
          : cfData.iceServers
            ? [cfData.iceServers]
            : [];

        return {
          stunServers: DEFAULT_PUBLIC_STUN,
          turnServers: servers,
          turnConfigured: servers.length > 0,
          turnProvider: servers.length > 0 ? 'cloudflare' : 'none',
          ttlSeconds,
        };
      }
    } catch {
      // Fall through cleanly if external TURN API is unreachable
    }
  }

  // Option C: Self-hosted Coturn / HMAC REST ephemeral credentials
  const turnUrls = env.TURN_URLS?.trim();
  const turnSecret = env.TURN_SHARED_SECRET?.trim();
  if (turnUrls && turnSecret) {
    const turnServers = buildEphemeralHmacTurnCredentials(turnUrls, turnSecret, ttlSeconds);
    return {
      stunServers: DEFAULT_PUBLIC_STUN,
      turnServers,
      turnConfigured: turnServers.length > 0,
      turnProvider: turnServers.length > 0 ? 'hmac-rest' : 'none',
      ttlSeconds,
    };
  }

  return {
    stunServers: DEFAULT_PUBLIC_STUN,
    turnServers: [],
    turnConfigured: false,
    turnProvider: 'none',
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    return;
  }

  const body = await resolveIceConfig({
    TURN_CREDENTIAL_TTL_SECONDS: process.env.TURN_CREDENTIAL_TTL_SECONDS,
    METERED_DOMAIN: process.env.METERED_DOMAIN,
    VITE_METERED_DOMAIN: process.env.VITE_METERED_DOMAIN,
    METERED_TURN_API_KEY: process.env.METERED_TURN_API_KEY,
    VITE_METERED_TURN_API_KEY: process.env.VITE_METERED_TURN_API_KEY,
    TURN_KEY_ID: process.env.TURN_KEY_ID,
    TURN_API_TOKEN: process.env.TURN_API_TOKEN,
    TURN_URLS: process.env.TURN_URLS,
    TURN_SHARED_SECRET: process.env.TURN_SHARED_SECRET,
  });

  res.status(200).json(body);
}
