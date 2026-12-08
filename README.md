# CampusCut & Care

Aplikasi web salon & cukur rambut *on-demand* berbasis geospasial untuk wilayah **UBB Balunijuk** dan **Pangkalpinang** dengan struktur terpisah antara `frontend` dan `backend`.

## Repositori GitHub

Kode sumber tersedia di [github.com/Wapaaa/campuscut_care](https://github.com/Wapaaa/campuscut_care).

Untuk menyalin repositori ke komputer:

```bash
git clone https://github.com/Wapaaa/campuscut_care.git
cd campuscut_care
```

## Navigasi

- [Fitur utama](#fitur-utama)
- [Data dan tarif](#data-dan-tarif)
- [Menjalankan secara lokal](#menjalankan-secara-lokal)
- [Struktur Proyek](#struktur-proyek)
- [Menjalankan Backend](#menjalankan-backend)
- [Menjalankan Frontend](#menjalankan-frontend)
- [Login Capster](#login-capster)
- [Panduan lengkap Backend](./backend/README.md)

## Fitur Utama

- Peta Leaflet untuk menjelajah Pop-Up Booth dan zona layanan geospasial.
- Pemesanan `BOOTH` atau `HOME_SERVICE`, dengan pemeriksaan lokasi dan jadwal WIB.
- Slot booking 30 menit dengan durasi layanan 60 menit, mengikuti jam operasional booth dan ketersediaan Capster; setiap Capster ditugaskan ke satu booth.
- Customer Home-Service dapat memilih Capster yang masih tersedia pada slot. Ongkir dihitung dari jarak lokasi Customer ke booth tugas Capster, sementara booking di booth otomatis memakai Capster tetap lokasi itu.
- Dashboard Customer dan Capster, status pesanan, ringkasan biaya, serta tautan/copy konfirmasi WhatsApp.
- CampusCut Pass: Paket Reguler 1x dan Paket Rapi Terus 2x, pendaftaran bundling dengan booking pertama, aktivasi otomatis setelah pembayaran dikonfirmasi Capster, pemakaian kuota untuk layanan cukur, serta pengembalian kuota jika order dibatalkan sebelum dibayar.
- Lookbook gaya Two Block, French Crop, Taper Fade, Mullet, Buzz Cut, dan Custom; Capster dapat menyimpan Hair Profile untuk referensi booking berikutnya.
- Login Customer tanpa akun (nama dan nomor HP) serta login Capster dengan nama dan password angka; endpoint operasional Capster memakai token sesi.

## Data dan Tarif

Backend menggunakan MySQL 8 dengan data spasial. Tabel utama yang dipakai meliputi `users`, `booths`, `popup_booths`, `service_zones`, `customer_locations`, dan `booking_sessions`. Koordinat dan poligon layanan memakai geometri spasial untuk validasi zona serta perhitungan jarak.

- Harga dasar layanan: **Rp35.000**.
- Layanan di booth: tanpa ongkos kirim.
- Home-Service: **Rp2.000/km**, dengan ongkos minimum **Rp2.000**; total dihitung backend berdasarkan jarak booth dan lokasi pelanggan.
- CampusCut Pass: Paket Reguler **Rp35.000 / 1 kuota**, Paket Rapi Terus **Rp65.000 / 2 kuota**. Setiap kuota menanggung tarif dasar layanan cukur; Paket Rapi Terus juga menanggung ongkir Home-Service sampai 2 km. Aktivasi Capster memulai masa aktif 30 hari, dan pembatalan order mengembalikan kuota yang dipakai satu kali.

Pastikan schema MySQL yang dipakai sesuai dengan tabel runtime backend. [Panduan Backend](./backend/README.md) memuat login, migrasi aditif, dan konfigurasi; jangan menganggap `backend/database.sql` sebagai migrasi untuk database aktif.

Untuk menyiapkan tiga Capster dan relasi booth, jalankan migrasi `database/migrations/003_stylist_booth_assignments.sql`, tugaskan akun Capster lama dengan `backend/scripts/assign-stylist-booth.js`, lalu buat akun yang belum ada melalui `backend/scripts/create-stylist.js`. Langkah lengkap dan query verifikasi ada di [Panduan Backend](./backend/README.md#tiga-capster-dan-penugasan-booth). Migrasi dan provisioning dijalankan secara lokal oleh administrator; password tidak perlu dibagikan.

Untuk menambahkan tabel membership, kuota, dan Hair Profile pada skema runtime, jalankan migrasi aditif `004_memberships_lookbook_hair_profiles.sql`, `005_membership_activation_audit.sql`, lalu `006_bundled_membership_booking.sql` setelah backup. Perintah serta langkah verifikasi dan uji end-to-end ada di [Panduan Backend](./backend/README.md#campuscut-pass-lookbook-dan-hair-profile). Database aktif tidak dimigrasikan otomatis oleh aplikasi.

## Menjalankan secara Lokal

Prasyarat: Node.js, npm, dan MySQL 8 dengan dukungan spasial. Backend dan frontend dijalankan pada terminal terpisah.

1. Siapkan schema `campuscut_care` yang kompatibel dengan tabel runtime, lalu salin file contoh konfigurasi:
   ```powershell
   if (-not (Test-Path backend\.env)) { Copy-Item backend\.env.example backend\.env }
   if (-not (Test-Path frontend\.env)) { Copy-Item frontend\.env.example frontend\.env }
   ```
   Sesuaikan koneksi database dan `AUTH_TOKEN_SECRET` di `backend\.env`. File `.env` lokal diabaikan Git; jangan commit password atau secret.
2. Jalankan backend:
   ```powershell
   Set-Location backend
   npm install
   npm start
   ```
3. Di terminal lain, jalankan frontend:
   ```powershell
   Set-Location frontend
   npm install
   npm run dev
   ```
4. Buka URL Vite yang ditampilkan terminal (umumnya `http://localhost:5173`). API memakai path relatif `/api`, yang diteruskan Vite ke backend `http://localhost:5000`. Untuk akses dari HP melalui Dev Tunnels, forward hanya port frontend `5173`; biarkan `VITE_API_BASE_URL=/api` agar browser memakai proxy pada origin tunnel yang sama.

## Struktur Proyek

- `frontend/` — React, TypeScript, Vite, Tailwind CSS, Lucide Icons, dan Leaflet.js (OpenStreetMap); URL API default relatif `/api` diatur melalui `VITE_API_BASE_URL`.
- `frontend/mobile/` — Aplikasi Android Kotlin/Compose dan konfigurasi Gradle.
- `backend/` — Node.js, Express, `mysql2`, `cors`, `dotenv`, dan API untuk MySQL 8 Spatial; `backend/reference/` berisi backend referensi lama dan `backend/legacy-php/` menyimpan halaman PHP terdahulu.
- `database/migrations/` — Migrasi SQL aditif untuk database runtime.
- `package-lock.json` — Dipertahankan di root sesuai layout repository; instalasi dependency aplikasi dilakukan dari folder `backend/` dan `frontend/`, masing-masing memakai lockfile sendiri.

## Menjalankan Backend

1. Pastikan database `campuscut_care` sudah memiliki schema tabel runtime yang dibutuhkan backend. `backend/database.sql` adalah referensi schema awal dan bukan migrasi untuk database aktif; baca [panduan Backend](./backend/README.md) sebelum menyiapkan database.
2. Salin `backend/.env.example` menjadi `backend/.env` dan sesuaikan konfigurasi database:
   ```bash
   cd backend
   cp .env.example .env
   npm install
   npm start
   ```

## Menjalankan Frontend

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

## Login Capster

Masuk sebagai Customer menggunakan nama dan nomor HP (tanpa OTP). Capster login dengan nama akun dan password numerik 8-64 digit. Password lama tidak dapat ditampilkan karena yang tersimpan di database adalah hash; jika lupa, admin dapat menyetel password baru secara lokal:

```powershell
Set-Location 'C:\laragon\www\campuscut_care\backend'
node .\scripts\set-stylist-password.js 08xxxxxxxxxx
```

Ganti nomor contoh dengan nomor HP akun Capster. Masukkan password baru dua kali saat diminta; input dimask dan password plaintext tidak disimpan. Setelah reset, login dengan nama akun dan password baru. Lihat [panduan Backend](./backend/README.md#login-customer-dan-capster) untuk konfigurasi autentikasi dan detail lebih lanjut. Jangan simpan password atau secret di repository.
