import type { VercelRequest, VercelResponse } from '@vercel/node';
import Pusher from 'pusher';

const MAX_BODY_BYTES = 2048;
const SOCKET_ID_REGEX = /^\d+\.\d+$/;
const CHANNEL_NAME_REGEX = /^private-droplink-[A-Za-z0-9_-]{22,64}$/;

export interface PusherAuthEnv {
  PUSHER_APP_ID?: string;
  PUSHER_KEY?: string;
  PUSHER_SECRET?: string;
  PUSHER_CLUSTER?: string;
  ALLOWED_ORIGINS?: string;
}

export interface AuthValidationResult {
  ok: boolean;
  status: number;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
}

/**
 * Normalizes and validates whether the incoming Origin (or Referer fallback)
 * is allowed to request private channel authorization.
 */
export function isOriginAllowed(
  originHeader: string | undefined,
  hostHeader: string | undefined,
  allowedOriginsEnv: string | undefined,
): boolean {
  if (!originHeader) {
    return false;
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(originHeader);
  } catch {
    return false;
  }

  if (parsedOrigin.protocol !== 'https:' && parsedOrigin.protocol !== 'http:') {
    return false;
  }

  if (allowedOriginsEnv && allowedOriginsEnv.trim().length > 0) {
    const allowedList = allowedOriginsEnv
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
    return allowedList.includes(parsedOrigin.origin.toLowerCase());
  }

  // Fallback: Origin host must match the request Host header (same-origin deployment)
  if (!hostHeader) {
    return false;
  }
  return parsedOrigin.host.toLowerCase() === hostHeader.trim().toLowerCase();
}

/**
 * Parses either application/x-www-form-urlencoded or application/json bodies
 * safely without exceeding MAX_BODY_BYTES.
 */
function extractCredentialsPayload(
  rawBody: unknown,
): { socketId?: string; channelName?: string; oversized?: boolean } {
  if (!rawBody) {
    return {};
  }

  if (typeof rawBody === 'string') {
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
      return { oversized: true };
    }
    const trimmed = rawBody.trim();
    if (trimmed.startsWith('{')) {
      try {
        const json = JSON.parse(trimmed) as Record<string, unknown>;
        return {
          socketId: typeof json.socket_id === 'string' ? json.socket_id : undefined,
          channelName: typeof json.channel_name === 'string' ? json.channel_name : undefined,
        };
      } catch {
        return {};
      }
    }
    const params = new URLSearchParams(rawBody);
    return {
      socketId: params.get('socket_id') ?? undefined,
      channelName: params.get('channel_name') ?? undefined,
    };
  }

  if (typeof rawBody === 'object' && !Array.isArray(rawBody)) {
    const serializedLength = Buffer.byteLength(JSON.stringify(rawBody), 'utf8');
    if (serializedLength > MAX_BODY_BYTES) {
      return { oversized: true };
    }
    const obj = rawBody as Record<string, unknown>;
    return {
      socketId: typeof obj.socket_id === 'string' ? obj.socket_id : undefined,
      channelName: typeof obj.channel_name === 'string' ? obj.channel_name : undefined,
    };
  }

  return {};
}

/**
 * Pure stateless Pusher private channel authorization handler.
 * Validates method, content-type, size, origin, socket_id, and channel_name.
 */
export function handlePusherAuthRequest(params: {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
  env: PusherAuthEnv;
}): AuthValidationResult {
  const securityHeaders = {
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'X-Content-Type-Options': 'nosniff',
  };

  if (params.method !== 'POST') {
    return {
      ok: false,
      status: 405,
      headers: { ...securityHeaders, Allow: 'POST' },
      body: { error: 'METHOD_NOT_ALLOWED', message: 'Only POST requests are accepted.' },
    };
  }

  const rawContentType = params.headers['content-type'];
  const contentType = Array.isArray(rawContentType) ? rawContentType[0] : rawContentType;
  if (
    !contentType ||
    (!contentType.toLowerCase().includes('application/x-www-form-urlencoded') &&
      !contentType.toLowerCase().includes('application/json'))
  ) {
    return {
      ok: false,
      status: 415,
      headers: securityHeaders,
      body: {
        error: 'UNSUPPORTED_MEDIA_TYPE',
        message: 'Content-Type must be application/x-www-form-urlencoded or application/json.',
      },
    };
  }

  const rawContentLength = params.headers['content-length'];
  const contentLengthStr = Array.isArray(rawContentLength)
    ? rawContentLength[0]
    : rawContentLength;
  if (contentLengthStr) {
    const contentLength = Number.parseInt(contentLengthStr, 10);
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return {
        ok: false,
        status: 413,
        headers: securityHeaders,
        body: { error: 'PAYLOAD_TOO_LARGE', message: 'Request payload exceeds 2048 bytes.' },
      };
    }
  }

  const rawOrigin = params.headers.origin;
  const origin = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
  const rawHost = params.headers.host;
  const host = Array.isArray(rawHost) ? rawHost[0] : rawHost;

  if (!isOriginAllowed(origin, host, params.env.ALLOWED_ORIGINS)) {
    return {
      ok: false,
      status: 403,
      headers: securityHeaders,
      body: { error: 'FORBIDDEN_ORIGIN', message: 'Request origin is not permitted.' },
    };
  }

  const { socketId, channelName, oversized } = extractCredentialsPayload(params.body);
  if (oversized) {
    return {
      ok: false,
      status: 413,
      headers: securityHeaders,
      body: { error: 'PAYLOAD_TOO_LARGE', message: 'Request payload exceeds 2048 bytes.' },
    };
  }

  if (!socketId || !SOCKET_ID_REGEX.test(socketId)) {
    return {
      ok: false,
      status: 400,
      headers: securityHeaders,
      body: { error: 'INVALID_SOCKET_ID', message: 'Invalid or missing Pusher socket_id.' },
    };
  }

  if (!channelName || !CHANNEL_NAME_REGEX.test(channelName)) {
    return {
      ok: false,
      status: 400,
      headers: securityHeaders,
      body: {
        error: 'INVALID_CHANNEL_NAME',
        message: 'Channel name must match private-droplink-<sessionId>.',
      },
    };
  }

  const { PUSHER_APP_ID, PUSHER_KEY, PUSHER_SECRET, PUSHER_CLUSTER } = params.env;
  if (!PUSHER_APP_ID || !PUSHER_KEY || !PUSHER_SECRET || !PUSHER_CLUSTER) {
    return {
      ok: false,
      status: 503,
      headers: securityHeaders,
      body: {
        error: 'SIGNALING_NOT_CONFIGURED',
        message: 'Pusher signaling credentials are not configured on the server.',
      },
    };
  }

  const pusher = new Pusher({
    appId: PUSHER_APP_ID,
    key: PUSHER_KEY,
    secret: PUSHER_SECRET,
    cluster: PUSHER_CLUSTER,
    useTLS: true,
  });

  const authResponse = pusher.authorizeChannel(socketId, channelName);
  return {
    ok: true,
    status: 200,
    headers: securityHeaders,
    body: authResponse as unknown as Record<string, unknown>,
  };
}

export default function handler(req: VercelRequest, res: VercelResponse): void {
  const result = handlePusherAuthRequest({
    method: req.method,
    headers: req.headers,
    body: req.body,
    env: {
      PUSHER_APP_ID: process.env.PUSHER_APP_ID,
      PUSHER_KEY: process.env.PUSHER_KEY,
      PUSHER_SECRET: process.env.PUSHER_SECRET,
      PUSHER_CLUSTER: process.env.PUSHER_CLUSTER,
      ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS,
    },
  });

  if (result.headers) {
    for (const [key, value] of Object.entries(result.headers)) {
      res.setHeader(key, value);
    }
  }

  res.status(result.status).json(result.body);
}
