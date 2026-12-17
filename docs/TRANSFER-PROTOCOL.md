# Protokol Transfer File DropLink (`v1.0`)

## 1. Pemisahan Jalur Pesan

DropLink menggunakan satu `RTCDataChannel` (`ordered: true`) dengan dua jenis frame:
- **Control Messages**: JSON string berversi (`version: "1.0"`), divalidasi dengan `ControlMessageSchema` (Zod).
- **Data Chunks**: `ArrayBuffer` biner murni terpisah dari JSON.

## 2. Format Control Messages

| Tipe | Arah | Fungsi |
| :--- | :--- | :--- |
| `HELLO` / `DEVICE_INFO` | Dua arah | Pertukaran identitas perangkat setelah DataChannel terbuka. |
| `FILE_OFFER` | Pengirim -> Penerima | Mengirim metadata (`transferId`, `fileId`, `fileName`, `fileSize`, `mimeType`, `chunkSize`, `totalChunks`). |
| `FILE_ACCEPT` | Penerima -> Pengirim | Persetujuan eksplisit penerima sebelum pengiriman chunk dimulai. |
| `FILE_REJECT` | Penerima -> Pengirim | Penolakan file sebelum chunk dikirim. |
| `FILE_START` | Pengirim -> Penerima | Penanda penerima harus menginisialisasi `FileWriter` dan `IncrementalHasher`. |
| `FILE_END` | Pengirim -> Penerima | Menyertakan `checksum` SHA-256 final, `totalBytes`, dan `totalChunks`. |
| `FILE_COMPLETE` | Penerima -> Pengirim | Hasil verifikasi akhir (`verified: boolean`, `checksum`). |
| `TRANSFER_PAUSE` / `TRANSFER_RESUME` | Pengirim -> Penerima | Sinkronisasi status jeda selama koneksi aktif. |
| `FILE_CANCEL` / `FILE_ERROR` | Dua arah | Pembatalan transfer dan pembersihan file sementara penerima. |
| `PING` / `PONG` | Dua arah | Pemeriksaan keaktifan kanal. |

## 3. Format Frame Biner Chunk

```text
+---------------+-------------------+--------------------+-------------------------+-------------------+
| 1B Version    | 1B fileIdLength   | N bytes fileId     | 4B chunkIndex (uint32)  | Payload bytes     |
| (0x01)        | (1..64)           | (UTF-8 ASCII ID)   | (Big-Endian)            | (1..65536 bytes)  |
+---------------+-------------------+--------------------+-------------------------+-------------------+
```

## 4. Strategi Chunking & Backpressure

- **Ukuran Chunk Awal**: `16 KiB` (`16384` byte), dibatasi secara dinamis agar tidak melebihi `RTCSctpTransport.maxMessageSize` dikurangi header frame.
- **High Watermark**: `1 MiB` (`1048576` byte) — pengiriman menunggu apabila `channel.bufferedAmount >= 1 MiB`.
- **Low Watermark**: `256 KiB` (`262144` byte) — `bufferedAmountLowThreshold` disetel ke `256 KiB` untuk membangunkan antrean pengirim lewat event `bufferedamountlow`.

## 5. Integritas & Siklus Hidup

1. Pengirim membaca slice melalui `File.slice(start, end)` dan memperbarui `IncrementalHasher` (SHA-256) per chunk.
2. Penerima memverifikasi urutan `chunkIndex === expectedChunkIndex`, memperbarui `IncrementalHasher`, dan menulis ke `FileWriter` (FS Access / OPFS / Memory).
3. Saat `FILE_END` diterima, penerima membandingkan `receivedBytes === fileSize` dan `actualChecksum === expectedChecksum`.
4. Status `completed` dan tombol Download hanya diberikan apabila `verified === true`.
