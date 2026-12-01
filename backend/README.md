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
- **Jika Capster lupa password:** password lama tidak dapat ditampilkan atau dipulihkan karena database hanya menyimpan hash scrypt. Admin dapat menyetel password baru lewat terminal PowerShell interaktif. Ganti nomor contoh dengan nomor HP akun Capster:
  ```powershell
  Set-Location 'C:\laragon\www\campuscut_care\backend'
  node .\scripts\set-stylist-password.js 08xxxxxxxxxx
  ```
  Ketik password baru angka 8-64 digit saat diminta, lalu ulangi untuk konfirmasi. Input password dimask dan hanya hash scrypt yang disimpan ke `access_pin_hash`; kolom tersebut dipertahankan untuk kompatibilitas skema dan bukan berisi password plaintext. Setelah berhasil, Capster login menggunakan nama akun dan password baru.
- Tambahkan akun Capster baru tanpa email dengan menjalankan CLI berikut dua kali, satu kali untuk setiap Capster. Saat membuat akun, nama, nomor HP unik (untuk data akun/koordinasi), dan password dimasukkan lokal; nomor HP tidak diperlukan untuk login. Password dimask dan hanya hash scrypt yang disimpan:
  ```powershell
  Set-Location 'C:\laragon\www\campuscut_care\backend'
  node .\scripts\create-stylist.js
  ```
## Tiga Capster dan Penugasan Booth

Sistem mendukung tepat tiga Capster aktif untuk tiga booth. Setiap Capster ditugaskan ke satu booth, dan setiap booth hanya memiliki satu Capster tetap. Customer BOOTH otomatis dilayani Capster booth yang dipilih; untuk HOME_SERVICE, Customer memilih Capster yang masih tersedia pada slot. Pesanan hanya tampak dan dapat dikelola oleh Capster yang ditugaskan.

Jalankan migrasi pemetaan setelah memastikan booth ketiga (`booths.id = 3`) memiliki nama, koordinat, dan jam operasional yang benar. Migrasi ini membuat tabel relasi baru serta mendaftarkan booth ketiga sebagai Pop-Up aktif tanpa mengubah pesanan lama:
```powershell
Set-Location 'C:\laragon\www\campuscut_care\backend'
cmd /c "mysql -u root -p campuscut_care < migrations\003_stylist_booth_assignments.sql"
```

Tinjau booth aktif dan akun Capster sebelum menetapkan:
```sql
SELECT id, name, open_hours, is_active FROM booths ORDER BY id;
SELECT user_id, full_name, phone_number, role,
       (access_pin_hash IS NOT NULL AND access_pin_hash <> '') AS password_ready
FROM users WHERE role = 'STYLIST' ORDER BY user_id;
SELECT sb.stylist_id, u.full_name, sb.booth_id, b.name AS booth_name
FROM stylist_booths sb
JOIN users u ON u.user_id = sb.stylist_id
JOIN booths b ON b.id = sb.booth_id
ORDER BY sb.booth_id;
```

Tugaskan Capster lama yang belum dipetakan menggunakan nomor HP untuk identifikasi CLI (bukan untuk login), lalu jalankan CLI pembuatan akun dua kali. Pilih booth kosong yang ditampilkan:
```powershell
Set-Location 'C:\laragon\www\campuscut_care\backend'
node .\scripts\assign-stylist-booth.js 08xxxxxxxxxx
node .\scripts\create-stylist.js
node .\scripts\create-stylist.js
```
CLI meminta password secara tersembunyi dan hanya menyimpan hash. Jangan kirim atau commit password. Setelah itu, query mapping di atas harus menunjukkan tiga baris dengan booth unik.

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
- Jam operasional memakai teks `booths.open_hours` dalam format `HH:mm - HH:mm WIB`. Slot BOOTH mengikuti jam booth pilihan; slot HOME_SERVICE menyatukan waktu operasional Capster yang dapat melayani zona. Ketersediaan dihitung per Capster, dan ongkir HOME_SERVICE dihitung server dari booth tugas Capster terpilih. Booking memeriksa ulang penugasan dan bentrok di transaksi sebelum menyimpan.
- Token capster berlaku 8 jam. Endpoint daftar pesanan dan perubahan status memerlukan `Authorization: Bearer <token>` dan hanya mencakup pesanan milik capster yang masuk.
- Customer mengambil daftar berdasarkan nomor HP yang dikirim ke `/api/customer/orders`; karena belum ada OTP, jangan gunakan mekanisme ini sebagai autentikasi kuat untuk data sensitif.

Jalankan pengujian helper login/nomor dengan `npm test`.

## Endpoint API

- `GET /api/booths` — Mengambil daftar Pop-Up Booth aktif dan poligon zona layanan (`SRID 4326`).
- `GET /api/availability?service_mode=BOOTH&booth_id=1&date=YYYY-MM-DD` — Mengembalikan slot harian WIB serta kandidat Capster yang tersedia. Untuk HOME_SERVICE, kirim `service_mode=HOME_SERVICE`, `date`, `latitude`, dan `longitude`; setiap slot berisi Capster, booth tugas, jarak, dan ongkir estimasi.
- `POST /api/auth/stylist` — Memvalidasi `full_name`/password angka Capster dan menerbitkan token 8 jam.
- `GET /api/orders` — Mengambil pesanan milik capster terautentikasi (mendukung query `?status=PENDING|PAID|CANCELLED`).
- `GET /api/customer/orders?phone=...` — Mengambil pesanan yang cocok dengan nomor HP Customer yang diklaim.
- `POST /api/bookings` — Membuat pesanan baru. Kirim `stylist_id` dan `scheduled_at` sebagai epoch Unix detik dari slot availability; untuk mode BOOTH kirim juga `booth_id`. Server memvalidasi ulang booth, Capster, zona, jam, slot, dan kapasitas di dalam transaksi. Untuk `HOME_SERVICE`, lokasi kos divalidasi dengan MySQL Spatial dan jarak/ongkir dihitung dari booth Capster yang dipilih.
- `PATCH /api/orders/:id/status` — Capster terautentikasi dapat mengubah status pesanan miliknya (`PAID` / `CANCELLED`).

## Uji penjadwalan dan WhatsApp

1. Jalankan migrasi `003_stylist_booth_assignments.sql`, tugaskan Capster lama dengan `assign-stylist-booth.js`, lalu buat Capster baru hingga ada tiga mapping booth unik.
2. Jalankan `npm test` dari folder backend dan `npm run build` dari folder frontend.
3. Login Customer, pilih mode/booth atau pin Home-Service, tanggal dan slot WIB. Pada HOME_SERVICE pilih salah satu Capster tersedia; pada BOOTH Capster ditetapkan otomatis. Slot penuh dinonaktifkan; setelah konfirmasi server memeriksa ulang kapasitas dan jam operasional.
4. Pesanan `PENDING` dan `PAID` menahan 60 menit pada Capster yang ditugaskan; `CANCELLED` membebaskan slot. Request bersamaan untuk kapasitas terakhir hanya boleh menghasilkan satu booking.
5. Setelah sukses, uji tautan WhatsApp bisnis dan salin ringkasan. Login sebagai Capster yang ditugaskan untuk membuka chat Customer atau menyalin ringkasan; Capster lain tidak dapat membaca/mengubah pesanan tersebut.
