# Rencana & Laporan Pengujian DropLink

## 1. Pengujian Otomatis (Unit, Integration, E2E)

| Lapisan | Alat | Cakupan |
| :--- | :--- | :--- |
| **Unit Tests** | Vitest | `SessionManager` (entropi & token), `InputValidator` (sanitasi path traversal & MIME), `HashManager` (SHA-256 streaming), `TransferProtocol` (binary frame encode/decode), `api/pusher/auth.ts` (validasi HTTP, origin, ukuran, format channel), dan `TransferManager` (alur offer/accept/chunk/pause/resume/verify). |
| **Component Tests** | Vitest + React Testing Library | `HomePage`, `ManualPairingPage` (tab role & validasi kesalahan bundle). |
| **End-to-End (E2E)** | Playwright (Chromium Desktop & Mobile Chrome emulation) | Navigasi halaman, UI responsif tanpa overflow, serta **transfer file WebRTC DataChannel nyata antar dua konteks browser** melalui Manual Pairing hingga file terunduh dan checksum SHA-256 cocok. |

## 2. Matriks Pengujian Manual Perangkat Nyata (Checklist Rilis)

Pengujian lintas perangkat fisik dan jaringan seluler wajib dicatat pada perangkat target sebelum rilis produksi:

| No | Test Case | Expected Result | Status / Catatan |
| :--- | :--- | :--- | :--- |
| 1 | Chrome Desktop -> Chrome Desktop (lokal/manual E2E) | DataChannel terbuka, file tertransfer & SHA-256 cocok | Diuji via Playwright E2E nyata |
| 2 | Chrome Windows -> Chrome Android (Wi-Fi sama) | QR scan membuka `#/join/...`, Direct P2P aktif | Perlu verifikasi saat preview deploy |
| 3 | Edge Windows -> Chrome Android (Wi-Fi vs 4G/5G) | Terhubung via STUN atau TURN Relay, transfer sukses | Memerlukan TURN jika Symmetric NAT |
| 4 | Laptop -> iPhone Safari | OPFS/Memory fallback bekerja tanpa crash, download normal | Uji ukuran <= 200 MB pada iOS |
| 5 | Peserta ke-3 mencoba masuk sesi aktif | Ditolak dengan pesan `session-busy` | Diuji via unit/logika service |
| 6 | File 1 KB, 100 KB, 1 MB, 10 MB, 50 MB, 100 MB, 250 MB | Progress akurat, RAM stabil, SHA-256 `Verified` | Catat batas maksimal perangkat uji |
