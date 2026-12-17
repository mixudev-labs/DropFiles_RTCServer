import { SESSION_TTL_MS } from '@/config/constants';

export interface GeneratedSessionSecrets {
  sessionId: string;
  pairingToken: string;
  invitationSecret: string;
  channelName: string;
  peerId: string;
  createdAt: number;
  expiresAt: number;
}

const TOKEN_SEGMENT_REGEX = /^[A-Za-z0-9_-]{22,64}$/;

/**
 * Encodes a byte buffer into URL-safe base64 without padding.
 */
export function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * Generates cryptographically strong random bytes using Web Crypto API.
 * Never falls back to Math.random().
 */
export function generateRandomBase64Url(byteLength = 16): string {
  const buffer = new Uint8Array(byteLength);
  crypto.getRandomValues(buffer);
  return toBase64Url(buffer);
}

export class SessionManager {
  /**
   * Creates a new ephemeral pairing session with >= 128-bit entropy
   * for both sessionId and pairingToken (256-bit combined secret).
   */
  static createSessionSecrets(ttlMs = SESSION_TTL_MS): GeneratedSessionSecrets {
    const sessionId = generateRandomBase64Url(16); // 128-bit entropy (22 base64url chars)
    const pairingToken = generateRandomBase64Url(16); // 128-bit entropy
    const peerId = generateRandomBase64Url(12);
    const createdAt = Date.now();

    return {
      sessionId,
      pairingToken,
      invitationSecret: `${sessionId}.${pairingToken}`,
      channelName: `private-droplink-${sessionId}`,
      peerId,
      createdAt,
      expiresAt: createdAt + ttlMs,
    };
  }

  /**
   * Validates and extracts sessionId + pairingToken from the URL fragment secret.
   */
  static parseInvitationSecret(
    rawSecret: string | undefined,
  ): { sessionId: string; pairingToken: string; channelName: string } | null {
    if (!rawSecret) return null;
    const trimmed = rawSecret.trim();
    const parts = trimmed.split('.');
    if (parts.length !== 2) return null;

    const [sessionId, pairingToken] = parts;
    if (!TOKEN_SEGMENT_REGEX.test(sessionId) || !TOKEN_SEGMENT_REGEX.test(pairingToken)) {
      return null;
    }

    return {
      sessionId,
      pairingToken,
      channelName: `private-droplink-${sessionId}`,
    };
  }

  /**
   * Builds an invitation URL using a URL fragment (#/join/...) so the pairing secret
   * is never transmitted in HTTP paths or query parameters to the web server.
   */
  static buildInvitationUrl(invitationSecret: string, origin?: string): string {
    const base =
      origin ?? (typeof window !== 'undefined' ? window.location.origin : 'https://droplink.local');
    return `${base}/#/join/${invitationSecret}`;
  }

  static isExpired(expiresAt: number, now = Date.now()): boolean {
    return now >= expiresAt;
  }
}
