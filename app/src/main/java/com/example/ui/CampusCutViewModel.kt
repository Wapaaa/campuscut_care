package com.example.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.local.CampusCutDatabase
import com.example.data.local.OrderEntity
import com.example.data.local.OrderRepository
import com.example.domain.GeoPoint
import com.example.domain.GeoSpatialEngine
import com.example.domain.OrderStatus
import com.example.domain.PopUpBooth
import com.example.domain.ServiceCatalogItem
import com.example.domain.ServiceMode
import com.example.domain.TariffBreakdown
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class AppTab(val label: String) {
    HOME("Beranda"),
    BOOKING("Pesan"),
    ORDERS("Pesanan")
}

data class DashboardStats(
    val totalOrders: Int = 0,
    val paidOrders: Int = 0,
    val pendingOrders: Int = 0,
    val cancelledOrders: Int = 0,
    val paidRevenue: Long = 0L,
    val pendingRevenue: Long = 0L,
    val averageDistanceKm: Double = 0.0
)

data class BookingFormState(
    val mode: ServiceMode = ServiceMode.HOME_SERVICE,
    val customerPin: GeoPoint = GeoPoint(lat = -2.0828, lon = 106.1016), // Kos Gang Kampus UBB
    val selectedBoothId: String = "booth_ubb",
    val selectedService: ServiceCatalogItem = GeoSpatialEngine.serviceCatalog.first(),
    val customerName: String = "",
    val customerPhone: String = "",
    val addressNote: String = "Kos Gang Kampus UBB, Balunijuk",
    val isSubmitting: Boolean = false
) {
    val isInsideZone: Boolean
        get() = mode == ServiceMode.BOOTH_VISIT || GeoSpatialEngine.isInsideServiceZone(customerPin)

    val tariff: TariffBreakdown
        get() = GeoSpatialEngine.calculateTariff(
            mode = mode,
            basePrice = selectedService.basePrice,
            customerPoint = customerPin,
            selectedBoothId = selectedBoothId
        )
}

enum class OrderFilter(val label: String) {
    ALL("Semua"),
    PENDING("PENDING"),
    PAID("PAID"),
    CANCELLED("CANCELLED")
}

data class CampusCutUiState(
    val currentTab: AppTab = AppTab.HOME,
    val showBackendSheet: Boolean = false,
    val orders: List<OrderEntity> = emptyList(),
    val stats: DashboardStats = DashboardStats(),
    val booking: BookingFormState = BookingFormState(),
    val orderFilter: OrderFilter = OrderFilter.ALL,
    val orderSearchQuery: String = "",
    val mapCameraCenter: GeoPoint = GeoPoint(-2.1045, 106.1088),
    val mapZoom: Double = 13.0,
    val snackbarMessage: String? = null
)

class CampusCutViewModel(application: Application) : AndroidViewModel(application) {

    private val repository: OrderRepository

    init {
        val dao = CampusCutDatabase.getInstance(application).orderDao()
        repository = OrderRepository(dao)
        viewModelScope.launch {
            repository.ensureSeedData()
        }
    }

    private val _uiState = MutableStateFlow(CampusCutUiState())

    val uiState: StateFlow<CampusCutUiState> = combine(
        _uiState,
        repository.allOrders
    ) { state, orders ->
        val paid = orders.filter { it.status == OrderStatus.PAID.name }
        val pending = orders.filter { it.status == OrderStatus.PENDING.name }
        val cancelled = orders.filter { it.status == OrderStatus.CANCELLED.name }
        val homeOrders = orders.filter { it.mode == ServiceMode.HOME_SERVICE.name }
        val avgDist = if (homeOrders.isEmpty()) 0.0 else homeOrders.map { it.distanceKm }.average()

        state.copy(
            orders = orders,
            stats = DashboardStats(
                totalOrders = orders.size,
                paidOrders = paid.size,
                pendingOrders = pending.size,
                cancelledOrders = cancelled.size,
                paidRevenue = paid.sumOf { it.totalPrice },
                pendingRevenue = pending.sumOf { it.totalPrice },
                averageDistanceKm = avgDist
            )
        )
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5000),
        initialValue = CampusCutUiState()
    )

    fun selectTab(tab: AppTab) {
        _uiState.update { it.copy(currentTab = tab) }
    }

    fun openBackendSheet(open: Boolean) {
        _uiState.update { it.copy(showBackendSheet = open) }
    }

    fun startBookingFromBooth(booth: PopUpBooth) {
        _uiState.update {
            it.copy(
                currentTab = AppTab.BOOKING,
                mapCameraCenter = booth.location,
                mapZoom = 14.3,
                booking = it.booking.copy(
                    selectedBoothId = booth.id,
                    customerPin = if (booth.id == "booth_ubb") {
                        GeoPoint(-2.0828, 106.1016)
                    } else {
                        GeoPoint(-2.1268, 106.1164)
                    },
                    addressNote = if (booth.id == "booth_ubb") {
                        "Sekitar Kampus UBB Balunijuk"
                    } else {
                        "Sekitar Taman Merdeka Pangkalpinang"
                    }
                )
            )
        }
    }

    fun setServiceMode(mode: ServiceMode) {
        _uiState.update { it.copy(booking = it.booking.copy(mode = mode)) }
    }

    fun updateCustomerPin(point: GeoPoint, labelHint: String? = null) {
        _uiState.update { state ->
            val updatedNote = labelHint ?: state.booking.addressNote
            state.copy(
                booking = state.booking.copy(
                    customerPin = point,
                    addressNote = updatedNote
                )
            )
        }
    }

    fun selectBooth(boothId: String) {
        val booth = GeoSpatialEngine.activeBooths.firstOrNull { it.id == boothId } ?: return
        _uiState.update {
            it.copy(
                booking = it.booking.copy(selectedBoothId = boothId),
                mapCameraCenter = booth.location,
                mapZoom = 14.6
            )
        }
    }

    fun selectService(service: ServiceCatalogItem) {
        _uiState.update { it.copy(booking = it.booking.copy(selectedService = service)) }
    }

    fun updateCustomerName(value: String) {
        _uiState.update { it.copy(booking = it.booking.copy(customerName = value)) }
    }

    fun updateCustomerPhone(value: String) {
        _uiState.update { it.copy(booking = it.booking.copy(customerPhone = value)) }
    }

    fun updateAddressNote(value: String) {
        _uiState.update { it.copy(booking = it.booking.copy(addressNote = value)) }
    }

    fun updateMapCamera(center: GeoPoint, zoom: Double) {
        _uiState.update {
            it.copy(
                mapCameraCenter = center,
                mapZoom = zoom.coerceIn(11.8, 16.2)
            )
        }
    }

    fun focusCameraOnUbb() {
        updateMapCamera(GeoPoint(-2.0855, 106.1035), 14.5)
    }

    fun focusCameraOnPkp() {
        updateMapCamera(GeoPoint(-2.1291, 106.1139), 14.4)
    }

    fun focusCameraAll() {
        updateMapCamera(GeoPoint(-2.1078, 106.1090), 12.6)
    }

    fun submitBooking() {
        val current = _uiState.value.booking
        if (current.customerName.isBlank()) {
            showMessage("Mohon isi nama pelanggan terlebih dahulu.")
            return
        }
        if (current.customerPhone.isBlank()) {
            showMessage("Mohon isi nomor WhatsApp aktif.")
            return
        }
        if (!current.isInsideZone) {
            showMessage("Lokasi kos berada di luar area layanan UBB Balunijuk & Pangkalpinang.")
            return
        }

        val tariff = current.tariff
        val orderCode = "CC-${(1000..9999).random()}"
        val resolvedLat = if (current.mode == ServiceMode.HOME_SERVICE) {
            current.customerPin.lat
        } else {
            tariff.nearestBooth.location.lat
        }
        val resolvedLon = if (current.mode == ServiceMode.HOME_SERVICE) {
            current.customerPin.lon
        } else {
            tariff.nearestBooth.location.lon
        }
        val resolvedNote = if (current.mode == ServiceMode.HOME_SERVICE) {
            current.addressNote.ifBlank { "Titik Koordinat Home-Service" }
        } else {
            "Kunjungan ke ${tariff.nearestBooth.name}"
        }

        viewModelScope.launch {
            _uiState.update { it.copy(booking = it.booking.copy(isSubmitting = true)) }
            repository.createOrder(
                OrderEntity(
                    orderCode = orderCode,
                    customerName = current.customerName.trim(),
                    customerPhone = current.customerPhone.trim(),
                    serviceName = current.selectedService.name,
                    mode = current.mode.name,
                    boothId = tariff.nearestBooth.id,
                    boothName = tariff.nearestBooth.name,
                    customerLat = resolvedLat,
                    customerLon = resolvedLon,
                    addressNote = resolvedNote,
                    distanceKm = tariff.distanceKm,
                    basePrice = tariff.basePrice,
                    deliveryFee = tariff.deliveryFee,
                    totalPrice = tariff.totalPrice,
                    status = OrderStatus.PENDING.name
                )
            )
            _uiState.update {
                it.copy(
                    currentTab = AppTab.ORDERS,
                    orderFilter = OrderFilter.ALL,
                    booking = it.booking.copy(
                        customerName = "",
                        customerPhone = "",
                        isSubmitting = false
                    ),
                    snackbarMessage = "Pesanan $orderCode berhasil dibuat (${GeoSpatialEngine.formatRupiah(tariff.totalPrice)})"
                )
            }
        }
    }

    fun setOrderFilter(filter: OrderFilter) {
        _uiState.update { it.copy(orderFilter = filter) }
    }

    fun setOrderSearchQuery(query: String) {
        _uiState.update { it.copy(orderSearchQuery = query) }
    }

    fun markOrderPaid(order: OrderEntity) {
        viewModelScope.launch {
            repository.markAsPaid(order.id)
            showMessage("Pesanan ${order.orderCode} berhasil dilunasi (PAID).")
        }
    }

    fun cancelOrder(order: OrderEntity) {
        viewModelScope.launch {
            repository.markAsCancelled(order.id)
            showMessage("Pesanan ${order.orderCode} dibatalkan (CANCELLED).")
        }
    }

    fun showMessage(msg: String) {
        _uiState.update { it.copy(snackbarMessage = msg) }
    }

    fun clearMessage() {
        _uiState.update { it.copy(snackbarMessage = null) }
    }
}
