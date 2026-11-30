package com.example.domain

import androidx.annotation.DrawableRes
import com.example.R
import java.text.NumberFormat
import java.util.Locale
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.roundToLong
import kotlin.math.sin
import kotlin.math.sqrt

data class GeoPoint(
    val lat: Double,
    val lon: Double
)

enum class ServiceMode(val label: String, val shortLabel: String) {
    HOME_SERVICE("Home-Service (Ke Kos)", "Home-Service"),
    BOOTH_VISIT("Datang ke Pop-Up Booth", "Pop-Up Booth")
}

enum class OrderStatus(val label: String) {
    PENDING("PENDING"),
    PAID("PAID"),
    CANCELLED("CANCELLED")
}

data class PopUpBooth(
    val id: String,
    val name: String,
    val shortName: String,
    val location: GeoPoint,
    val address: String,
    val operatingHours: String,
    val activeStylists: Int,
    val coverageRadiusKm: Double,
    @DrawableRes val imageRes: Int
)

data class ServiceCatalogItem(
    val id: String,
    val name: String,
    val description: String,
    val durationMinutes: Int,
    val basePrice: Long,
    val badge: String
)

data class ServiceLandmark(
    val name: String,
    val area: String,
    val point: GeoPoint
)

data class TariffBreakdown(
    val basePrice: Long,
    val deliveryFee: Long,
    val totalPrice: Long,
    val distanceKm: Double,
    val nearestBooth: PopUpBooth
)

object GeoSpatialEngine {

    private const val EARTH_RADIUS_KM = 6371.0
    const val DELIVERY_RATE_PER_KM = 2000L
    const val MIN_DELIVERY_FEE = 2000L

    val activeBooths: List<PopUpBooth> = listOf(
        PopUpBooth(
            id = "booth_ubb",
            name = "Booth Utama Kampus UBB Balunijuk",
            shortName = "Booth UBB",
            location = GeoPoint(lat = -2.0865, lon = 106.1042),
            address = "Jl. Kampus Terpadu UBB, Balunijuk, Kec. Merawang, Kab. Bangka",
            operatingHours = "09.00 - 21.00 WIB",
            activeStylists = 3,
            coverageRadiusKm = 4.5,
            imageRes = R.drawable.img_booth_ubb
        ),
        PopUpBooth(
            id = "booth_pkp",
            name = "Booth Alun-Alun Taman Merdeka",
            shortName = "Taman Merdeka",
            location = GeoPoint(lat = -2.1291, lon = 106.1139),
            address = "Kawasan Alun-Alun Taman Merdeka, Kec. Taman Sari, Kota Pangkalpinang",
            operatingHours = "10.00 - 22.00 WIB",
            activeStylists = 4,
            coverageRadiusKm = 5.0,
            imageRes = R.drawable.img_booth_pkp
        )
    )

    /**
     * Polygon batas area layanan resmi CampusCut & Care:
     * Mencakup wilayah Balunijuk (Kampus UBB & kawasan kos), koridor Merawang - Selindung,
     * hingga pusat Kota Pangkalpinang (Taman Merdeka, Gabek, Bukit Intan, Gerunggang, Rangkui).
     */
    val serviceZonePolygon: List<GeoPoint> = listOf(
        GeoPoint(-2.0670, 106.0880), // Utara Balunijuk Barat
        GeoPoint(-2.0670, 106.1220), // Utara Balunijuk Timur
        GeoPoint(-2.0920, 106.1320), // Timur Merawang / Baturusa
        GeoPoint(-2.1160, 106.1410), // Timur Gabek / Pasir Padi Barat
        GeoPoint(-2.1480, 106.1420), // Tenggara Bukit Intan
        GeoPoint(-2.1560, 106.1140), // Selatan Rangkui / Air Itam
        GeoPoint(-2.1460, 106.0850), // Barat Daya Gerunggang
        GeoPoint(-2.1140, 106.0830), // Barat Selindung / Kacang Pedang
        GeoPoint(-2.0880, 106.0820)  // Barat Kampus UBB
    )

    val presetLandmarks: List<ServiceLandmark> = listOf(
        ServiceLandmark("Kos Gang Kampus UBB", "Balunijuk", GeoPoint(-2.0828, 106.1016)),
        ServiceLandmark("Asrama Mahasiswa UBB", "Balunijuk", GeoPoint(-2.0889, 106.1078)),
        ServiceLandmark("Perumahan Selindung Baru", "Gabek", GeoPoint(-2.1112, 106.1118)),
        ServiceLandmark("Kos Sekitar Taman Merdeka", "Pangkalpinang", GeoPoint(-2.1268, 106.1164)),
        ServiceLandmark("Kawasan Bukit Intan", "Pangkalpinang", GeoPoint(-2.1412, 106.1258))
    )

    val serviceCatalog: List<ServiceCatalogItem> = listOf(
        ServiceCatalogItem(
            id = "svc_reguler",
            name = "Campus Cut & Styling",
            description = "Cukur presisi (fade/undercut/classic) + konsultasi gaya & tonic.",
            durationMinutes = 35,
            basePrice = 35_000L,
            badge = "Terlaris"
        ),
        ServiceCatalogItem(
            id = "svc_wash_cut",
            name = "Cut + Wash & Massage",
            description = "Potong rambut lengkap, keramas dingin, pijat kepala & styling pomade.",
            durationMinutes = 45,
            basePrice = 45_000L,
            badge = "Rekomendasi"
        ),
        ServiceCatalogItem(
            id = "svc_beard",
            name = "Beard Trim & Grooming",
            description = "Rapikan kumis & jenggot, detailing razor, dan handuk hangat.",
            durationMinutes = 25,
            basePrice = 25_000L,
            badge = "Ekspres"
        ),
        ServiceCatalogItem(
            id = "svc_care",
            name = "Salon Hair Spa & Care",
            description = "Perawatan creambath/hair mask nutrisi rambut anti-rontok & vitamin.",
            durationMinutes = 50,
            basePrice = 55_000L,
            badge = "Perawatan"
        )
    )

    fun haversineKm(a: GeoPoint, b: GeoPoint): Double {
        val dLat = Math.toRadians(b.lat - a.lat)
        val dLon = Math.toRadians(b.lon - a.lon)
        val lat1 = Math.toRadians(a.lat)
        val lat2 = Math.toRadians(b.lat)

        val sinLat = sin(dLat / 2.0)
        val sinLon = sin(dLon / 2.0)
        val h = sinLat * sinLat + cos(lat1) * cos(lat2) * sinLon * sinLon
        val c = 2.0 * atan2(sqrt(h), sqrt(1.0 - h))
        return EARTH_RADIUS_KM * c
    }

    /**
     * Ray-casting algorithm equivalent to MySQL ST_Contains(zone_polygon, point).
     */
    fun isInsideServiceZone(point: GeoPoint, polygon: List<GeoPoint> = serviceZonePolygon): Boolean {
        var inside = false
        var j = polygon.lastIndex
        for (i in polygon.indices) {
            val xi = polygon[i].lon
            val yi = polygon[i].lat
            val xj = polygon[j].lon
            val yj = polygon[j].lat

            val intersects = ((yi > point.lat) != (yj > point.lat)) &&
                (point.lon < (xj - xi) * (point.lat - yi) / ((yj - yi) + 1e-12) + xi)
            if (intersects) inside = !inside
            j = i
        }
        return inside
    }

    fun findNearestBooth(point: GeoPoint): Pair<PopUpBooth, Double> {
        var nearest = activeBooths.first()
        var minDist = haversineKm(point, nearest.location)
        for (i in 1 until activeBooths.size) {
            val booth = activeBooths[i]
            val dist = haversineKm(point, booth.location)
            if (dist < minDist) {
                minDist = dist
                nearest = booth
            }
        }
        return nearest to minDist
    }

    fun calculateTariff(
        mode: ServiceMode,
        basePrice: Long,
        customerPoint: GeoPoint,
        selectedBoothId: String? = null
    ): TariffBreakdown {
        return when (mode) {
            ServiceMode.HOME_SERVICE -> {
                val (nearest, distKm) = findNearestBooth(customerPoint)
                val computedDelivery = (distKm * DELIVERY_RATE_PER_KM).roundToLong()
                val deliveryFee = max(MIN_DELIVERY_FEE, computedDelivery)
                TariffBreakdown(
                    basePrice = basePrice,
                    deliveryFee = deliveryFee,
                    totalPrice = basePrice + deliveryFee,
                    distanceKm = distKm,
                    nearestBooth = nearest
                )
            }
            ServiceMode.BOOTH_VISIT -> {
                val chosenBooth = activeBooths.firstOrNull { it.id == selectedBoothId }
                    ?: activeBooths.first()
                TariffBreakdown(
                    basePrice = basePrice,
                    deliveryFee = 0L,
                    totalPrice = basePrice,
                    distanceKm = 0.0,
                    nearestBooth = chosenBooth
                )
            }
        }
    }

    fun formatRupiah(amount: Long): String {
        val formatter = NumberFormat.getNumberInstance(Locale("id", "ID"))
        return "Rp ${formatter.format(amount)}"
    }

    fun formatDistanceKm(km: Double): String {
        return String.format(Locale.US, "%.2f km", km)
    }

    fun formatCoord(point: GeoPoint): String {
        return String.format(Locale.US, "%.4f, %.4f", point.lat, point.lon)
    }
}
