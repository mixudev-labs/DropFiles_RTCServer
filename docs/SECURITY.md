# Model Keamanan & Privasi DropLink

## 1. Proteksi Undangan & Pairing

- **Entropi 256-bit**: Setiap sesi menghasilkan `sessionId` (128-bit) dan `pairingToken` (128-bit) via `crypto.getRandomValues()`.
- **URL Fragment Secret**: Link undangan berformat `https://domain/#/join/<sessionId>.<pairingToken>`. Sesuai standar HTTP/RFC 3986, bagian setelah `#` tidak dikirim browser ke server web sehingga rahasia pairing tidak tercatat di access log server.
- **Kedaluwarsa & Pencabutan**: Sesi otomatis kedaluwarsa dalam 15 menit; pengguna dapat mengakhiri atau membatalkan sesi kapan saja (`End Session` / `Cancel Session`).
- **Pembatasan 1-ke-1 & Konfirmasi**: Sesi menolak peserta ketiga (`session-busy`), pengirim dapat menolak perangkat asing saat bergabung, dan penerima wajib menyetujui setiap `FILE_OFFER` sebelum transfer dimulai.

## 2. Keamanan API & Environment Variables

- `PUSHER_SECRET`, `TURN_API_TOKEN`, dan `TURN_SHARED_SECRET` hanya dibaca oleh Vercel Serverless Functions (`api/`) dan tidak pernah dimasukkan ke bundle frontend (`VITE_*`).
- `POST /api/pusher/auth` memvalidasi method, `Content-Type`, ukuran body (`<= 2 KiB`), `Origin`, `socket_id`, dan format channel `private-droplink-*`.
- `GET /api/ice-config` hanya mengembalikan kredensial TURN sementara (TTL terbatas) tanpa membocorkan secret permanen.

## 3. Enkripsi & Penanganan File

- **WebRTC DTLS**: Seluruh data pada `RTCDataChannel` dienkripsi menggunakan DTLS secara bawaan standar WebRTC.
- **Sanitasi Input**: Nama file dari peer disanitasi untuk mencegah path traversal (`../`, `\`, karakter kontrol, nama perangkat Windows `CON`/`NUL`/dll) dan batas panjang 255 karakter. Tipe MIME aktif (`text/html`, `image/svg+xml`, `application/javascript`) dinetralkan menjadi `application/octet-stream` saat membentuk tautan unduhan Blob.
- **Zero Persistent History**: Tidak ada penyimpanan cookie sesi persisten, `localStorage` secret, atau riwayat file. File sementara OPFS dihapus otomatis setelah selesai, dibatalkan, atau saat aplikasi dibuka ulang.

## 4. Transparansi Risiko & Pemrosesan Metadata Eksternal

- **Signaling (Pusher)**: Memproses `socket_id`, nama channel, serta payload SDP/ICE yang berisi kandidat alamat IP perangkat. Tidak pernah menerima isi file atau nama file.
- **STUN/TURN**: Server STUN melihat alamat IP publik untuk pemetaan NAT. Apabila koneksi melewati server **TURN Relay**, paket WebRTC terenkripsi DTLS akan diteruskan melalui server TURN tersebut (tetap terenkripsi end-to-end DTLS, namun lalu lintas jaringan tidak lagi murni langsung).
- **Mode Offline & PWA**: Service Worker (`vite-plugin-pwa`) hanya meng-cache aset aplikasi statis dan mengecualikan `/api/*` serta trafik signaling (`NetworkOnly`).
