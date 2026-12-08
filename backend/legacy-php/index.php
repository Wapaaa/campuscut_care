<?php
require_once __DIR__ . '/config/database.php';

$booths = $pdo->query("SELECT *, ST_X(coordinates) AS lat, ST_Y(coordinates) AS lng FROM popup_booths WHERE status = 'ACTIVE'")->fetchAll(PDO::FETCH_ASSOC);
$zones = $pdo->query("SELECT * FROM service_zones")->fetchAll(PDO::FETCH_ASSOC);

$stmt_orders = $pdo->query("SELECT COUNT(*) FROM booking_sessions");
$total_orders = $stmt_orders->fetchColumn();

$stmt_rev = $pdo->query("SELECT COALESCE(SUM(total_amount), 0) FROM booking_sessions WHERE payment_status = 'PAID'");
$total_revenue = $stmt_rev->fetchColumn();
?>
<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>CampusCut & Care - Salon On-Demand & Spasial</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <style>body { font-family: 'Plus Jakarta Sans', sans-serif; }</style>
</head>
<body class="bg-slate-900 text-slate-100 min-h-screen flex flex-col justify-between">

    <!-- Navbar -->
    <header class="bg-slate-900/80 backdrop-blur-md border-b border-slate-800 sticky top-0 z-50">
        <div class="max-w-6xl mx-auto px-6 h-20 flex items-center justify-between">
            <a href="index.php" class="flex items-center space-x-3">
                <div class="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center text-xl shadow-lg">✂️</div>
                <div>
                    <span class="font-extrabold text-lg text-white block">CampusCut & Care</span>
                    <span class="text-[10px] uppercase font-semibold text-slate-400 block">Spatial On-Demand Salon</span>
                </div>
            </a>
            <nav class="flex items-center space-x-8 text-sm font-semibold">
                <a href="index.php" class="text-indigo-400">Beranda</a>
                <a href="booking.php" class="text-slate-300 hover:text-white">Pesan Layanan</a>
                <a href="orders.php" class="text-slate-300 hover:text-white">Manajemen Pesanan (<?php echo $total_orders; ?>)</a>
            </nav>
        </div>
    </header>

    <!-- Main Content -->
    <main class="max-w-6xl mx-auto px-6 py-12 w-full flex-grow">
        
        <!-- Hero Section -->
        <div class="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-950 via-slate-900 to-slate-900 border border-slate-800 p-8 md:p-12 mb-12 shadow-2xl">
            <div class="max-w-2xl">
                <span class="inline-block px-3.5 py-1.5 rounded-full text-xs font-bold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 mb-6">
                    Wilayah Operasional: UBB Balun Ijuk & Pangkalpinang
                </span>
                <h1 class="text-4xl md:text-5xl font-extrabold text-white mb-6 leading-tight">
                    Salon On-Demand Berbasis Spasial di UBB & Pangkalpinang
                </h1>
                <p class="text-slate-400 text-base mb-8 leading-relaxed">
                    Nikmati layanan cukur rambut langsung ke kos dengan tarif transport dihitung otomatis berdasarkan jarak riil spasial.
                </p>
                <div class="flex flex-wrap gap-4">
                    <a href="booking.php" class="bg-indigo-600 hover:bg-indigo-500 text-white font-bold px-8 py-4 rounded-2xl shadow-lg transition">Buat Pesanan Sekarang</a>
                    <a href="orders.php" class="bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold px-6 py-4 rounded-2xl border border-slate-700 transition">Lihat Riwayat</a>
                </div>
            </div>
        </div>

        <!-- Statistik -->
        <div class="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
            <div class="bg-slate-800/50 border border-slate-800 rounded-2xl p-6">
                <span class="text-slate-400 text-xs font-semibold uppercase block mb-1">Total Transaksi</span>
                <span class="text-3xl font-extrabold text-white"><?php echo $total_orders; ?> Pesanan</span>
            </div>
            <div class="bg-slate-800/50 border border-slate-800 rounded-2xl p-6">
                <span class="text-slate-400 text-xs font-semibold uppercase block mb-1">Pendapatan Lunas</span>
                <span class="text-3xl font-extrabold text-emerald-400">Rp <?php echo number_format($total_revenue, 0, ',', '.'); ?></span>
            </div>
            <div class="bg-slate-800/50 border border-slate-800 rounded-2xl p-6">
                <span class="text-slate-400 text-xs font-semibold uppercase block mb-1">Teknologi Basis Data</span>
                <span class="text-lg font-bold text-indigo-400">MySQL 8 Spatial (SRID 4326)</span>
            </div>
        </div>

        <!-- Grid Info -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div class="bg-slate-800/40 border border-slate-800 rounded-3xl p-8">
                <h2 class="font-bold text-white text-lg mb-6">📍 Zona Wilayah Layanan</h2>
                <div class="space-y-4">
                    <?php foreach ($zones as $zone): ?>
                    <div class="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 flex justify-between items-center">
                        <div>
                            <span class="font-bold text-slate-200 block mb-1"><?php echo htmlspecialchars($zone['zone_name']); ?></span>
                        </div>
                        <span class="text-xs font-bold px-3 py-1.5 rounded-xl border <?php echo $zone['extra_transport_fee'] == 0 ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-amber-500/10 text-amber-400 border-amber-500/20'; ?>">
                            <?php echo $zone['extra_transport_fee'] == 0 ? 'Utama' : '+ Rp ' . number_format($zone['extra_transport_fee'], 0, ',', '.'); ?>
                        </span>
                    </div>
                    <?php endforeach; ?>
                </div>
            </div>

            <div class="bg-slate-800/40 border border-slate-800 rounded-3xl p-8">
                <h2 class="font-bold text-white text-lg mb-6">⛺ Pop-Up Booth Aktif</h2>
                <div class="space-y-4">
                    <?php foreach ($booths as $booth): ?>
                    <div class="bg-slate-900/60 border border-slate-800 rounded-2xl p-5">
                        <span class="font-bold text-slate-200 block mb-1"><?php echo htmlspecialchars($booth['booth_name']); ?></span>
                        <p class="text-xs text-slate-400 mb-2"><?php echo htmlspecialchars($booth['location_description']); ?></p>
                        <span class="text-[11px] font-mono text-slate-400 bg-slate-950 px-3 py-1 rounded-xl border border-slate-800 inline-block">
                            Lat/Lng: <?php echo round($booth['lat'], 4); ?>, <?php echo round($booth['lng'], 4); ?>
                        </span>
                    </div>
                    <?php endforeach; ?>
                </div>
            </div>
        </div>
    </main>

    <footer class="bg-slate-950 border-t border-slate-800 py-8 text-center text-xs text-slate-500">
        &copy; 2026 CampusCut & Care &bull; Geospatial Web App
    </footer>
</body>
</html>