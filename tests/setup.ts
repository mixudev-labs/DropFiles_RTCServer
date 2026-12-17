import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

vi.stubGlobal(
  'fetch',
  vi.fn(async () =>
    new Response(
      JSON.stringify({
        stunServers: [{ urls: 'stun:stun.l.google.com:19302' }],
        turnServers: [],
        turnConfigured: false,
        turnProvider: 'none',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ),
  ),
);

afterEach(() => {
  cleanup();
});
