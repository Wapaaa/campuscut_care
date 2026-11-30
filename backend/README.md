# CampusCut & Care — Backend (Node.js + Express + MySQL 8 Spatial)

## Setup

1. Jalankan skrip `database.sql` di MySQL 8.0+:
   ```bash
   mysql -u root -p < database.sql
   ```
2. Salin `.env.example` menjadi `.env` dan sesuaikan kredensial MySQL Anda:
   ```bash
   cp .env.example .env
   ```
3. Install dependensi dan jalankan server:
   ```bash
   npm install
   npm start
   ```

## Login Customer dan Capster

- Customer masuk dengan nama dan nomor HP. Nomor dinormalisasi ke format `62...`; tanpa OTP, nomor tersebut hanya klaim identitas dan bukan verifikasi kepemilikan.
- Capster masuk menggunakan nama yang terdaftar pada akun `STYLIST` dan password angka 8-64 digit; nomor HP tidak diminta saat login. Jika ada nama Capster yang sama, password harus mengidentifikasi tepat satu akun. Password ini numerik biasa, bukan PIN 4-6 digit. Sebelum login pertama kali, jalankan migrasi aditif terhadap database aktif:
  ```bash
  mysql -u root -p campuscut_care < migrations/001_add_access_pin_hash.sql
  ```
- Atur `AUTH_TOKEN_SECRET` di `.env` menjadi nilai acak minimal 32 byte. Buat nilai dengan `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` dari folder `backend/`; jangan commit nilai tersebut.
- Set password capster dari terminal interaktif (password tidak ditampilkan atau ditulis sebagai plaintext). Kolom `access_pin_hash` dipertahankan agar migrasi tetap kompatibel; isinya adalah hash password, bukan PIN atau password plaintext:
  ```bash
  node scripts/set-stylist-password.js 08xxxxxxxxxx
  ```
- Tambahkan akun Capster baru tanpa email dengan menjalankan CLI berikut dua kali, satu kali untuk setiap Capster. Saat membuat akun, nama, nomor HP unik (untuk data akun/koordinasi), dan password dimasukkan lokal; nomor HP tidak diperlukan untuk login. Password dimask dan hanya hash scrypt yang disimpan:
  ```powershell
  Set-Location 'C:\laragon\www\campuscut_care\backend'
  node .\scripts\create-stylist.js
  ```
- Booking memakai slot WIB setiap 30 menit dengan durasi 60 menit. Sebelum memakai endpoint availability/booking versi ini, jalankan migrasi aditif yang menambahkan penanda jadwal serta menyimpan jenis layanan; pesanan lama tetap `is_scheduled=0` dan tidak dihitung sebagai reservasi baru:
  ```powershell
  Set-Location 'C:\laragon\www\campuscut_care\backend'
  cmd /c "mysql -u root -p campuscut_care < migrations\002_booking_schedule_index.sql"
  ```
  Periksa hasil tanpa menampilkan data pelanggan:
  ```sql
  SELECT column_name
  FROM information_schema.columns
  WHERE table_schema = 'campuscut_care'
    AND table_name = 'booking_sessions'
    AND column_name IN ('is_scheduled', 'service_type');

  SHOW INDEX FROM booking_sessions
  WHERE Key_name = 'idx_booking_stylist_status_scheduled';
  ```
- Jam operasional memakai teks `booths.open_hours` dalam format `HH:mm - HH:mm WIB`. Untuk BOOTH digunakan booth pilihan; HOME_SERVICE mengikuti booth aktif terdekat. Semua akun `STYLIST` dengan hash password terpasang dipertimbangkan tersedia. Booking diberi ke satu Capster yang masih kosong; endpoint daftar dan perubahan status tetap hanya mengizinkan Capster yang ditugaskan.
- Token capster berlaku 8 jam. Endpoint daftar pesanan dan perubahan status memerlukan `Authorization: Bearer <token>` dan hanya mencakup pesanan milik capster yang masuk.
- Customer mengambil daftar berdasarkan nomor HP yang dikirim ke `/api/customer/orders`; karena belum ada OTP, jangan gunakan mekanisme ini sebagai autentikasi kuat untuk data sensitif.

Jalankan pengujian helper login/nomor dengan `npm test`.

## Endpoint API

- `GET /api/booths` — Mengambil daftar Pop-Up Booth aktif dan poligon zona layanan (`SRID 4326`).
- `GET /api/availability?service_mode=BOOTH&booth_id=1&date=YYYY-MM-DD` — Mengembalikan slot harian WIB dan jumlah Capster yang tersedia. Untuk HOME_SERVICE, kirim `service_mode=HOME_SERVICE`, `date`, `latitude`, dan `longitude`.
- `POST /api/auth/stylist` — Memvalidasi `full_name`/password angka Capster dan menerbitkan token 8 jam.
- `GET /api/orders` — Mengambil pesanan milik capster terautentikasi (mendukung query `?status=PENDING|PAID|CANCELLED`).
- `GET /api/customer/orders?phone=...` — Mengambil pesanan yang cocok dengan nomor HP Customer yang diklaim.
- `POST /api/bookings` — Membuat pesanan baru. Kirim `scheduled_at` sebagai epoch Unix detik dari slot availability; server memvalidasi ulang jam, slot, dan kapasitas di dalam transaksi, lalu menugaskan satu Capster. Untuk `HOME_SERVICE`, lokasi kos tetap divalidasi dengan MySQL Spatial dan jarak booth dihitung oleh server.
- `PATCH /api/orders/:id/status` — Capster terautentikasi dapat mengubah status pesanan miliknya (`PAID` / `CANCELLED`).

## Uji penjadwalan dan WhatsApp

1. Tambahkan dua akun melalui `create-stylist.js`; login masing-masing melalui aplikasi atau `POST /api/auth/stylist`.
2. Jalankan `npm test` dari folder backend dan `npm run build` dari folder frontend.
3. Login Customer, pilih mode/booth atau pin Home-Service, tanggal dan slot WIB. Slot penuh dinonaktifkan; setelah konfirmasi server memeriksa ulang kapasitas dan jam operasional.
4. Pesanan `PENDING` dan `PAID` menahan 60 menit pada Capster yang ditugaskan; `CANCELLED` membebaskan slot. Request bersamaan untuk kapasitas terakhir hanya boleh menghasilkan satu booking.
5. Setelah sukses, uji tautan WhatsApp bisnis dan salin ringkasan. Login sebagai Capster yang ditugaskan untuk membuka chat Customer atau menyalin ringkasan; Capster lain tidak dapat membaca/mengubah pesanan tersebut.
