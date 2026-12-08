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
  ```powershell
  Set-Location 'C:\laragon\www\campuscut_care'
  cmd /c "mysql -u root -p campuscut_care < database\migrations\001_add_access_pin_hash.sql"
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
Set-Location 'C:\laragon\www\campuscut_care'
cmd /c "mysql -u root -p campuscut_care < database\migrations\003_stylist_booth_assignments.sql"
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
  Set-Location 'C:\laragon\www\campuscut_care'
  cmd /c "mysql -u root -p campuscut_care < database\migrations\002_booking_schedule_index.sql"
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

## CampusCut Pass, Lookbook, dan Hair Profile

Fitur membership menggunakan tabel runtime `users` dan `booking_sessions`; jangan jalankan `database.sql` lama untuk mengganti database aktif. Setelah membuat backup, jalankan migrasi aditif baru dari PowerShell pada folder backend:

```powershell
Set-Location 'C:\laragon\www\campuscut_care'
cmd /c "mysql -u root -p campuscut_care < database\migrations\004_memberships_lookbook_hair_profiles.sql"
cmd /c "mysql -u root -p campuscut_care < database\migrations\005_membership_activation_audit.sql"
cmd /c "mysql -u root -p campuscut_care < database\migrations\006_bundled_membership_booking.sql"
```

Jika perintah `mysql` tidak dikenali Windows, buka phpMyAdmin/Workbench, pilih database `campuscut_care`, buka tab **SQL**, lalu jalankan isi file migrasi 006. Jangan menempelkan perintah PowerShell `cmd /c` ke editor SQL.

Jalankan berurutan setelah backup: 004 menyiapkan tabel membership dan metadata terkait; 005 memastikan kolom `activated_by_stylist_id` serta `activated_at` tersedia; 006 menambahkan `booking_sessions.membership_purchase_amount` untuk memisahkan harga paket dari tarif cukur. Migrasi 004-006 bersifat aditif dan dapat dijalankan ulang. Pastikan tabel runtime `users` dan `booking_sessions` tersedia terlebih dahulu. Verifikasi kolom dan tabel sesudah migrasi:

```sql
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'campuscut_care'
  AND table_name IN (
    'customer_memberships',
    'membership_redemptions',
    'customer_hair_profiles'
  );

SELECT column_name
FROM information_schema.columns
WHERE table_schema = 'campuscut_care'
  AND table_name = 'customer_memberships'
  AND column_name IN ('activated_by_stylist_id', 'activated_at');

SELECT column_name
FROM information_schema.columns
WHERE table_schema = 'campuscut_care'
  AND table_name = 'booking_sessions'
  AND column_name IN (
    'hair_style_code',
    'base_price',
    'membership_discount',
    'delivery_fee',
    'membership_id',
    'membership_purchase_amount'
  );
```

Aturan paket kanonis diperiksa ulang di backend: Paket Reguler Rp35.000/1 kuota dan Paket Rapi Terus Rp65.000/2 kuota. Setiap kuota menanggung 100% tarif dasar layanan cukur (tidak termasuk Haircare & Hair Tonic Treatment); hanya Rapi Terus yang menggratiskan ongkir Home-Service sampai jarak Haversine tepat 2 km. Status permohonan dimulai `PENDING`; Capster memverifikasi pembayaran manual sebelum mengaktifkan. Masa berlaku 30 hari dimulai ketika diaktifkan. Booking memakai kuota secara atomik, dan pembatalan mengembalikannya tepat sekali melalui ledger.

Endpoint aktivasi mencatat ID Capster dari token autentikasi dan waktu UTC. Daftar membership mengembalikan nama Capster dari tabel `users` beserta timestamp; tab Member menampilkannya pada kartu berstatus `ACTIVE`.

Booking yang memakai kuota menyimpan tarif nominal dan potongan penuh secara terpisah. Jika sisa ongkir juga Rp0, status booking otomatis `PAID` (`Lunas via Kuota Member`); jika masih ada ongkir, status tetap `PENDING`. Capster dapat membatalkan booking PAID via kuota yang totalnya Rp0, dan ledger memulihkan kuota satu kali. Pembatalan ini tidak membuka transisi untuk order PAID biasa.

Pada form pemesanan, Customer tanpa membership aktif/pending dapat memilih **Daftar + Pesan Sekarang** untuk salah satu paket. Server membuat membership `PENDING` dan booking dalam satu transaksi, mencadangkan kuota pertama, lalu menghitung total sebagai harga paket + ongkir yang berlaku (tarif cukur pertama ditanggung kuota). Paket Rapi Terus menggratiskan ongkir Home-Service sampai 2 km; booth tidak dikenai ongkir. Saat Capster mengubah booking bundling dari `PENDING` menjadi `PAID`, membership otomatis aktif 30 hari dan merekam Capster serta waktu aktivasi. Aktivasi manual pada tab Member diblokir untuk membership bundling. Pembatalan booking bundling yang belum dibayar mengembalikan kuota lewat ledger dan menandai membership `EXPIRED`.

Gaya rambut divalidasi dengan allowlist backend dan tersimpan bersama booking. Hair Profile hanya dapat diperbarui oleh Capster yang ditugaskan ke booking tersebut. Endpoint Customer membership/profil mengikuti pola nomor HP yang diklaim tanpa OTP; ini bukan verifikasi kepemilikan nomor.

Jalankan tes helper dan aturan harga:

```powershell
Set-Location 'C:\laragon\www\campuscut_care\backend'
npm test
```

### Endpoint tambahan

- `POST /api/memberships` — Customer mengajukan paket dengan `customer_name`, `customer_phone`, dan `package_code` (`REGULAR_1` atau `NEAT_2`).
- `GET /api/customer/membership?phone=...` — Membaca status membership nomor HP yang diklaim.
- `GET /api/stylist/memberships` — Capster terautentikasi melihat pengajuan PENDING dan membership ACTIVE.
- `PATCH /api/memberships/:id/activate` — Capster mengaktifkan pengajuan setelah pembayaran diverifikasi.
- `GET /api/customer/hair-profile?phone=...` — Membaca preferensi gaya terbaru nomor HP yang diklaim.
- `PATCH /api/orders/:id/hair-profile` — Capster pemilik booking menyimpan `preferred_style_code` dan `preference_notes`.
- `POST /api/bookings` menerima `hair_style_code`, `use_membership_quota`, dan `membership_id`; untuk daftar bundling juga menerima `membership_bundle_package_code` (`REGULAR_1` atau `NEAT_2`). Server menentukan biaya paket, diskon, ongkir, dan sisa kuota.
- Pesanan menambahkan gaya rambut, membership/diskon, dan catatan profil terakhir pada payload yang digunakan halaman Capster dan ringkasan WhatsApp.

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

## Uji end-to-end Membership dan Hair Profile

1. Jalankan migrasi 004 pada database lokal setelah meninjau dan mencadangkan database; jangan menaruh password DB pada file proyek atau commit.
2. Dari halaman Customer, ajukan salah satu paket dan kirim pesan konfirmasi WhatsApp. Pastikan status masih `PENDING` dan paket belum dapat dipakai untuk booking.
3. Login sebagai Capster, buka tab **Member**, verifikasi pembayaran secara manual, lalu tekan **Verifikasi Pembayaran & Aktifkan**. Pastikan masa aktif 30 hari dihitung sejak aktivasi.
4. Kembali ke Customer dengan nomor HP yang sama. Pastikan badge member/kuota muncul, pilih gaya Lookbook, gunakan kuota, dan cocokkan rincian biaya dengan harga server. Uji Paket Rapi Terus pada jarak <=2 km dan >2 km.
5. Login sebagai Capster yang menangani order. Pastikan gaya, diskon, profil terakhir, dan ringkasan WhatsApp terlihat; simpan Hair Profile dan buka kembali Booking sebagai Customer untuk melihat referensi tersebut.
6. Batalkan order yang menggunakan kuota; pastikan sisa kuota kembali sekali. Ulangi request status CANCELLED untuk memastikan kuota tidak bertambah lagi.
7. Untuk uji bundling, gunakan nomor tanpa membership aktif/pending, pilih paket **Daftar + Pesan Sekarang**, dan pastikan struk menunjukkan harga paket + ongkir tanpa tarif cukur ganda. Verifikasi booking sebagai Capster dan pastikan membership berubah menjadi ACTIVE dengan data aktivator; ulangi dengan membatalkan booking PENDING dan pastikan kuota pulih serta membership menjadi EXPIRED.
8. Ubah nomor WhatsApp dengan format `08...` dan `628...`, lalu uji pengecekan otomatis dan tombol **Cek Status**. Dengan pengajuan mandiri PENDING, pastikan bundling ditolak dan aplikasi mengarahkan pengguna menyelesaikan pengajuan itu.
9. Jalankan `npm test` di backend dan `npm run build` di frontend.
