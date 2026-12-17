import { describe, expect, it } from 'vitest';
import { handlePusherAuthRequest } from '../../api/pusher/auth';

const VALID_ENV = {
  PUSHER_APP_ID: '123456',
  PUSHER_KEY: 'testkey123',
  PUSHER_SECRET: 'supersecret_for_unit_test_only',
  PUSHER_CLUSTER: 'ap1',
  ALLOWED_ORIGINS: 'https://droplink.example.com',
};

const VALID_CHANNEL = 'private-droplink-AbCdEfGhIjKlMnOpQrStUv';

describe('POST /api/pusher/auth stateless handler', () => {
  it('rejects non-POST methods with 405', () => {
    const res = handlePusherAuthRequest({
      method: 'GET',
      headers: {},
      body: null,
      env: VALID_ENV,
    });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(405);
  });

  it('rejects disallowed Origin with 403', () => {
    const res = handlePusherAuthRequest({
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        origin: 'https://evil.attacker.example',
        host: 'droplink.example.com',
      },
      body: `socket_id=1234.5678&channel_name=${VALID_CHANNEL}`,
      env: VALID_ENV,
    });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(403);
  });

  it('rejects oversized bodies (> 2048 bytes) with 413', () => {
    const res = handlePusherAuthRequest({
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'content-length': '5000',
        origin: 'https://droplink.example.com',
      },
      body: `socket_id=1.2&channel_name=${VALID_CHANNEL}`,
      env: VALID_ENV,
    });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(413);
  });

  it('rejects public or non-droplink channel names with 400', () => {
    const res = handlePusherAuthRequest({
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        origin: 'https://droplink.example.com',
      },
      body: 'socket_id=1234.5678&channel_name=public-room-123',
      env: VALID_ENV,
    });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(400);
  });

  it('returns 503 when server Pusher env vars are missing', () => {
    const res = handlePusherAuthRequest({
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        origin: 'https://droplink.example.com',
      },
      body: `socket_id=1234.5678&channel_name=${VALID_CHANNEL}`,
      env: { ALLOWED_ORIGINS: 'https://droplink.example.com' },
    });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(503);
  });

  it('authorizes valid private channel requests with HMAC auth signature', () => {
    const res = handlePusherAuthRequest({
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        origin: 'https://droplink.example.com',
      },
      body: `socket_id=1234.5678&channel_name=${VALID_CHANNEL}`,
      env: VALID_ENV,
    });
    expect(res.ok).toBe(true);
    expect(res.status).toBe(200);
    expect(typeof res.body.auth).toBe('string');
    expect(String(res.body.auth).startsWith('testkey123:')).toBe(true);
  });
});
