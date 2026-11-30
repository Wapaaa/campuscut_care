package com.example.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.ContentCut
import androidx.compose.material.icons.filled.DirectionsBike
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.MyLocation
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.Storefront
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.domain.GeoPoint
import com.example.domain.GeoSpatialEngine
import com.example.domain.ServiceCatalogItem
import com.example.domain.ServiceMode
import com.example.ui.BookingFormState
import com.example.ui.components.GeospatialMapCard
import com.example.ui.theme.BarberAmber
import com.example.ui.theme.CoralCancelled
import com.example.ui.theme.CoralCancelledContainer
import com.example.ui.theme.ElectricTeal
import com.example.ui.theme.JetBrainsMonoFontFamily
import com.example.ui.theme.MidnightSurface
import com.example.ui.theme.ObsidianBg
import com.example.ui.theme.RouteCyan
import com.example.ui.theme.SlateBorder
import com.example.ui.theme.SlateCard
import com.example.ui.theme.SlateElevated

@Composable
fun BookingScreen(
    booking: BookingFormState,
    cameraCenter: GeoPoint,
    zoom: Double,
    onModeChanged: (ServiceMode) -> Unit,
    onPinMoved: (GeoPoint, String?) -> Unit,
    onBoothSelected: (String) -> Unit,
    onCameraChanged: (GeoPoint, Double) -> Unit,
    onFocusUbb: () -> Unit,
    onFocusPkp: () -> Unit,
    onFocusAll: () -> Unit,
    onServiceSelected: (ServiceCatalogItem) -> Unit,
    onNameChanged: (String) -> Unit,
    onPhoneChanged: (String) -> Unit,
    onAddressNoteChanged: (String) -> Unit,
    onSubmitBooking: () -> Unit,
    modifier: Modifier = Modifier
) {
    val tariff = booking.tariff

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 28.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        // 1. Mode Layanan Toggle
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "Pilih Mode Layanan",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onBackground
                )
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(MidnightSurface)
                        .border(1.dp, SlateBorder, RoundedCornerShape(14.dp))
                        .padding(4.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    ModeSegmentButton(
                        selected = booking.mode == ServiceMode.HOME_SERVICE,
                        label = "Home-Service (Ke Kos)",
                        icon = Icons.Filled.DirectionsBike,
                        tag = "mode_home_service",
                        onClick = { onModeChanged(ServiceMode.HOME_SERVICE) },
                        modifier = Modifier.weight(1f)
                    )
                    ModeSegmentButton(
                        selected = booking.mode == ServiceMode.BOOTH_VISIT,
                        label = "Ke Pop-Up Booth",
                        icon = Icons.Filled.Storefront,
                        tag = "mode_booth_visit",
                        onClick = { onModeChanged(ServiceMode.BOOTH_VISIT) },
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }

        // 2. Interactive Dark-Mode Geospatial Map
        item {
            GeospatialMapCard(
                mode = booking.mode,
                customerPin = booking.customerPin,
                nearestBooth = tariff.nearestBooth,
                selectedBoothId = booking.selectedBoothId,
                distanceKm = tariff.distanceKm,
                isInsideZone = booking.isInsideZone,
                cameraCenter = cameraCenter,
                zoom = zoom,
                onPinMoved = { point -> onPinMoved(point, null) },
                onBoothSelected = onBoothSelected,
                onCameraChanged = onCameraChanged,
                onFocusUbb = onFocusUbb,
                onFocusPkp = onFocusPkp,
                onFocusAll = onFocusAll
            )
        }

        // 3. Outside Service Boundary Validation Warning
        item {
            AnimatedVisibility(visible = !booking.isInsideZone) {
                Surface(
                    color = CoralCancelledContainer,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.dp, CoralCancelled.copy(alpha = 0.7f), RoundedCornerShape(14.dp))
                ) {
                    Row(
                        modifier = Modifier.padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Filled.Warning,
                            contentDescription = null,
                            tint = CoralCancelled
                        )
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Di Luar Area Layanan",
                                style = MaterialTheme.typography.titleSmall,
                                color = CoralCancelled
                            )
                            Text(
                                text = "Titik pin berada di luar polygon UBB Balunijuk & Pangkalpinang.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                        }
                        OutlinedButton(
                            onClick = {
                                onPinMoved(GeoPoint(-2.0828, 106.1016), "Kos Gang Kampus UBB, Balunijuk")
                                onFocusUbb()
                            },
                            shape = RoundedCornerShape(10.dp)
                        ) {
                            Text("Reset UBB", fontSize = 11.sp, color = ElectricTeal)
                        }
                    }
                }
            }
        }

        // 4. Quick Location Presets (Home Service) OR Booth Picker (Booth Visit)
        item {
            if (booking.mode == ServiceMode.HOME_SERVICE) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "Titik Cepat Area Kos & Kampus",
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        GeoSpatialEngine.presetLandmarks.forEach { landmark ->
                            Surface(
                                color = SlateCard,
                                shape = RoundedCornerShape(999.dp),
                                modifier = Modifier
                                    .border(1.dp, SlateBorder, RoundedCornerShape(999.dp))
                                    .clickable {
                                        onPinMoved(landmark.point, "${landmark.name} (${landmark.area})")
                                        onCameraChanged(landmark.point, 14.2)
                                    }
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                                ) {
                                    Icon(
                                        imageVector = Icons.Filled.MyLocation,
                                        contentDescription = null,
                                        tint = ElectricTeal,
                                        modifier = Modifier.size(14.dp)
                                    )
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Text(
                                        text = landmark.name,
                                        style = MaterialTheme.typography.labelMedium,
                                        color = MaterialTheme.colorScheme.onSurface
                                    )
                                }
                            }
                        }
                    }
                }
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "Pilih Pop-Up Booth Tujuan",
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    GeoSpatialEngine.activeBooths.forEach { booth ->
                        val isSelected = booth.id == booking.selectedBoothId
                        Surface(
                            color = if (isSelected) ElectricTeal.copy(alpha = 0.14f) else SlateCard,
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .border(
                                    width = if (isSelected) 1.5.dp else 1.dp,
                                    color = if (isSelected) ElectricTeal else SlateBorder,
                                    shape = RoundedCornerShape(14.dp)
                                )
                                .clickable { onBoothSelected(booth.id) }
                        ) {
                            Row(
                                modifier = Modifier.padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = booth.name,
                                        style = MaterialTheme.typography.titleSmall,
                                        color = MaterialTheme.colorScheme.onSurface
                                    )
                                    Text(
                                        text = "${booth.operatingHours} • ${booth.activeStylists} Stylist",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                if (isSelected) {
                                    Icon(
                                        imageVector = Icons.Filled.CheckCircle,
                                        contentDescription = "Terpilih",
                                        tint = ElectricTeal
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // 5. Katalog Layanan
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "Pilih Layanan Salon & Cukur",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onBackground
                )
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    GeoSpatialEngine.serviceCatalog.forEach { service ->
                        val selected = service.id == booking.selectedService.id
                        Surface(
                            color = if (selected) SlateElevated else SlateCard,
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("service_item_${service.id}")
                                .border(
                                    width = if (selected) 1.5.dp else 1.dp,
                                    color = if (selected) BarberAmber else SlateBorder,
                                    shape = RoundedCornerShape(14.dp)
                                )
                                .clickable { onServiceSelected(service) }
                        ) {
                            Row(
                                modifier = Modifier.padding(14.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Column(
                                    modifier = Modifier.weight(1f),
                                    verticalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        Icon(
                                            imageVector = Icons.Filled.ContentCut,
                                            contentDescription = null,
                                            tint = if (selected) BarberAmber else ElectricTeal,
                                            modifier = Modifier.size(16.dp)
                                        )
                                        Text(
                                            text = service.name,
                                            style = MaterialTheme.typography.titleSmall,
                                            color = MaterialTheme.colorScheme.onSurface,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                    Text(
                                        text = service.description,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                Spacer(modifier = Modifier.width(10.dp))
                                Column(horizontalAlignment = Alignment.End) {
                                    Text(
                                        text = GeoSpatialEngine.formatRupiah(service.basePrice),
                                        fontFamily = JetBrainsMonoFontFamily,
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 14.sp,
                                        color = BarberAmber
                                    )
                                    Text(
                                        text = "${service.durationMinutes} mnt",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // 6. Data Pelanggan
        item {
            Surface(
                color = SlateCard,
                shape = RoundedCornerShape(18.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, SlateBorder, RoundedCornerShape(18.dp))
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Text(
                        text = "Detail Pemesan",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    val fieldColors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = ElectricTeal,
                        unfocusedBorderColor = SlateBorder,
                        focusedLabelColor = ElectricTeal,
                        cursorColor = ElectricTeal
                    )
                    OutlinedTextField(
                        value = booking.customerName,
                        onValueChange = onNameChanged,
                        label = { Text("Nama Lengkap / Mahasiswa") },
                        placeholder = { Text("Contoh: Ahmad Wafa") },
                        leadingIcon = { Icon(Icons.Filled.Person, contentDescription = null) },
                        singleLine = true,
                        colors = fieldColors,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("input_customer_name")
                    )
                    OutlinedTextField(
                        value = booking.customerPhone,
                        onValueChange = onPhoneChanged,
                        label = { Text("Nomor WhatsApp") },
                        placeholder = { Text("0812xxxxxxxx") },
                        leadingIcon = { Icon(Icons.Filled.Phone, contentDescription = null) },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                        singleLine = true,
                        colors = fieldColors,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("input_customer_phone")
                    )
                    if (booking.mode == ServiceMode.HOME_SERVICE) {
                        OutlinedTextField(
                            value = booking.addressNote,
                            onValueChange = onAddressNoteChanged,
                            label = { Text("Patokan Kos / Nomor Kamar") },
                            placeholder = { Text("Kos Melati Blok A3, dekat gerbang UBB") },
                            leadingIcon = { Icon(Icons.Filled.LocationOn, contentDescription = null) },
                            colors = fieldColors,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("input_address_note")
                        )
                    }
                }
            }
        }

        // 7. Ringkasan Kalkulasi Tarif Haversine & Submit Button
        item {
            Surface(
                color = SlateElevated,
                shape = RoundedCornerShape(20.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, ElectricTeal.copy(alpha = 0.45f), RoundedCornerShape(20.dp))
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text(
                        text = "Rincian Tarif Geospasial",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    TariffRow(
                        label = "Booth Rujukan",
                        value = tariff.nearestBooth.shortName,
                        valueColor = BarberAmber
                    )
                    TariffRow(
                        label = if (booking.mode == ServiceMode.HOME_SERVICE) {
                            "Jarak Haversine"
                        } else {
                            "Mode Layanan"
                        },
                        value = if (booking.mode == ServiceMode.HOME_SERVICE) {
                            GeoSpatialEngine.formatDistanceKm(tariff.distanceKm)
                        } else {
                            "Datang ke Booth (0 km)"
                        },
                        valueColor = RouteCyan
                    )
                    TariffRow(
                        label = "Tarif Dasar (${booking.selectedService.name})",
                        value = GeoSpatialEngine.formatRupiah(tariff.basePrice)
                    )
                    TariffRow(
                        label = "Ongkir (Rp 2.000/km, min Rp 2.000)",
                        value = if (booking.mode == ServiceMode.HOME_SERVICE) {
                            GeoSpatialEngine.formatRupiah(tariff.deliveryFee)
                        } else {
                            "Rp 0"
                        }
                    )
                    HorizontalDivider(color = SlateBorder)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Total Estimasi",
                            style = MaterialTheme.typography.titleMedium,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                        Text(
                            text = GeoSpatialEngine.formatRupiah(tariff.totalPrice),
                            fontFamily = JetBrainsMonoFontFamily,
                            fontWeight = FontWeight.Bold,
                            fontSize = 20.sp,
                            color = ElectricTeal
                        )
                    }
                    Spacer(modifier = Modifier.height(4.dp))
                    Button(
                        onClick = onSubmitBooking,
                        enabled = booking.isInsideZone && !booking.isSubmitting,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = ElectricTeal,
                            contentColor = ObsidianBg,
                            disabledContainerColor = SlateBorder,
                            disabledContentColor = MaterialTheme.colorScheme.onSurfaceVariant
                        ),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp)
                            .testTag("submit_booking_button")
                    ) {
                        Text(
                            text = if (booking.isInsideZone) {
                                "Konfirmasi Pesanan • ${GeoSpatialEngine.formatRupiah(tariff.totalPrice)}"
                            } else {
                                "Lokasi di Luar Area Layanan"
                            },
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ModeSegmentButton(
    selected: Boolean,
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    tag: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        color = if (selected) ElectricTeal else MidnightSurface,
        shape = RoundedCornerShape(10.dp),
        modifier = modifier
            .height(48.dp)
            .testTag(tag)
            .clickable(onClick = onClick)
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center,
            modifier = Modifier.padding(horizontal = 8.dp)
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = if (selected) ObsidianBg else MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(16.dp)
            )
            Spacer(modifier = Modifier.width(6.dp))
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                color = if (selected) ObsidianBg else MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
private fun TariffRow(
    label: String,
    value: String,
    valueColor: androidx.compose.ui.graphics.Color = MaterialTheme.colorScheme.onSurface
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.weight(1f),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
        Spacer(modifier = Modifier.width(8.dp))
        Text(
            text = value,
            fontFamily = JetBrainsMonoFontFamily,
            fontWeight = FontWeight.SemiBold,
            fontSize = 13.sp,
            color = valueColor
        )
    }
}
