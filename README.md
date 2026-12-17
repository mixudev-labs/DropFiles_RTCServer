<div align="center">

<img src="./public/favicon.svg" alt="DropLink Logo" width="88" height="88" />

# DropLink

**Direct Browser-to-Browser P2P File Transfer over WebRTC DataChannel**

Transfer file cepat antar laptop dan smartphone secara langsung — terenkripsi DTLS, verifikasi SHA-256, tanpa akun, tanpa database, dan tanpa penyimpanan server.

<p>
  <img src="https://img.shields.io/badge/React-19.3-004741?style=for-the-badge&logo=react&logoColor=2DD4BF" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5.9-004741?style=for-the-badge&logo=typescript&logoColor=2DD4BF" alt="TypeScript 5.9" />
  <img src="https://img.shields.io/badge/Vite-8.4-004741?style=for-the-badge&logo=vite&logoColor=2DD4BF" alt="Vite 8" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-004741?style=for-the-badge&logo=tailwindcss&logoColor=2DD4BF" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/WebRTC-DataChannel-00A896?style=for-the-badge&logo=webrtc&logoColor=FFFFFF" alt="WebRTC DataChannel" />
  <img src="https://img.shields.io/badge/PWA-Ready-028090?style=for-the-badge&logo=pwa&logoColor=FFFFFF" alt="PWA Ready" />
  <img src="https://img.shields.io/badge/Vercel-Stateless_API-05668D?style=for-the-badge&logo=vercel&logoColor=FFFFFF" alt="Vercel Stateless" />
</p>

<p>
  <a href="#-fitur-utama">Fitur</a> •
  <a href="#-arsitektur--alur-koneksi">Arsitektur</a> •
  <a href="#-instalasi--menjalankan-lokal">Instalasi</a> •
  <a href="#-konfigurasi-environment">Environment</a> •
  <a href="#-pengujian--build">Pengujian</a> •
  <a href="#-deployment-ke-vercel">Deployment</a> •
  <a href="#-dokumentasi-lengkap">Dokumentasi</a>
</p>

</div>

---

> [!IMPORTANT]
> **Zero-Storage Guarantee:** File Anda **tidak pernah** melewati atau disimpan di server Vercel, Pusher, maupun database. Seluruh isi file mengalir langsung antar browser melalui `RTCDataChannel` yang terenkripsi **DTLS**.

---

## ✨ Fitur Utama

| Kategori | Kemampuan |
| :--- | :--- |
| **🔒 Privasi & Tanpa Akun** | Tidak ada login, database, cookie pelacakan, atau riwayat transfer permanen. Rahasia sesi disematkan di URL fragment (`/#/join/...`) sehingga tidak pernah terkirim ke log server. |
| **⚡ Dual Pairing Mode** | **Otomatis (Pusher Channels):** Scan QR Code atau buka tautan undangan instan.<br/>**Manual Pairing:** Tukar Offer/Answer via QR Code, kamera scanner (`jsQR`), salin teks, atau Export/Import JSON tanpa server pihak ketiga. |
| **📦 Streaming Chunked Transfer** | Pembacaan bertahap via `File.slice()` (default 16 KiB, adaptif terhadap `RTCSctpTransport.maxMessageSize`) dengan kendali *backpressure* (`bufferedAmount` / `bufferedamountlow`) agar hemat RAM. |
| **🛡️ Verifikasi SHA-256** | Hashing incremental (`@noble/hashes`) pada sisi pengirim dan penerima secara bersamaan. File hanya berstatus **`Verified`** jika ukuran dan digest SHA-256 identik. |
| **💾 Penyimpanan Penerima Adaptif** | Otomatis memilih writer terbaik di browser: **File System Access API** (simpan langsung ke disk) → **OPFS** (streaming sementara, auto-cleanup) → **Memory Blob** terstruktur. |
| **🎛️ Kontrol Transfer Penuh** | Antrean multi-file berurutan, persetujuan eksplisit penerima (`FILE_OFFER`), **Pause / Resume**, **Cancel**, **Retry**, serta indikator jalur koneksi nyata (`Direct P2P` vs `TURN Relay`). |
| **📱 Installable PWA** | Dapat di-install di desktop & mobile dengan caching aset statis saja; endpoint `/api/*` dan trafik signaling dikecualikan (`NetworkOnly`). |

---

## 🧭 Arsitektur & Alur Koneksi

DropLink memisahkan jalur **Signaling** (metadata SDP & ICE candidate) dari jalur **Transfer Data** (potongan biner file).

```mermaid
flowchart LR
    A["💻 Browser Pengirim<br/>(React 19 SPA)"] <-->|"1. Auth Private Channel<br/>POST /api/pusher/auth"| V["▲ Vercel Functions<br/>(Stateless API)"]
    A <-->|"2. SDP & ICE Batch<br/>(client-* events)"| P["📡 Pusher Channels<br/>(Signaling Broker)"]
    B["📱 Browser Penerima<br/>(React 19 SPA)"] <-->|"2. SDP & ICE Batch"| P
    B <-->|"1. Auth Private Channel"| V
    A <-->|"3. STUN / Ephemeral TURN<br/>(GET /api/ice-config)"| I["🌐 STUN / TURN"]
    B <-->|"3. STUN / Ephemeral TURN"| I
    A <==>|"4. WebRTC RTCDataChannel<br/>(DTLS Encrypted Chunks + SHA-256)"| B
```

### Prioritas Penyimpanan Penerima

```text
File Masuk (RTCDataChannel)
  ├── 1. File System Access API  ──▶ Tulis langsung ke disk (Chrome / Edge Desktop)
  ├── 2. OPFS Temp Streaming     ──▶ Stream ke Origin Private File System, lalu unduh & hapus otomatis
  └── 3. Memory Blob Fallback    ──▶ Kumpulkan terstruktur di memori (kompatibilitas Safari iOS / browser lama)
```

---

## 📁 Struktur Proyek

```text
.
├── api/                         # Vercel Serverless Functions (stateless)
│   ├── ice-config.ts            # Konfigurasi STUN + kredensial TURN ephemeral (Metered / Cloudflare / Coturn)
│   └── pusher/auth.ts           # Penandatanganan HMAC private-droplink-* & validasi Origin
├── docs/                        # Dokumentasi teknis arsitektur, protokol, keamanan & rilis
├── public/                      # Ikon PWA & aset statis (favicon.svg, icons/)
├── src/
│   ├── app/                     # App root, providers, HashRouter
│   ├── components/              # Komponen UI (connection, feedback, layout, transfer, ui)
│   ├── config/                  # Konstanta protokol & pembacaan env
│   ├── features/transfer/       # Workspace transfer terpadu
│   ├── hooks/                   # useDropLinkSession (state sesi & koneksi)
│   ├── pages/                   # Home, Send, Receive, ManualPairing, Transfer, NotFound
│   ├── services/
│   │   ├── security/            # HashManager (SHA-256), InputValidator, SessionManager (256-bit)
│   │   ├── signaling/           # SignalingAdapter, PusherSignaling, ManualSignaling
│   │   ├── storage/             # FileSystemAccessWriter, OpfsFileWriter, MemoryFileWriter
│   │   ├── transfer/            # TransferManager, TransferProtocol, ChunkManager, BackpressureManager, TransferQueue
│   │   └── webrtc/              # WebRTCService, PeerConnectionManager, DataChannelManager, ICEManager
│   ├── styles/                  # Design tokens & Tailwind CSS v4 (Light & Dark theme)
│   ├── types/                   # Definisi tipe session, signaling, transfer
│   └── utils/                   # Utilitas format & classnames
└── tests/                       # Unit, Integration (Vitest), dan E2E nyata (Playwright)
```

---

## 🚀 Instalasi & Menjalankan Lokal

### Prasyarat
- **Node.js** `20+` (disarankan LTS) dan **npm**
- Akun **Pusher Channels** (opsional — **Manual Pairing** berjalan 100% lokal tanpa konfigurasi apa pun)

### Langkah Cepat

```bash
# 1. Clone atau masuk ke direktori proyek
npm install

# 2. Salin template konfigurasi environment
cp .env.example .env.local

# 3. Jalankan dev server (sudah menyertakan middleware /api/pusher/auth, /api/ice-config, dan /api/dev-origin)
npm run dev
```

> [!TIP]
> Vite dev server (`vite.config.ts`) dilengkapi middleware lokal `droplinkDevApiPlugin` sehingga `/api/pusher/auth` dan `/api/ice-config` langsung aktif saat menjalankan `npm run dev`. Untuk mensimulasikan runtime Vercel secara penuh, Anda juga dapat menjalankan `npx vercel dev`.

---

## ⚙️ Konfigurasi Environment

Salin `.env.example` ke `.env.local` (untuk lokal) atau atur pada **Vercel Project → Settings → Environment Variables**:

| Variabel | Scope | Wajib | Keterangan |
| :--- | :--- | :---: | :--- |
| `VITE_APP_NAME` | Client | Tidak | Nama aplikasi (default: `DropLink`). |
| `VITE_APP_URL` | Client | Tidak | Origin aplikasi (default lokal: `http://localhost:5173`). |
| `PUSHER_APP_ID` | Server | Opsional* | App ID Pusher Channels. |
| `PUSHER_KEY` | Server | Opsional* | Key Pusher Channels. |
| `PUSHER_SECRET` | Server | Opsional* | Secret Pusher (**khusus server**, jangan pernah pakai awalan `VITE_`). |
| `PUSHER_CLUSTER` | Server | Opsional* | Cluster Pusher (mis. `ap1`). |
| `VITE_PUSHER_KEY` | Client | Opsional* | Key publik Pusher untuk frontend. |
| `VITE_PUSHER_CLUSTER` | Client | Opsional* | Cluster publik Pusher untuk frontend. |
| `ALLOWED_ORIGINS` | Server | Disarankan | Daftar origin dipisah koma yang diizinkan di `/api/pusher/auth`. |
| `VITE_STUN_SERVERS` | Client | Tidak | Override daftar STUN dalam format JSON array. |
| `METERED_DOMAIN` & `METERED_TURN_API_KEY` | Server | Tidak | **Opsi A TURN:** Kredensial ephemeral via Metered.ca TURN REST API. |
| `TURN_KEY_ID` & `TURN_API_TOKEN` | Server | Tidak | **Opsi B TURN:** Kredensial ephemeral via Cloudflare Realtime TURN API. |
| `TURN_URLS`, `TURN_SHARED_SECRET`, `TURN_CREDENTIAL_TTL_SECONDS` | Server | Tidak | **Opsi C TURN:** Server Coturn HMAC-SHA1 REST API (default TTL `3600` detik). |

<sub>* Wajib hanya jika ingin mengaktifkan **Signaling Otomatis (Pusher)**. Mode **Manual Pairing** tetap berfungsi tanpa Pusher.</sub>

---

## 🧪 Pengujian & Build

Proyek ini diuji menggunakan **Vitest** (unit & component integration) serta **Playwright** (E2E transfer WebRTC DataChannel nyata antar dua browser context beserta verifikasi SHA-256).

```bash
# Type-checking TypeScript
npm run typecheck

# Unit & integration tests (Vitest)
npm test

# Mode watch saat pengembangan
npm run test:watch

# Production build (output ke dist/)
npm run build

# Preview production build
npm run preview

# End-to-End tests (Playwright — Chromium Desktop & Mobile Chrome)
npm run test:e2e
```

---

## ☁️ Deployment ke Vercel

1. **Siapkan Pusher Channels** *(opsional untuk pairing otomatis)*:
   - Buat app baru di Pusher Dashboard dan pilih cluster terdekat (mis. `ap1`).
   - Buka **App Settings** dan **aktifkan `Enable client events`** *(wajib agar event `client-droplink-signal` diteruskan)*.
2. **Deploy ke Vercel**:
   - Hubungkan repository ke Vercel atau jalankan `npx vercel`.
   - Konfigurasi bawaan `vercel.json` sudah menetapkan `npm run build`, output `dist`, rewrite `/api/*`, serta header keamanan (`X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(self)`).
3. **Isi Environment Variables** di Vercel Dashboard lalu promosikan ke production (`npx vercel --prod`).
4. **Verifikasi**:
   - Cek `GET https://<domain-anda>/api/ice-config` mengembalikan HTTP `200`.
   - Uji transfer dua perangkat lintas jaringan (Wi-Fi ↔ Seluler) hingga status berakhir **`Verified`**.

---

## 🔐 Keamanan & Batasan Browser

- **Entropi & Pairing:** Setiap sesi membuat `sessionId` (128-bit) + `pairingToken` (128-bit) via `crypto.getRandomValues()`, kedaluwarsa dalam 15 menit, dan menolak peserta ketiga (`session-busy`).
- **Sanitasi File:** Melindungi dari *path traversal* (`../`, `\`, nama device Windows terlarang) serta menetralkan MIME aktif (`text/html`, `image/svg+xml`, `application/javascript`) menjadi `application/octet-stream` saat membentuk tautan unduhan Blob.
- **Safari iOS:** Tidak mendukung File System Access API; transfer memakai OPFS atau Memory Blob sehingga file sangat besar bergantung pada batas memori tab browser.
- **NAT Ketat / Jaringan Kantor:** Tanpa provider TURN yang dikonfigurasi, jaringan Symmetric NAT / CGNAT tertentu dapat gagal membentuk koneksi STUN-only; aktifkan salah satu opsi TURN ephemeral untuk konektivitas lintas jaringan yang andal.

---

## 📚 Dokumentasi Lengkap

| Dokumen | Deskripsi |
| :--- | :--- |
| [ARCHITECTURE.md](./docs/ARCHITECTURE.md) | Arsitektur modul, pemisahan signaling vs data, dan desain stateless. |
| [SIGNALING-PROTOCOL.md](./docs/SIGNALING-PROTOCOL.md) | Format pesan signaling Pusher & Manual Pairing JSON bundle. |
| [TRANSFER-PROTOCOL.md](./docs/TRANSFER-PROTOCOL.md) | Spesifikasi protokol kontrol `v1.0`, header chunk biner, & state machine. |
| [WEBRTC-FLOW.md](./docs/WEBRTC-FLOW.md) | Siklus `RTCPeerConnection`, negosiasi SDP, ICE batching, & deteksi jalur. |
| [SECURITY.md](./docs/SECURITY.md) | Model ancaman, privasi URL fragment, sanitasi input, & kebijakan zero-storage. |
| [DEPLOYMENT.md](./docs/DEPLOYMENT.md) | Langkah rinci deployment Vercel, Pusher, & TURN server. |
| [TESTING.md](./docs/TESTING.md) | Strategi unit/integration/E2E test dan matriks uji perangkat nyata. |
| [TROUBLESHOOTING.md](./docs/TROUBLESHOOTING.md) | Solusi kendala kamera QR, auth 403, NAT ketat, dan Safari iOS. |
| [IMPLEMENTATION-PLAN.md](./docs/IMPLEMENTATION-PLAN.md) | Rencana implementasi dan arsitektur awal pengembangan. |

---

<div align="center">

Dibangun dengan fokus pada kecepatan, privasi, dan kesederhanaan transfer peer-to-peer langsung di browser.

</div>
