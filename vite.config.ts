import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { handlePusherAuthRequest } from './api/pusher/auth.ts';
import { resolveIceConfig } from './api/ice-config.ts';

const CHANNEL_REGEX = /^private-droplink-[A-Za-z0-9_-]{22,64}$/;
const PEER_ID_REGEX = /^[A-Za-z0-9_-]{4,64}$/;
const ALLOWED_SIGNAL_TYPES = new Set([
  'hello',
  'offer',
  'answer',
  'ice-batch',
  'pairing-reject',
  'session-close',
]);
const CHANNEL_TTL_MS = 15 * 60 * 1000;
const MAX_SIGNAL_BODY_BYTES = 48 * 1024;

interface ChannelEntry {
  updatedAt: number;
  messages: Array<{ senderPeerId: string; payload: unknown }>;
  subscribers: Map<string, ServerResponse>;
}

function getLanIpv4Addresses(): string[] {
  const interfaces = os.networkInterfaces();
  const candidates: Array<{ address: string; score: number }> = [];

  for (const [name, entries] of Object.entries(interfaces)) {
    if (!entries) continue;
    const lowerName = name.toLowerCase();
    const isVirtual =
      lowerName.includes('wsl') ||
      lowerName.includes('docker') ||
      lowerName.includes('vethernet') ||
      lowerName.includes('vmware') ||
      lowerName.includes('virtualbox') ||
      lowerName.includes('tailscale');

    for (const entry of entries) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      if (entry.address.startsWith('169.254.')) continue;

      let score = 0;
      if (!isVirtual) score += 100;
      if (entry.address.startsWith('192.168.')) score += 30;
      else if (entry.address.startsWith('10.')) score += 20;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(entry.address)) score += 10;

      candidates.push({ address: entry.address, score });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return Array.from(new Set(candidates.map((c) => c.address)));
}

function readRequestBody(req: IncomingMessage, maxBytes = 4096): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/**
 * Local Vite dev/preview middleware so running the server on PC works out-of-the-box:
 * - `/api/local-info`: returns PC LAN origins for QR scanning from phone
 * - `/api/local-signal`: zero-config SSE + POST signaling relay on the PC server
 * - `/api/pusher/auth` & `/api/ice-config`: mirrors Vercel serverless functions locally
 */
function droplinkLocalApiPlugin(mode: string): Plugin {
  const env = loadEnv(mode, process.cwd(), '');
  const channels = new Map<string, ChannelEntry>();

  const pruneExpiredChannels = () => {
    const now = Date.now();
    for (const [channelName, entry] of channels.entries()) {
      if (now - entry.updatedAt > CHANNEL_TTL_MS && entry.subscribers.size === 0) {
        channels.delete(channelName);
      }
    }
  };

  const getOrCreateChannel = (channelName: string): ChannelEntry => {
    pruneExpiredChannels();
    let entry = channels.get(channelName);
    if (!entry) {
      entry = { updatedAt: Date.now(), messages: [], subscribers: new Map() };
      channels.set(channelName, entry);
    }
    entry.updatedAt = Date.now();
    return entry;
  };

  const attachMiddlewares = (middlewares: Connect.Server, defaultPort: number) => {
    middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
      const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
      const urlPath = reqUrl.pathname;

      if (urlPath === '/api/local-info' && req.method === 'GET') {
        const hostHeader = req.headers.host ?? '';
        const portMatch = hostHeader.match(/:(\d+)$/);
        const port = portMatch?.[1] ?? String(defaultPort);
        const isHttps = Boolean((req.socket as { encrypted?: boolean }).encrypted);
        const protocol = isHttps ? 'https' : 'http';
        const lanOrigins = getLanIpv4Addresses().map((ip) => `${protocol}://${ip}:${port}`);

        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify({ localSignaling: true, lanOrigins }));
        return;
      }

      if (urlPath === '/api/local-signal') {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');

        if (req.method === 'GET') {
          const channelName = reqUrl.searchParams.get('channel') ?? '';
          const peerId = reqUrl.searchParams.get('peerId') ?? '';
          if (!CHANNEL_REGEX.test(channelName) || !PEER_ID_REGEX.test(peerId)) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'INVALID_CHANNEL_OR_PEER' }));
            return;
          }

          const channel = getOrCreateChannel(channelName);
          res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
          });
          res.write(': connected\n\n');

          for (const item of channel.messages) {
            if (item.senderPeerId !== peerId) {
              res.write(`event: signal\ndata: ${JSON.stringify(item.payload)}\n\n`);
            }
          }

          channel.subscribers.set(peerId, res);
          const heartbeat = setInterval(() => {
            if (!res.writableEnded) {
              res.write(': ping\n\n');
            }
          }, 15_000);

          req.on('close', () => {
            clearInterval(heartbeat);
            channel.subscribers.delete(peerId);
            if (channel.subscribers.size === 0 && channel.messages.length === 0) {
              channels.delete(channelName);
            }
          });
          return;
        }

        if (req.method === 'POST') {
          try {
            const rawBody = await readRequestBody(req, MAX_SIGNAL_BODY_BYTES);
            const parsed = JSON.parse(rawBody) as {
              channelName?: unknown;
              payload?: Record<string, unknown>;
            };

            const channelName = typeof parsed.channelName === 'string' ? parsed.channelName : '';
            const payload = parsed.payload;
            const payloadType = typeof payload?.type === 'string' ? payload.type : '';
            const senderPeerId =
              typeof payload?.senderPeerId === 'string' ? payload.senderPeerId : '';

            if (
              !CHANNEL_REGEX.test(channelName) ||
              !payload ||
              !ALLOWED_SIGNAL_TYPES.has(payloadType) ||
              !PEER_ID_REGEX.test(senderPeerId)
            ) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'INVALID_SIGNAL_PAYLOAD' }));
              return;
            }

            const channel = getOrCreateChannel(channelName);
            channel.messages.push({ senderPeerId, payload });
            if (channel.messages.length > 64) {
              channel.messages.shift();
            }

            const serialized = `event: signal\ndata: ${JSON.stringify(payload)}\n\n`;
            for (const [subPeerId, subRes] of channel.subscribers.entries()) {
              if (subPeerId !== senderPeerId && !subRes.writableEnded) {
                subRes.write(serialized);
              }
            }

            if (payloadType === 'session-close') {
              setTimeout(() => {
                channels.delete(channelName);
              }, 2000);
            }

            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true }));
          } catch (err) {
            res.statusCode =
              err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'BAD_SIGNAL_REQUEST' }));
          }
          return;
        }
      }

      if (urlPath === '/api/pusher/auth') {
        try {
          const rawBody = req.method === 'POST' ? await readRequestBody(req, 2048) : undefined;
          const result = handlePusherAuthRequest({
            method: req.method,
            headers: req.headers,
            body: rawBody,
            env: {
              PUSHER_APP_ID: env.PUSHER_APP_ID,
              PUSHER_KEY: env.PUSHER_KEY,
              PUSHER_SECRET: env.PUSHER_SECRET,
              PUSHER_CLUSTER: env.PUSHER_CLUSTER,
              ALLOWED_ORIGINS: env.ALLOWED_ORIGINS,
            },
          });
          res.statusCode = result.status;
          res.setHeader('Content-Type', 'application/json');
          if (result.headers) {
            for (const [k, v] of Object.entries(result.headers)) {
              res.setHeader(k, v);
            }
          }
          res.end(JSON.stringify(result.body));
        } catch {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'INVALID_REQUEST' }));
        }
        return;
      }

      if (urlPath === '/api/ice-config' && req.method === 'GET') {
        const body = await resolveIceConfig(env);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(body));
        return;
      }

      next();
    });
  };

  return {
    name: 'droplink-local-api',
    configureServer(server) {
      attachMiddlewares(server.middlewares, server.config.server.port ?? 5173);
    },
    configurePreviewServer(server) {
      attachMiddlewares(server.middlewares, server.config.preview.port ?? 4173);
    },
  };
}

export default defineConfig(({ mode }) => ({
  server: {
    host: true,
    port: 5173,
  },
  preview: {
    host: true,
    port: 4173,
  },
  plugins: [
    droplinkLocalApiPlugin(mode),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: [
        'favicon.svg',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'icons/apple-touch-icon.png',
      ],
      manifest: {
        name: 'DropLink — Peer-to-Peer File Transfer',
        short_name: 'DropLink',
        description:
          'Transfer file langsung antar perangkat melalui browser tanpa akun dan tanpa penyimpanan cloud.',
        theme_color: '#004741',
        background_color: '#F7FAF9',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: '/#/',
        scope: '/',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // Never cache API endpoints (Pusher auth, local signaling, ephemeral ICE/TURN credentials)
            urlPattern: /^\/api\/.*/i,
            handler: 'NetworkOnly',
          },
          {
            // Never cache third-party signaling traffic
            urlPattern: /^https:\/\/.*\.pusher\.com\/.*/i,
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes('node_modules/react') ||
            id.includes('node_modules/react-dom') ||
            id.includes('node_modules/react-router')
          ) {
            return 'react';
          }
          if (
            id.includes('node_modules/pusher-js') ||
            id.includes('node_modules/zod') ||
            id.includes('node_modules/@noble')
          ) {
            return 'webrtc';
          }
          if (id.includes('node_modules/qrcode') || id.includes('node_modules/jsqr')) {
            return 'qr';
          }
          return undefined;
        },
      },
    },
  },
}));
