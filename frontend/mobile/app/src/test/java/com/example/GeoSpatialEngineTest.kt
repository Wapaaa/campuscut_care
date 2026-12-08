package com.example

import com.example.domain.GeoPoint
import com.example.domain.GeoSpatialEngine
import com.example.domain.ServiceMode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GeoSpatialEngineTest {

    @Test
    fun haversineBetweenUbbAndTamanMerdekaIsAccurate() {
        val ubb = GeoSpatialEngine.activeBooths.first { it.id == "booth_ubb" }.location
        val pkp = GeoSpatialEngine.activeBooths.first { it.id == "booth_pkp" }.location
        val distKm = GeoSpatialEngine.haversineKm(ubb, pkp)
        assertTrue("Expected distance ~4.86 km, got $distKm", distKm in 4.6..5.1)
    }

    @Test
    fun serviceZoneValidationHandlesInsideAndOutsidePoints() {
        val kosUbb = GeoPoint(-2.0828, 106.1016)
        val tamanMerdeka = GeoPoint(-2.1291, 106.1139)
        val sungailiatOutside = GeoPoint(-1.8560, 106.1180)
        val jakartaOutside = GeoPoint(-6.2000, 106.8167)

        assertTrue(GeoSpatialEngine.isInsideServiceZone(kosUbb))
        assertTrue(GeoSpatialEngine.isInsideServiceZone(tamanMerdeka))
        assertFalse(GeoSpatialEngine.isInsideServiceZone(sungailiatOutside))
        assertFalse(GeoSpatialEngine.isInsideServiceZone(jakartaOutside))
    }

    @Test
    fun tariffCalculationEnforcesMinimumDeliveryAndBoothZeroDelivery() {
        // Very close to Booth UBB (~0.5 km -> raw 1000 Rp -> clamped to min Rp 2.000)
        val nearUbb = GeoPoint(-2.0828, 106.1016)
        val homeTariff = GeoSpatialEngine.calculateTariff(
            mode = ServiceMode.HOME_SERVICE,
            basePrice = 35_000L,
            customerPoint = nearUbb
        )
        assertEquals("booth_ubb", homeTariff.nearestBooth.id)
        assertEquals(2_000L, homeTariff.deliveryFee)
        assertEquals(37_000L, homeTariff.totalPrice)

        // Booth visit has zero delivery fee
        val boothTariff = GeoSpatialEngine.calculateTariff(
            mode = ServiceMode.BOOTH_VISIT,
            basePrice = 35_000L,
            customerPoint = nearUbb,
            selectedBoothId = "booth_pkp"
        )
        assertEquals("booth_pkp", boothTariff.nearestBooth.id)
        assertEquals(0L, boothTariff.deliveryFee)
        assertEquals(35_000L, boothTariff.totalPrice)
    }
}
