package com.example.data.local

import com.example.domain.OrderStatus
import com.example.domain.ServiceMode
import kotlinx.coroutines.flow.Flow

class OrderRepository(private val orderDao: OrderDao) {

    val allOrders: Flow<List<OrderEntity>> = orderDao.getAllOrders()

    suspend fun ensureSeedData() {
        if (orderDao.getOrderCount() > 0) return
        val now = System.currentTimeMillis()
        val hour = 3_600_000L
        val seeds = listOf(
            OrderEntity(
                orderCode = "CC-2604",
                customerName = "Rizky Pratama",
                customerPhone = "081271884501",
                serviceName = "Campus Cut & Styling",
                mode = ServiceMode.HOME_SERVICE.name,
                boothId = "booth_ubb",
                boothName = "Booth Utama Kampus UBB Balunijuk",
                customerLat = -2.0828,
                customerLon = 106.1016,
                addressNote = "Kos Melati Gang Kampus UBB Blok B2",
                distanceKm = 0.50,
                basePrice = 35_000L,
                deliveryFee = 2_000L,
                totalPrice = 37_000L,
                status = OrderStatus.PENDING.name,
                createdAtMillis = now - 1 * hour
            ),
            OrderEntity(
                orderCode = "CC-2603",
                customerName = "Nadia Putri",
                customerPhone = "085268903312",
                serviceName = "Salon Hair Spa & Care",
                mode = ServiceMode.HOME_SERVICE.name,
                boothId = "booth_pkp",
                boothName = "Booth Alun-Alun Taman Merdeka",
                customerLat = -2.1412,
                customerLon = 106.1258,
                addressNote = "Kos Anggrek Jl. Depati Hamzah, Bukit Intan",
                distanceKm = 1.89,
                basePrice = 55_000L,
                deliveryFee = 3_780L,
                totalPrice = 58_780L,
                status = OrderStatus.PAID.name,
                createdAtMillis = now - 4 * hour
            ),
            OrderEntity(
                orderCode = "CC-2602",
                customerName = "Fajar Maulana",
                customerPhone = "081373440918",
                serviceName = "Cut + Wash & Massage",
                mode = ServiceMode.BOOTH_VISIT.name,
                boothId = "booth_ubb",
                boothName = "Booth Utama Kampus UBB Balunijuk",
                customerLat = -2.0865,
                customerLon = 106.1042,
                addressNote = "Datang langsung ke Booth UBB Balunijuk",
                distanceKm = 0.0,
                basePrice = 45_000L,
                deliveryFee = 0L,
                totalPrice = 45_000L,
                status = OrderStatus.PAID.name,
                createdAtMillis = now - 8 * hour
            ),
            OrderEntity(
                orderCode = "CC-2601",
                customerName = "Dimas Alfarizi",
                customerPhone = "082188219044",
                serviceName = "Campus Cut & Styling",
                mode = ServiceMode.HOME_SERVICE.name,
                boothId = "booth_pkp",
                boothName = "Booth Alun-Alun Taman Merdeka",
                customerLat = -2.1112,
                customerLon = 106.1118,
                addressNote = "Perumahan Selindung Baru No. 14",
                distanceKm = 2.00,
                basePrice = 35_000L,
                deliveryFee = 4_000L,
                totalPrice = 39_000L,
                status = OrderStatus.CANCELLED.name,
                createdAtMillis = now - 18 * hour
            )
        )
        orderDao.insertAll(seeds)
    }

    suspend fun createOrder(order: OrderEntity): Long {
        return orderDao.insertOrder(order)
    }

    suspend fun markAsPaid(orderId: Int) {
        orderDao.updateOrderStatus(orderId, OrderStatus.PAID.name)
    }

    suspend fun markAsCancelled(orderId: Int) {
        orderDao.updateOrderStatus(orderId, OrderStatus.CANCELLED.name)
    }
}
