# DropLink — Implementation Plan & Architectural Decisions

## 1. Repository Audit Summary

- **Workspace**: `d:\WEBSITE\STATIS_HTML\WebRTC` (initialized from empty directory).
- **Runtime Environment**: Node.js `v26.13.1`, npm `11.20.0`, Windows.
- **Verified Latest Stable Dependencies**:
  - `react` (`19.3.1`), `react-dom` (`19.3.1`)
  - `vite` (`8.4.4`), `@vitejs/plugin-react` (`6.3.1`), `typescript`
  - `tailwindcss` (`4.3.5`), `@tailwindcss/vite` (`4.3.5`)
  - `vite-plugin-pwa` (`2.0.0`), `workbox-window`
  - `react-router-dom` (`7.18.8`) using `HashRouter`
  - `lucide-react` (`1.94.0`)
  - `zod` (`4.6.7`)
  - `pusher-js` (`8.6.0`), `pusher` (`5.3.4`), `@vercel/node` (`41.0.2`)
  - `@noble/hashes` (`2.5.0`) for incremental streaming SHA-256 without loading entire files into RAM
  - `qrcode` (`1.5.4`) & `jsqr` (`1.4.0`) for QR invitation & Manual Pairing QR scanning
  - `vitest` (`5.1.2`), `@testing-library/react` (`16.3.3`), `@playwright/test` (`1.66.0`)

## 2. Architectural Decisions

### A. Static SPA + Stateless Serverless Auth
- **Decision**: React + Vite static SPA deployed to Vercel (`dist/`), paired with stateless Vercel Functions (`POST /api/pusher/auth` and `GET /api/ice-config`).
- **Rationale**: Zero SSR needed, zero database, zero server file storage, zero global in-memory room maps. All file transfers execute directly in browsers over WebRTC `RTCDataChannel`.
- **Routing & Secret Hygiene**: Use `HashRouter` so invitation links take the form `https://domain/#/join/<sessionSecret>`. URL fragments (`#...`) are never transmitted in HTTP requests to Vercel or logged in server access logs.

### B. Dual Signaling Architecture (`SignalingAdapter`)
- **Pusher Channels (`PusherSignaling`)**: Default automatic pairing over `private-droplink-<sessionId>` channels with `client-*` events (`client-hello`, `client-offer`, `client-answer`, `client-ice-batch`, `client-peer-ready`, `client-pairing-reject`, `client-session-close`). ICE candidates are batched (e.g., 100ms window) to respect Pusher client event rate limits.
- **Manual Pairing (`ManualSignaling`)**: Offline/credential-free fallback implementing two-way SDP Offer/Answer exchange (with completed ICE gathering) via QR Code, Camera QR Scanner (`jsqr`), Copy/Paste, and Export/Import JSON with strict Zod schema & protocol version validation.
- **Graceful Degradation**: When Pusher credentials are not configured in environment variables, the UI transparently indicates that automatic signaling is unconfigured and directs the user to Manual Pairing or environment setup—never faking a connection.

### C. WebRTC & ICE Connectivity
- Modular separation: `ICEManager`, `PeerConnectionManager`, `DataChannelManager`, `WebRTCService`.
- Connection is only marked `Connected` once the reliable ordered `RTCDataChannel` fires `open`.
- Two explicit ICE modes:
  - `best-connectivity`: Uses STUN + ephemeral TURN credentials (when configured via `/api/ice-config`), prioritizing direct P2P and falling back to TURN relay when NAT traversal requires it.
  - `direct-only`: Uses STUN only (`TURN` disabled); fails cleanly if direct peer-to-peer connectivity is blocked.
- Active transport path (`Direct P2P` vs `TURN Relay`) is inspected via `RTCPeerConnection.getStats()` (`candidate-pair` + `remote-candidate`/`local-candidate` type) and displayed honestly.

### D. Streaming Chunked Transfer, Backpressure & Storage
- Files are read lazily via `File.slice()` in 16 KiB chunks (respecting `RTCSctpTransport.maxMessageSize` once negotiated).
- Binary chunks carry a compact binary header (`version`, `fileId`, `chunkIndex`) separate from versioned JSON control messages (`HELLO`, `DEVICE_INFO`, `FILE_OFFER`, `FILE_ACCEPT`, `FILE_REJECT`, `FILE_START`, `FILE_END`, `FILE_COMPLETE`, `FILE_CANCEL`, `FILE_ERROR`, `TRANSFER_PAUSE`, `TRANSFER_RESUME`, `PING`, `PONG`).
- Backpressure enforces `bufferedAmountLowThreshold = 256 KiB` and pauses sending when `bufferedAmount >= 1 MiB` until `bufferedamountlow` fires.
- Incremental SHA-256 (`@noble/hashes/sha2.js`) computes checksums chunk-by-chunk on both sender and receiver without accumulating whole files in RAM.
- Receiver storage strategy (`FileWriter` interface):
  1. **File System Access API** (`showSaveFilePicker` / `FileSystemWritableFileStream`) when supported and chosen by user.
  2. **OPFS (`OpfsFileWriter`)** temporary streaming file on origin private file system when supported, cleaned up immediately on completion, cancel, or app startup.
  3. **Memory Blob fallback (`MemoryFileWriter`)** storing discrete `Uint8Array` chunks (never a single monolithic `ArrayBuffer`) with safe memory-cap warnings on unsupported browsers.

### E. PWA & Security Boundaries
- `vite-plugin-pwa` caches only static application shell assets (`dist/`).
- `/api/*`, Pusher auth endpoints, WebRTC payloads, and user files are strictly excluded from Service Worker caching (`navigateFallbackDenylist` + `NetworkOnly` / uncached API routes).
- Strict input validation on filenames (path traversal stripping, length cap, character normalization) and MIME types.
- Zero production `console.log` of filenames, file bytes, SDP/ICE payloads, session tokens, or API secrets.

## 3. Phased Execution Plan

1. **Phase 1 — Audit & Plan** (Completed): Workspace inspection, npm version verification, `IMPLEMENTATION-PLAN.md`.
2. **Phase 2 — Foundation**: `package.json`, `tsconfig.json`, `vite.config.ts` (Tailwind v4 + `vite-plugin-pwa`), `vercel.json`, `.env.example`, `api/pusher/auth.ts`, `api/ice-config.ts`, design system tokens, icons/manifest assets.
3. **Phase 3 — Security, Signaling & WebRTC Core**: `SessionManager`, `InputValidator`, `HashManager`, `SignalingAdapter`, `PusherSignaling`, `ManualSignaling`, `ICEManager`, `PeerConnectionManager`, `DataChannelManager`, `WebRTCService`.
4. **Phase 4 — File Transfer & Storage Core**: `TransferProtocol`, `ChunkManager`, `BackpressureManager`, `TransferQueue`, `TransferManager`, `FileWriter` implementations (`FileSystemAccessWriter`, `OpfsFileWriter`, `MemoryFileWriter`).
5. **Phase 5 — UI/UX & Pages**: Reusable shadcn/ui-pattern components, `AppLayout`, `HomePage`, `SendPage`, `ReceivePage`, `TransferPage` (integrated session transfer workspace), `ManualPairingPage`, `NotFoundPage`, PWA update banner, Privacy & Security modal, Dark mode toggle.
6. **Phase 6 — Documentation & Testing**: Complete `docs/` suite (`ARCHITECTURE.md`, `WEBRTC-FLOW.md`, `SIGNALING-PROTOCOL.md`, `TRANSFER-PROTOCOL.md`, `SECURITY.md`, `DEPLOYMENT.md`, `TESTING.md`, `TROUBLESHOOTING.md`), `README.md`, Vitest unit/component tests, Playwright E2E tests.
7. **Phase 7 — Verification**: Run Vitest, TypeScript typecheck (`tsc --noEmit`), Vite production build (`npm run build`), Playwright E2E tests against local preview/dev server, and audit for secrets/privacy compliance.
