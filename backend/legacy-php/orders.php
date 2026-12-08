<?php
require_once __DIR__ . '/config/database.php';

if (isset($_GET['action']) && isset($_GET['id'])) {
    $id = intval($_GET['id']);
    $status = $_GET['action'] === 'pay' ? 'PAID' : 'CANCELLED';
    $stmt = $pdo->prepare("UPDATE booking_sessions SET payment_status = ? WHERE session_id = ?");
    $stmt->execute([$status, $id]);
    header("Location: orders.php");
    exit;
}

$sql = "
SELECT 
    bs.session_id,
    u.full_name AS customer_name,
    u.phone_number,
    s.full_name AS stylist_name,
    cl.address_label,
    sz.zone_name,
    pb.booth_name,
    bs.scheduled_time,
    bs.total_amount,
    bs.payment_status,
    ROUND(ST_Distance_Sphere(
        cl.coordinates, 
        (SELECT coordinates FROM popup_booths WHERE booth_id = 1)
    ) / 1000, 2) AS distance_km
FROM booking_sessions bs
JOIN users u ON bs.customer_id = u.user_id
JOIN users s ON bs.stylist_id = s.user_id
LEFT JOIN customer_locations cl ON bs.location_id = cl.location_id
LEFT JOIN service_zones sz ON cl.zone_id = sz.zone_id
LEFT JOIN popup_booths pb ON bs.booth_id = pb.booth_id
ORDER BY bs.session_id DESC
";

$orders = $pdo->query($sql)->fetchAll(PDO::FETCH_ASSOC);
$total_revenue = $pdo->query("SELECT COALESCE(SUM(total_amount), 0) FROM booking_sessions WHERE payment_status = 'PAID'")->fetchColumn();
?>

<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Manajemen Pesanan - CampusCut & Care</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <style>body { font-family: 'Plus Jakarta Sans', sans-serif; }</style>
</head>
<body class="bg-slate-900 text-slate-100 min-h-screen flex flex-col justify-between selection:bg-indigo-500 selection:text-white">

    <!-- Navbar -->
    <header class="bg-slate-900/85 backdrop-blur-md border-b border-slate-800 sticky top-0 z-50">
        <div class="max-w-6xl mx-auto px-6 h-20 flex items-center justify-between">
            <a href="index.php" class="flex items-center space-x-3">
                <div class="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center text-lg shadow-md">✂️</div>
                <span class="font-extrabold text-white">CampusCut <span class="text-indigo-400">& Care</span></span>
            </a>
            <nav class="flex items-center space-x-6 text-sm font-semibold">
                <a href="index.php" class="text-slate-300 hover:text-white transition">Beranda</a>
                <a href="booking.php" class="text-slate-300 hover:text-white transition">Pesan Layanan</a>
                <a href="orders.php" class="text-indigo-400 transition">Manajemen Pesanan</a>
            </nav>
        </div>
    </header>

    <!-- Main Content -->
    <main class="max-w-6xl mx-auto px-6 py-12 w-full flex-grow">
        
        <div class="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4">
            <div>
                <h1 class="text-2xl md:text-3xl font-extrabold text-white mb-1">Manajemen Transaksi</h1>
                <p class="text-slate-400 text-sm">Daftar pesanan masuk lengkap dengan jarak spasial dan status pembayaran.</p>
            </div>
            <div class="bg-slate-800/60 border border-slate-700 px-6 py-4 rounded-2xl flex items-center space-x-4">
                <div>
                    <span class="text-xs text-slate-400 block font-semibold uppercase">Total Pendapatan Lunas</span>
                    <span class="text-xl font-extrabold text-emerald-400">Rp <?php echo number_format($total_revenue, 0, ',', '.'); ?></span>
                </div>
            </div>
        </div>

        <div class="bg-slate-800/40 border border-slate-800 rounded-3xl overflow-hidden shadow-2xl">
            <div class="overflow-x-auto">
                <table class="w-full text-left border-collapse">
                    <thead>
                        <tr class="bg-slate-900/60 border-b border-slate-800 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                            <th class="py-4 px-6">ID & Pelanggan</th>
                            <th class="py-4 px-6">Lokasi Layanan</th>
                            <th class="py-4 px-6">Jarak Spasial</th>
                            <th class="py-4 px-6">Jadwal</th>
                            <th class="py-4 px-6">Total Biaya</th>
                            <th class="py-4 px-6">Status</th>
                            <th class="py-4 px-6 text-right">Aksi</th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-800/60 text-sm">
                        <?php if (empty($orders)): ?>
                        <tr>
                            <td colspan="7" class="py-8 text-center text-slate-500">Belum ada data pesanan masuk.</td>
                        </tr>
                        <?php else: ?>
                            <?php foreach ($orders as $order): ?>
                            <tr class="hover:bg-slate-800/30 transition">
                                <td class="py-4 px-6">
                                    <span class="font-extrabold text-white block">#<?php echo $order['session_id']; ?> <?php echo htmlspecialchars($order['customer_name']); ?></span>
                                    <span class="text-xs text-slate-400"><?php echo htmlspecialchars($order['phone_number']); ?></span>
                                </td>
                                <td class="py-4 px-6">
                                    <?php if ($order['address_label']): ?>
                                        <span class="inline-block text-[10px] font-bold bg-indigo-500/20 text-indigo-300 px-2 py-0.5 rounded-md mb-1 border border-indigo-500/30">🏠 Home-Service</span>
                                        <span class="block font-medium text-slate-200 text-xs"><?php echo htmlspecialchars($order['address_label']); ?></span>
                                    <?php else: ?>
                                        <span class="inline-block text-[10px] font-bold bg-violet-500/20 text-violet-300 px-2 py-0.5 rounded-md mb-1 border border-violet-500/30">⛺ Pop-Up Booth</span>
                                        <span class="block font-medium text-slate-200 text-xs"><?php echo htmlspecialchars($order['booth_name']); ?></span>
                                    <?php endif; ?>
                                </td>
                                <td class="py-4 px-6">
                                    <?php if ($order['distance_km'] !== null): ?>
                                        <span class="font-mono text-xs bg-slate-900 border border-slate-700 text-indigo-300 px-3 py-1 rounded-xl">
                                            <?php echo $order['distance_km']; ?> km
                                        </span>
                                    <?php else: ?>
                                        <span class="text-xs text-slate-500">Di Booth</span>
                                    <?php endif; ?>
                                </td>
                                <td class="py-4 px-6 text-xs text-slate-300">
                                    <?php echo date('d M Y, H:i', strtotime($order['scheduled_time'])); ?>
                                </td>
                                <td class="py-4 px-6 font-bold text-white">
                                    Rp <?php echo number_format($order['total_amount'], 0, ',', '.'); ?>
                                </td>
                                <td class="py-4 px-6">
                                    <?php if ($order['payment_status'] === 'PAID'): ?>
                                        <span class="text-[10px] font-extrabold bg-emerald-500/20 text-emerald-400 px-2.5 py-1 rounded-lg border border-emerald-500/30">PAID</span>
                                    <?php elseif ($order['payment_status'] === 'PENDING'): ?>
                                        <span class="text-[10px] font-extrabold bg-amber-500/20 text-amber-400 px-2.5 py-1 rounded-lg border border-amber-500/30">PENDING</span>
                                    <?php else: ?>
                                        <span class="text-[10px] font-extrabold bg-rose-500/20 text-rose-400 px-2.5 py-1 rounded-lg border border-rose-500/30">CANCELLED</span>
                                    <?php endif; ?>
                                </td>
                                <td class="py-4 px-6 text-right space-x-2">
                                    <?php if ($order['payment_status'] === 'PENDING'): ?>
                                        <a href="orders.php?action=pay&id=<?php echo $order['session_id']; ?>" class="inline-block bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-3 py-1.5 rounded-xl transition shadow">Lunasi</a>
                                        <a href="orders.php?action=cancel&id=<?php echo $order['session_id']; ?>" class="inline-block bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 text-xs font-semibold px-3 py-1.5 rounded-xl transition border border-rose-500/20">Batal</a>
                                    <?php else: ?>
                                        <span class="text-xs text-slate-500">Selesai</span>
                                    <?php endif; ?>
                                </td>
                            </tr>
                            <?php endforeach; ?>
                        <?php endif; ?>
                    </tbody>
                </table>
            </div>
        </div>
    </main>

    <footer class="bg-slate-950 border-t border-slate-800 py-8 text-center text-xs text-slate-500">
        &copy; 2026 CampusCut & Care &bull; Geospatial Web App
    </footer>
</body>
</html>