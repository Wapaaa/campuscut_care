# CampusCut & Care — Backend Reference (Node.js + MySQL 8 Spatial)

Referensi backend lokal yang siap dihubungkan ke MySQL 8.0+ menggunakan fungsi geospasial native:
- `ST_Contains(zone_polygon, point)` untuk memvalidasi apakah lokasi kos mahasiswa berada di dalam area layanan UBB Balunijuk & Pangkalpinang.
- `ST_Distance_Sphere(booth_location, point)` untuk menghitung jarak akurat dalam meter lalu menentukan tarif ongkir `Rp 2.000/km` (minimal `Rp 2.000`).

## Cara Menjalankan di Lokal
1. Impor `schema.sql` ke MySQL 8:
   `mysql -u root -p < schema.sql`
2. Buat `.env`:
   ```env
   DB_HOST=localhost
   DB_PORT=3306
   DB_USER=root
   DB_PASSWORD=your_password
   DB_NAME=campuscut_care
   PORT=4000
   ```
3. Instal & jalankan server:
   `npm install && npm start`
