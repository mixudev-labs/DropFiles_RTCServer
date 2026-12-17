# Troubleshooting DropLink

## 1. "Signaling Otomatis (Pusher) Belum Dikonfigurasi"
- **Penyebab**: `VITE_PUSHER_KEY` atau `VITE_PUSHER_CLUSTER` belum diatur saat build, atau aplikasi dijalankan di dev mode tanpa variabel environment.
- **Solusi**: Isi `.env.local` (atau Vercel Environment Variables) lalu rebuild/restart server. Atau klik **Manual Pairing** untuk langsung bertukar Offer/Answer tanpa Pusher.

## 2. Error 403 / Otorisasi Private Channel Ditolak di `/api/pusher/auth`
- **Penyebab**: Header `Origin` tidak cocok dengan `ALLOWED_ORIGINS`, atau menjalankan `vite dev` biasa tanpa `vercel dev` sehingga `/api/pusher/auth` tidak berjalan.
- **Solusi**: Jalankan `npx vercel dev` saat pengembangan dengan Pusher, atau pastikan `ALLOWED_ORIGINS` mencakup domain lengkap termasuk `https://`.

## 3. Event Pusher Tidak Diterima Perangkat Lawan
- **Penyebab**: Fitur **Client Events** belum diaktifkan di Dashboard Pusher Channels.
- **Solusi**: Buka Pusher Dashboard -> App Settings -> centang **Enable client events** -> Save.

## 4. Koneksi Terhenti di "Connecting" atau Status "Failed" Lintas Jaringan
- **Penyebab**: Salah satu perangkat berada di balik Symmetric NAT / firewall ketat (misal jaringan seluler CGNAT atau Wi-Fi kantor) dan server TURN belum dikonfigurasi, atau pengguna memilih mode `Direct Only`.
- **Solusi**: Pindahkan mode ke `Best Connectivity` dan konfigurasikan ephemeral TURN server (`TURN_KEY_ID` + `TURN_API_TOKEN` atau `TURN_URLS` + `TURN_SHARED_SECRET`).

## 5. Kamera QR Scanner Tidak Muncul
- **Penyebab**: Halaman dibuka via HTTP non-localhost (browser memblokir `getUserMedia` di luar HTTPS), atau izin kamera ditolak.
- **Solusi**: Akses melalui HTTPS (Vercel) atau gunakan tombol **Pilih Gambar QR** / **Copy & Paste JSON**.

## 6. Transfer Besar Melambat atau Gagal di Safari iOS
- **Penyebab**: Pembatasan memori tab Safari iOS ketika tidak tersedia File System Access API.
- **Solusi**: Kirim file berukuran sangat besar secara bertahap (satu per satu) dan pastikan tidak ada aplikasi berat lain di latar belakang.
