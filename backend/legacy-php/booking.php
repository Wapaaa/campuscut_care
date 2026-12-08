<?php
require_once __DIR__ . '/config/database.php';

$message = '';
$error = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $service_type = $_POST['service_type']; 
    $customer_name = trim($_POST['customer_name']);
    $phone_number = trim($_POST['phone_number']);
    $scheduled_time = $_POST['scheduled_time'];
    $stylist_id = 2; 
    $base_price = 35000.00;

    try {
        $pdo->beginTransaction();

        $stmt_user = $pdo->prepare("SELECT user_id FROM users WHERE phone_number = ?");
        $stmt_user->execute([$phone_number]);
        $user = $stmt_user->fetch(PDO::FETCH_ASSOC);

        if ($user) {
            $customer_id = $user['user_id'];
        } else {
            $stmt_new_user = $pdo->prepare("INSERT INTO users (full_name, phone_number, role) VALUES (?, ?, 'CUSTOMER')");
            $stmt_new_user->execute([$customer_name, $phone_number]);
            $customer_id = $pdo->lastInsertId();
        }

        $location_id = null;
        $booth_id = null;
        $distance_fee = 0.00;
        $zone_info = "";

        if ($service_type === 'home') {
            $address_label = trim($_POST['address_label']);
            $lat = floatval($_POST['latitude']);
            $lng = floatval($_POST['longitude']);
            $point_wkt = 'POINT(' . $lat . ' ' . $lng . ')';

            $stmt_zone = $pdo->prepare("SELECT zone_id, zone_name FROM service_zones WHERE ST_Contains(boundary, ST_GeomFromText(?, 4326)) LIMIT 1");
            $stmt_zone->execute([$point_wkt]);
            $matched_zone = $stmt_zone->fetch(PDO::FETCH_ASSOC);

            if (!$matched_zone) {
                throw new Exception("Titik koordinat yang dipilih berada di luar area layanan UBB Balun Ijuk & Pangkalpinang.");
            }
            $zone_id = $matched_zone['zone_id'];

            // Hitung jarak spasial riil dari Booth Rektorat UBB (Booth ID 1)
            $stmt_dist = $pdo->prepare("
                SELECT ROUND(ST_Distance_Sphere(
                    ST_GeomFromText(?, 4326), 
                    (SELECT coordinates FROM popup_booths WHERE booth_id = 1)
                ) / 1000, 2) AS distance_km
            ");
            $stmt_dist->execute([$point_wkt]);
            $dist_res = $stmt_dist->fetch(PDO::FETCH_ASSOC);
            $distance_km = floatval($dist_res['distance_km'] ?? 0);

            $distance_fee = max(2000.00, $distance_km * 2000.00);
            $zone_info = " (Jarak dari Booth Utama: " . $distance_km . " km)";

            $stmt_loc = $pdo->prepare("INSERT INTO customer_locations (user_id, zone_id, address_label, coordinates) VALUES (?, ?, ?, ST_GeomFromText(?, 4326))");
            $stmt_loc->execute([$customer_id, $zone_id, $address_label, $point_wkt]);
            $location_id = $pdo->lastInsertId();

        } else {
            if (empty($_POST['booth_id'])) {
                throw new Exception("Silakan pilih Pop-Up Booth tujuan.");
            }
            $booth_id = $_POST['booth_id'];
            $distance_fee = 0.00;
            $zone_info = " (Datang ke Booth - Bebas Biaya Transport)";
        }

        $total_amount = $base_price + $distance_fee;

        $stmt_book = $pdo->prepare("INSERT INTO booking_sessions (customer_id, stylist_id, location_id, booth_id, scheduled_time, total_amount, payment_status) VALUES (?, ?, ?, ?, ?, ?, 'PENDING')");
        $stmt_book->execute([$customer_id, $stylist_id, $location_id, $booth_id, $scheduled_time, $total_amount]);

        $pdo->commit();
        $message = "Pesanan berhasil dibuat! Total Biaya: <strong>Rp " . number_format($total_amount, 0, ',', '.') . "</strong>" . $zone_info . ".";
    } catch (Exception $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        $error = $e->getMessage();
    }
}

$booths = [];
if (isset($pdo)) {
    // Ambil data booth beserta koordinat lat & lng nya untuk dipetakan ke JavaScript
    $booths = $pdo->query("SELECT booth_id, booth_name, location_description, ST_X(coordinates) AS lat, ST_Y(coordinates) AS lng FROM popup_booths WHERE status = 'ACTIVE'")->fetchAll(PDO::FETCH_ASSOC);
}
?>
<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Pesan Layanan & Peta Interaktif - CampusCut & Care</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
    <style>
        body { font-family: 'Plus Jakarta Sans', sans-serif; }
        #map { height: 400px; border-radius: 1rem; z-index: 10; }
    </style>
</head>
<body class="bg-slate-900 text-slate-100 min-h-screen flex flex-col justify-between">

    <header class="bg-slate-900/85 backdrop-blur-md border-b border-slate-800 sticky top-0 z-50">
        <div class="max-w-4xl mx-auto px-6 h-20 flex items-center justify-between">
            <a href="index.php" class="flex items-center space-x-3">
                <div class="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center text-lg shadow-md">✂️</div>
                <span class="font-extrabold text-white">CampusCut <span class="text-indigo-400">& Care</span></span>
            </a>
            <nav class="flex items-center space-x-6 text-sm font-semibold">
                <a href="index.php" class="text-slate-300 hover:text-white transition">Beranda</a>
                <a href="booking.php" class="text-indigo-400 transition">Pesan Layanan</a>
                <a href="orders.php" class="text-slate-300 hover:text-white transition">Manajemen Pesanan</a>
            </nav>
        </div>
    </header>

    <main class="max-w-4xl mx-auto px-6 py-12 w-full flex-grow">
        <div class="bg-slate-800/40 border border-slate-800 rounded-3xl p-8 shadow-2xl">
            <div class="mb-8">
                <h1 class="text-2xl md:text-3xl font-extrabold text-white mb-2">Form Pemesanan & Peta Spasial Live</h1>
                <p class="text-slate-400 text-sm">Geser pin di peta untuk menandai lokasi kos Anda. Sistem akan otomatis mendeteksi booth terdekat dan menghitung biaya transport.</p>
            </div>

            <?php if ($message): ?>
                <div class="mb-6 p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-sm flex justify-between items-center">
                    <div><?php echo $message; ?></div>
                    <a href="orders.php" class="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-xl text-xs font-bold transition ml-4 shrink-0">Kelola Pesanan &rarr;</a>
                </div>
            <?php endif; ?>

            <?php if ($error): ?>
                <div class="mb-6 p-5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm font-semibold">
                    ⚠️ <?php echo htmlspecialchars($error); ?>
                </div>
            <?php endif; ?>

            <form action="booking.php" method="POST" class="space-y-6">
                <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                        <label class="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">Nama Pelanggan</label>
                        <input type="text" name="customer_name" required value="Ahmad Wafa" class="w-full bg-slate-900 border border-slate-700 rounded-2xl px-4 py-3 text-sm focus:outline-none focus:border-indigo-500 text-white font-medium">
                    </div>
                    <div>
                        <label class="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">Nomor WhatsApp</label>
                        <input type="text" name="phone_number" required value="081234567891" class="w-full bg-slate-900 border border-slate-700 rounded-2xl px-4 py-3 text-sm focus:outline-none focus:border-indigo-500 text-white font-medium">
                    </div>
                </div>

                <div>
                    <label class="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-3">Pilih Mode Layanan</label>
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <label class="cursor-pointer">
                            <input type="radio" name="service_type" value="home" checked onchange="toggleServiceMode('home')" class="peer sr-only">
                            <div class="p-5 rounded-2xl border border-slate-700 peer-checked:border-indigo-500 peer-checked:bg-indigo-500/10 transition text-center">
                                <span class="text-2xl block mb-1">🏠</span>
                                <span class="font-bold text-sm text-white block">Home-Service (Ke Kos)</span>
                                <span class="text-xs text-slate-400">Deteksi booth & jarak otomatis</span>
                            </div>
                        </label>
                        <label class="cursor-pointer">
                            <input type="radio" name="service_type" value="booth" onchange="toggleServiceMode('booth')" class="peer sr-only">
                            <div class="p-5 rounded-2xl border border-slate-700 peer-checked:border-indigo-500 peer-checked:bg-indigo-500/10 transition text-center">
                                <span class="text-2xl block mb-1">⛺</span>
                                <span class="font-bold text-sm text-white block">Datang ke Pop-Up Booth</span>
                                <span class="text-xs text-slate-400">Tanpa biaya transport tambahan</span>
                            </div>
                        </label>
                    </div>
                </div>

                <div id="home_service_container" class="space-y-6 p-6 rounded-2xl bg-slate-900/60 border border-slate-800">
                    <div>
                        <label class="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">Label Alamat / Nama Kos</label>
                        <input type="text" name="address_label" id="address_label" placeholder="Contoh: Kos Mahasiswa Dekat Fakultas Ekonomi UBB" class="w-full bg-slate-950 border border-slate-700 rounded-2xl px-4 py-3 text-sm focus:outline-none focus:border-indigo-500 text-white font-medium">
                    </div>

                    <div>
                        <div class="flex justify-between items-center mb-2">
                            <label class="block text-xs font-bold text-slate-300 uppercase tracking-wider">Navigasi Peta Interaktif</label>
                            <span id="nearest_booth_badge" class="text-xs bg-indigo-500/20 text-indigo-300 px-3 py-1 rounded-lg border border-indigo-500/30 font-semibold">📍 Booth Terdekat: Menghitung...</span>
                        </div>
                        <div id="map"></div>
                    </div>

                    <div class="grid grid-cols-2 gap-4">
                        <div>
                            <label class="block text-[11px] font-semibold text-slate-400 mb-1">Latitude Kos</label>
                            <input type="text" id="latitude" name="latitude" readonly class="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-300">
                        </div>
                        <div>
                            <label class="block text-[11px] font-semibold text-slate-400 mb-1">Longitude Kos</label>
                            <input type="text" id="longitude" name="longitude" readonly class="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-300">
                        </div>
                    </div>
                </div>

                <div id="booth_container" class="hidden p-6 rounded-2xl bg-slate-900/60 border border-slate-800">
                    <label class="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">Pilih Pop-Up Booth</label>
                    <select name="booth_id" class="w-full bg-slate-950 border border-slate-700 rounded-2xl px-4 py-3 text-sm focus:outline-none focus:border-indigo-500 text-white font-medium">
                        <?php foreach ($booths as $booth): ?>
                            <option value="<?php echo $booth['booth_id']; ?>"><?php echo htmlspecialchars($booth['booth_name']); ?> — <?php echo htmlspecialchars($booth['location_description']); ?></option>
                        <?php endforeach; ?>
                    </select>
                </div>

                <div>
                    <label class="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">Jadwal Layanan</label>
                    <input type="datetime-local" name="scheduled_time" required class="w-full bg-slate-900 border border-slate-700 rounded-2xl px-4 py-3 text-sm focus:outline-none focus:border-indigo-500 text-white font-medium" value="2026-11-18T10:00">
                </div>

                <div class="p-4 rounded-2xl bg-indigo-950/40 border border-indigo-900/50 flex justify-between items-center">
                    <div>
                        <span class="text-xs text-indigo-300 font-semibold block">Estimasi Total Biaya</span>
                        <span id="price_display" class="text-lg font-bold text-white">Rp 37.000 <span class="text-xs font-normal text-indigo-400" id="fee_detail">(Layanan + Transport)</span></span>
                    </div>
                    <button type="submit" class="bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-3.5 px-8 rounded-2xl shadow-lg transition text-sm">
                        Konfirmasi & Pesan
                    </button>
                </div>
            </form>
        </div>
    </main>

    <footer class="bg-slate-950 border-t border-slate-800 py-8 text-center text-xs text-slate-500">
        &copy; 2026 CampusCut & Care &bull; Geospatial Web App
    </footer>

    <!-- Leaflet JS & Script Kalkulasi Jarak Otomatis -->
    <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
    <script>
        // Data Booth dari Database PHP ke JavaScript
        var boothsData = <?php echo json_encode($booths); ?>;

        var map = L.map('map').setView([-2.0865, 106.1042], 14);

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap contributors'
        }).addTo(map);

        // Tambahkan Marker untuk setiap Pop-Up Booth aktif di peta (warna hijau/ungu)
        boothsData.forEach(function(booth) {
            L.marker([booth.lat, booth.lng], {
                icon: L.divIcon({
                    className: 'custom-booth-icon',
                    html: '<div style="background:#8b5cf6; color:white; padding:4px 8px; border-radius:8px; font-size:11px; font-weight:bold; white-space:nowrap; border:2px solid white; box-shadow:0 2px 5px rgba(0,0,0,0.3);">⛺ ' + booth.booth_name + '</div>',
                    iconSize: [120, 30]
                })
            }).addTo(map).bindPopup("<b>" + booth.booth_name + "</b><br>" + booth.location_description);
        });

        // Marker posisi kos customer (bisa digeser)
        var customerMarker = L.marker([-2.0865, 106.1042], {draggable: true}).addTo(map);
        customerMarker.bindPopup("<b>Lokasi Kos Anda</b><br>Geser pin ini ke lokasi kos Anda.").openPopup();

        // Garis rute interaktif antara kos dan booth terdekat
        var routeLine = L.polyline([], {color: '#6366f1', weight: 3, dashArray: '5, 5'}).addTo(map);

        function updateCustomerLocation(lat, lng) {
            document.getElementById('latitude').value = lat.toFixed(6);
            document.getElementById('longitude').value = lng.toFixed(6);

            // Cari booth terdekat menggunakan Haversine Formula di JavaScript
            let nearestBooth = null;
            let minDistance = Infinity;

            boothsData.forEach(function(booth) {
                let dist = calculateDistance(lat, lng, parseFloat(booth.lat), parseFloat(booth.lng));
                if (dist < minDistance) {
                    minDistance = dist;
                    nearestBooth = booth;
                }
            });

            if (nearestBooth) {
                let distKm = minDistance.toFixed(2);
                document.getElementById('nearest_booth_badge').innerHTML = "📍 Booth Terdekat: " + nearestBooth.booth_name + " (" + distKm + " km)";
                
                // Update garis rute di peta
                routeLine.setLatLngs([
                    [lat, lng],
                    [parseFloat(nearestBooth.lat), parseFloat(nearestBooth.lng)]
                ]);

                // Hitung estimasi harga otomatis (Basis Rp 35.000 + Rp 2.000 per KM, min Rp 2.000)
                let transportFee = Math.max(2000, distKm * 2000);
                let totalPrice = 35000 + transportFee;
                
                document.getElementById('price_display').innerHTML = "Rp " + totalPrice.toLocaleString('id-ID') + 
                    ' <span class="text-xs font-normal text-indigo-400">(Biaya Transport: Rp ' + transportFee.toLocaleString('id-ID') + ' / ' + distKm + ' km)</span>';
            }
        }

        // Formula Haversine untuk menghitung jarak GPS riil (KM)
        function calculateDistance(lat1, lon1, lat2, lon2) {
            var R = 6371; // Radius bumi dalam KM
            var dLat = deg2rad(lat2 - lat1);
            var dLon = deg2rad(lon2 - lon1);
            var a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                    Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) * 
                    Math.sin(dLon/2) * Math.sin(dLon/2);
            var c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
            return R * c;
        }

        function deg2rad(deg) {
            return deg * (Math.PI/180);
        }

        // Event listener saat marker digeser atau peta diklik
        customerMarker.on('dragend', function(e) {
            var pos = customerMarker.getLatLng();
            updateCustomerLocation(pos.lat, pos.lng);
        });

        map.on('click', function(e) {
            customerMarker.setLatLng(e.latlng);
            updateCustomerLocation(e.latlng.lat, e.latlng.lng);
        });

        // Jalankan saat pertama kali load
        updateCustomerLocation(-2.0865, 106.1042);

        function toggleServiceMode(mode) {
            document.getElementById('home_service_container').classList.toggle('hidden', mode !== 'home');
            document.getElementById('booth_container').classList.toggle('hidden', mode !== 'booth');
            if(mode === 'home') {
                setTimeout(() => { map.invalidateSize(); }, 200);
            }
        }
    </script>
</body>
</html>