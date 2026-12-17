# Protokol Signaling DropLink

## 1. Kanal & Otorisasi

- **Nama Channel**: `private-droplink-<sessionId>` di mana `<sessionId>` adalah string base64url acak minimal 22 karakter (128-bit entropi dari `crypto.getRandomValues`).
- **Endpoint Auth**: `POST /api/pusher/auth`.
  - Validasi HTTP method `POST`, `Content-Type` (`application/x-www-form-urlencoded` atau `application/json`), ukuran payload maksimal `2048` byte, validasi `Origin`, pola `socket_id`, dan pola `channel_name`.
- **Event Name**: Seluruh event klien menggunakan satu nama ber-prefix `client-`: `client-droplink-signal`.

## 2. Daftar Tipe Payload Signaling

Seluruh payload divalidasi dengan `SignalingPayloadSchema` (Zod):

1. `hello`: Dikirim penerima saat bergabung (`senderPeerId`, `pairingToken`, `device`, `sentAt`).
2. `offer`: Dikirim pengirim berisi SDP Offer (`targetPeerId`, `pairingToken`, `sdp`).
3. `answer`: Dikirim penerima berisi SDP Answer (`targetPeerId`, `pairingToken`, `sdp`).
4. `ice-batch`: Batch hingga 64 kandidat ICE (`targetPeerId`, `pairingToken`, `candidates[]`).
5. `pairing-reject`: Penolakan jika sesi sudah penuh (`session-busy`), ditolak pengguna (`user-rejected`), atau kedaluwarsa (`expired`).
6. `session-close`: Pemberitahuan penutupan sesi bersih.

## 3. Larangan Keras Signaling

- Tidak boleh memuat isi file, chunk biner, Blob, nama file, maupun pratinjau dokumen.
- Total ukuran payload dibatasi di bawah `9500` byte agar sesuai batas Pusher Client Events.
- Setiap pesan yang membawa `pairingToken` wajib cocok dengan token dari URL fragment sesi.
