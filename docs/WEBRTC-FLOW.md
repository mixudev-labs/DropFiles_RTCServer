# Alur Koneksi WebRTC DropLink

## 1. State Machine Koneksi

`WebRTCService` mengelola state eksplisit berikut:
- `Idle`: Belum ada sesi aktif.
- `Creating Session`: Menyiapkan konfigurasi ICE (`/api/ice-config`) dan menghubungkan signaling.
- `Waiting For Peer`: Pengirim menunggu perangkat kedua bergabung (Pusher) atau menunggu Answer (Manual).
- `Pairing`: Penerima mengirim `hello` ke pengirim dan menunggu persetujuan pengirim.
- `Connecting`: Pertukaran SDP Offer/Answer dan kandidat ICE berlangsung.
- `Connected`: **Hanya aktif setelah `RTCDataChannel.readyState === 'open'`.**
- `Reconnecting`: Koneksi ICE/peer mengalami gangguan sementara setelah sempat terhubung.
- `Disconnected`: DataChannel atau peer connection tertutup sebelum sesi diakhiri secara eksplisit.
- `Failed`: ICE gagal menemukan jalur (misal mode `Direct Only` di balik Symmetric NAT) atau signaling gagal.
- `Closed`: Sesi diakhiri oleh pengguna dan seluruh resource dibersihkan.

## 2. Alur Signaling Otomatis (Pusher + Trickle ICE)

1. **Pengirim** membuat `sessionId` (128-bit) + `pairingToken` (128-bit) dan berlangganan `private-droplink-<sessionId>`.
2. **Penerima** membuka URL fragment `/#/join/<sessionId>.<pairingToken>`, mengotorisasi channel yang sama, lalu mengirim event `client-droplink-signal` bertipe `hello`.
3. **Pengirim** memverifikasi apakah sesi belum terhubung dengan perangkat lain (batas 1-ke-1) dan meminta konfirmasi pengguna (`Izinkan Koneksi` / `Tolak`).
4. Setelah diizinkan, **Pengirim** membuat `RTCPeerConnection`, membuat reliable ordered `RTCDataChannel` (`droplink-transfer`), membuat **SDP Offer**, dan mengirimnya ke penerima.
5. **Penerima** menyetel remote Offer, membuat **SDP Answer**, dan mengirimkannya kembali.
6. Kedua pihak bertukar **Trickle ICE candidates** melalui antrean batch (`ice-batch`, jendela 120ms).
7. Setelah `DataChannel` terbuka (`onopen`), kedua perangkat bertukar pesan kontrol `HELLO` dan memantau `RTCPeerConnection.getStats()` untuk menampilkan status `Direct P2P` atau `TURN Relay`.

## 3. Alur Manual Pairing (Non-Trickle ICE)

1. **Pengirim** membuat `RTCPeerConnection` + `RTCDataChannel`, membuat Offer, lalu menunggu `iceGatheringState === 'complete'` (maksimal 6 detik) sehingga seluruh kandidat ICE sudah tertanam dalam SDP.
2. Bundle JSON `droplink-manual/1` ditampilkan sebagai QR Code, teks, dan file JSON.
3. **Penerima** memindai/memasukkan Offer, membuat Answer, menunggu ICE gathering selesai, lalu menghasilkan bundle JSON Answer.
4. **Pengirim** memasukkan Answer tersebut. Kedua peer langsung terhubung melalui WebRTC tanpa perantara server signaling.
