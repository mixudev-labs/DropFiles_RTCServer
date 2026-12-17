# Panduan Deployment DropLink (Vercel + Pusher + TURN)

## 1. Prasyarat

- Akun [Vercel](https://vercel.com)
- Akun [Pusher Channels](https://pusher.com/channels) (opsional jika hanya memakai Manual Pairing)
- Penyedia TURN opsional (Cloudflare Realtime TURN atau server Coturn dengan HMAC REST secret)

## 2. Konfigurasi Pusher Channels

1. Buat aplikasi baru di Pusher Dashboard, pilih cluster terdekat (misalnya `ap1` Singapura untuk Indonesia).
2. Buka tab **App Settings** pada aplikasi Pusher Anda.
3. **Wajib aktifkan**: **Enable client events** (tanpa ini, event `client-droplink-signal` akan ditolak oleh Pusher).
4. Catat `app_id`, `key`, `secret`, dan `cluster` dari tab **App Keys**.

## 3. Konfigurasi Environment Variables di Vercel

Masuk ke **Vercel Project -> Settings -> Environment Variables** dan tambahkan:

| Variable | Scope | Keterangan |
| :--- | :--- | :--- |
| `PUSHER_APP_ID` | Server | App ID dari Pusher |
| `PUSHER_KEY` | Server | Key dari Pusher |
| `PUSHER_SECRET` | Server | Secret dari Pusher (rahasia!) |
| `PUSHER_CLUSTER` | Server | Cluster Pusher (mis. `ap1`) |
| `VITE_PUSHER_KEY` | Client/Build | Key publik Pusher yang sama |
| `VITE_PUSHER_CLUSTER` | Client/Build | Cluster Pusher yang sama |
| `ALLOWED_ORIGINS` | Server | Domain Vercel Anda, mis. `https://droplink.vercel.app` |
| `TURN_KEY_ID` / `TURN_API_TOKEN` | Server (Opsional) | Untuk Cloudflare ephemeral TURN credentials |
| `TURN_URLS` / `TURN_SHARED_SECRET` | Server (Opsional) | Alternatif Coturn HMAC ephemeral credentials |

## 4. Konfigurasi Build & Routing (`vercel.json`)

Repository sudah menyertakan `vercel.json`:
- Build Command: `npm run build`
- Output Directory: `dist`
- Rewrite rule memastikan `/api/*` diarahkan ke Serverless Functions sebelum SPA fallback `/index.html`.
- Header keamanan (`X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(self)` untuk QR scanner, dan `Cache-Control: no-store` untuk `/api/*`) sudah dikonfigurasi.

## 5. Langkah Verifikasi Setelah Deploy

1. Jalankan **Preview Deployment** terlebih dahulu (`npx vercel`).
2. Pastikan halaman utama terbuka via HTTPS tanpa error konsol.
3. Uji `GET https://<preview-url>/api/ice-config` -> harus mengembalikan HTTP `200` dengan `stunServers` dan status `turnConfigured`.
4. Uji halaman **Send** -> QR Code dan link `/#/join/...` tampil dan status menjadi `Waiting For Peer`.
5. Pindai QR dari smartphone pada jaringan berbeda (misal Wi-Fi ke seluler), setujui koneksi, kirim file uji, dan pastikan status berakhir `Verified (SHA-256)`.
6. Promosikan ke Production (`npx vercel --prod`).
