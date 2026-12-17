# Arsitektur Sistem DropLink

## 1. Gambaran Umum

DropLink memisahkan sepenuhnya jalur **Signaling** (pertukaran metadata koneksi WebRTC) dari jalur **Transfer Data** (pengiriman potongan file antar perangkat).

```mermaid
flowchart LR
    A["Browser Pengirim (React SPA)"] <-->|"1. Auth Private Channel (POST /api/pusher/auth)"| V["Vercel Serverless Function (Stateless)"]
    A <-->|"2. SDP Offer/Answer & ICE Batch (client-* events)"| P["Pusher Channels (Signaling Broker)"]
    B["Browser Penerima (React SPA)"] <-->|"2. SDP Offer/Answer & ICE Batch"| P
    B <-->|"1. Auth Private Channel"| V
    A <-->|"3. STUN / Ephemeral TURN (Jika NAT ketat)"| I["STUN / TURN Server"]
    B <-->|"3. STUN / Ephemeral TURN"| I
    A <-->|"4. WebRTC RTCDataChannel (DTLS Encrypted File Chunks + Control)"| B
```

## 2. Pemisahan Tanggung Jawab Modul

| Layer | Lokasi | Tanggung Jawab |
| :--- | :--- | :--- |
| **API Serverless** | `api/pusher/auth.ts`, `api/ice-config.ts` | Otorisasi private channel Pusher secara stateless dan penerbitan kredensial TURN sementara. |
| **Security** | `src/services/security/` | Pembuatan token 256-bit (`crypto.getRandomValues`), sanitasi filename/MIME, validasi Zod, dan hashing SHA-256 incremental (`@noble/hashes`). |
| **Signaling** | `src/services/signaling/` | Abstraksi `SignalingAdapter` untuk `PusherSignaling` (otomatis + ICE batching) dan `ManualSignaling` (tanpa server signaling). |
| **WebRTC Core** | `src/services/webrtc/` | Manajemen `RTCPeerConnection`, `RTCDataChannel`, konfigurasi STUN/TURN (`ICEManager`), dan deteksi jalur (`Direct P2P` vs `TURN Relay`). |
| **Transfer Core** | `src/services/transfer/` | Protokol kontrol versi `1.0`, pembingkaian chunk biner, backpressure `bufferedAmount`, antrean berurutan, dan siklus hidup `TransferManager`. |
| **Storage Writers** | `src/services/storage/` | Prioritas penulisan penerima: File System Access API -> OPFS temp file -> Discrete Memory Blob fallback. |
| **UI / Pages** | `src/pages/`, `src/components/`, `src/features/` | Halaman Send, Receive/Join, Manual Pairing, Transfer Workspace, dan feedback PWA. |

## 3. Bagian yang Tidak Menggunakan Database

1. **Identitas Perangkat**: Dihasilkan sementara di memori browser setiap sesi (`peerId` acak + deteksi browser) tanpa registrasi atau penyimpanan di database.
2. **Manajemen Sesi**: Token sesi disematkan pada URL fragment (`/#/join/<sessionId>.<pairingToken>`). Server Vercel tidak menyimpan `Map` atau daftar room di RAM/Redis/SQL.
3. **Otorisasi Pusher**: `POST /api/pusher/auth` hanya memvalidasi format permintaan, origin, `socket_id`, dan pola nama channel `private-droplink-*`, lalu menandatangani token HMAC Pusher secara stateless.
4. **File Pengguna**: Tidak pernah diunggah ke server Vercel, S3, maupun database. Seluruh chunk mengalir melalui WebRTC `RTCDataChannel`.
