import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocalRelaySignaling } from '@/services/signaling/LocalRelaySignaling';

describe('LocalRelaySignaling', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    vi.stubGlobal('fetch', originalFetch);
  });
  it('returns available=false when /api/local-info serves HTML fallback instead of JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response('<!doctype html><html></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        }),
      ),
    );

    const info = await LocalRelaySignaling.detectLocalInfo();
    expect(info).toEqual({ available: false, lanOrigins: [] });
  });

  it('returns available=true and LAN origins when PC server responds with localSignaling JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            localSignaling: true,
            lanOrigins: ['http://192.168.1.25:5173'],
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      ),
    );

    const info = await LocalRelaySignaling.detectLocalInfo();
    expect(info).toEqual({
      available: true,
      lanOrigins: ['http://192.168.1.25:5173'],
    });
  });
});
