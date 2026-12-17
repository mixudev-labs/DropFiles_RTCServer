import { describe, expect, it } from 'vitest';
import { SessionManager } from '@/services/security/SessionManager';

describe('SessionManager', () => {
  it('generates sessionId and pairingToken with >= 128-bit entropy and private channel format', () => {
    const s1 = SessionManager.createSessionSecrets();
    const s2 = SessionManager.createSessionSecrets();

    // 16 bytes base64url = 22 characters
    expect(s1.sessionId.length).toBeGreaterThanOrEqual(22);
    expect(s1.pairingToken.length).toBeGreaterThanOrEqual(22);
    expect(s1.channelName).toBe(`private-droplink-${s1.sessionId}`);
    expect(s1.invitationSecret).toBe(`${s1.sessionId}.${s1.pairingToken}`);
    expect(s1.invitationSecret).not.toBe(s2.invitationSecret);
    expect(s1.expiresAt).toBeGreaterThan(s1.createdAt);
  });

  it('embeds secret in URL fragment (#/join/...) and parses valid secrets cleanly', () => {
    const created = SessionManager.createSessionSecrets();
    const url = SessionManager.buildInvitationUrl(created.invitationSecret, 'https://droplink.app');
    expect(url).toBe(`https://droplink.app/#/join/${created.invitationSecret}`);

    const parsed = SessionManager.parseInvitationSecret(created.invitationSecret);
    expect(parsed).toEqual({
      sessionId: created.sessionId,
      pairingToken: created.pairingToken,
      channelName: created.channelName,
    });
  });

  it('rejects short, malformed, or 6-digit secrets', () => {
    expect(SessionManager.parseInvitationSecret('123456')).toBeNull();
    expect(SessionManager.parseInvitationSecret('short.token')).toBeNull();
    expect(SessionManager.parseInvitationSecret('invalid-no-dot')).toBeNull();
    expect(SessionManager.parseInvitationSecret(undefined)).toBeNull();
  });
});
