package com.example.ui.screens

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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.DirectionsBike
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.ReceiptLong
import androidx.compose.material.icons.filled.Route
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Storefront
import androidx.compose.material3.AlertDialog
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
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.local.OrderEntity
import com.example.domain.GeoSpatialEngine
import com.example.domain.OrderStatus
import com.example.domain.ServiceMode
import com.example.ui.OrderFilter
import com.example.ui.theme.BarberAmber
import com.example.ui.theme.BarberAmberContainer
import com.example.ui.theme.CoralCancelled
import com.example.ui.theme.CoralCancelledContainer
import com.example.ui.theme.ElectricTeal
import com.example.ui.theme.EmeraldPaid
import com.example.ui.theme.EmeraldPaidContainer
import com.example.ui.theme.JetBrainsMonoFontFamily
import com.example.ui.theme.MidnightSurface
import com.example.ui.theme.ObsidianBg
import com.example.ui.theme.RouteCyan
import com.example.ui.theme.SlateBorder
import com.example.ui.theme.SlateCard
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun OrdersScreen(
    orders: List<OrderEntity>,
    activeFilter: OrderFilter,
    searchQuery: String,
    onFilterChanged: (OrderFilter) -> Unit,
    onSearchQueryChanged: (String) -> Unit,
    onPayOrder: (OrderEntity) -> Unit,
    onCancelOrder: (OrderEntity) -> Unit,
    onCreateNewOrder: () -> Unit,
    modifier: Modifier = Modifier
) {
    var orderPendingCancel by remember { mutableStateOf<OrderEntity?>(null) }

    val filteredOrders = remember(orders, activeFilter, searchQuery) {
        orders.filter { order ->
            val matchesFilter = when (activeFilter) {
                OrderFilter.ALL -> true
                OrderFilter.PENDING -> order.status == OrderStatus.PENDING.name
                OrderFilter.PAID -> order.status == OrderStatus.PAID.name
                OrderFilter.CANCELLED -> order.status == OrderStatus.CANCELLED.name
            }
            val q = searchQuery.trim().lowercase()
            val matchesQuery = q.isEmpty() ||
                order.orderCode.lowercase().contains(q) ||
                order.customerName.lowercase().contains(q) ||
                order.boothName.lowercase().contains(q) ||
                order.serviceName.lowercase().contains(q)
            matchesFilter && matchesQuery
        }
    }

    Column(modifier = modifier.fillMaxSize()) {
        // Search & Filter Header
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(MidnightSurface)
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            OutlinedTextField(
                value = searchQuery,
                onValueChange = onSearchQueryChanged,
                placeholder = { Text("Cari kode order, nama, atau booth...") },
                leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
                singleLine = true,
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = ElectricTeal,
                    unfocusedBorderColor = SlateBorder
                ),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("orders_search_input")
            )

            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OrderFilter.entries.forEach { filter ->
                    val selected = filter == activeFilter
                    val count = when (filter) {
                        OrderFilter.ALL -> orders.size
                        OrderFilter.PENDING -> orders.count { it.status == OrderStatus.PENDING.name }
                        OrderFilter.PAID -> orders.count { it.status == OrderStatus.PAID.name }
                        OrderFilter.CANCELLED -> orders.count { it.status == OrderStatus.CANCELLED.name }
                    }
                    Surface(
                        color = if (selected) ElectricTeal else SlateCard,
                        shape = RoundedCornerShape(999.dp),
                        modifier = Modifier
                            .testTag("filter_${filter.name.lowercase()}")
                            .border(
                                width = 1.dp,
                                color = if (selected) ElectricTeal else SlateBorder,
                                shape = RoundedCornerShape(999.dp)
                            )
                            .clickable { onFilterChanged(filter) }
                    ) {
                        Text(
                            text = "${filter.label} ($count)",
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                            color = if (selected) ObsidianBg else MaterialTheme.colorScheme.onSurface,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                        )
                    }
                }
            }
        }

        if (filteredOrders.isEmpty()) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .fillMaxSize()
                    .padding(24.dp)
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(
                        imageVector = Icons.Filled.ReceiptLong,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(48.dp)
                    )
                    Text(
                        text = "Belum ada pesanan pada filter ini",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    Text(
                        text = "Buat pesanan salon atau cukur rambut pertama dengan estimasi jarak Haversine.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Button(
                        onClick = onCreateNewOrder,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = ElectricTeal,
                            contentColor = ObsidianBg
                        )
                    ) {
                        Text("Buat Pesanan Baru", fontWeight = FontWeight.Bold)
                    }
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                items(filteredOrders, key = { it.id }) { order ->
                    OrderHistoryCard(
                        order = order,
                        onPayClick = { onPayOrder(order) },
                        onCancelClick = { orderPendingCancel = order }
                    )
                }
            }
        }
    }

    orderPendingCancel?.let { target ->
        AlertDialog(
            onDismissRequest = { orderPendingCancel = null },
            containerColor = SlateCard,
            title = {
                Text("Batalkan Pesanan ${target.orderCode}?")
            },
            text = {
                Text(
                    "Status pesanan atas nama ${target.customerName} akan diubah menjadi CANCELLED dan tidak dapat dilunasi kembali."
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        onCancelOrder(target)
                        orderPendingCancel = null
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = CoralCancelled,
                        contentColor = ObsidianBg
                    )
                ) {
                    Text("Ya, Batalkan", fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { orderPendingCancel = null }) {
                    Text("Kembali", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        )
    }
}

@Composable
private fun OrderHistoryCard(
    order: OrderEntity,
    onPayClick: () -> Unit,
    onCancelClick: () -> Unit
) {
    val statusColor: Color
    val statusBg: Color
    when (order.status) {
        OrderStatus.PAID.name -> {
            statusColor = EmeraldPaid
            statusBg = EmeraldPaidContainer
        }
        OrderStatus.CANCELLED.name -> {
            statusColor = CoralCancelled
            statusBg = CoralCancelledContainer
        }
        else -> {
            statusColor = BarberAmber
            statusBg = BarberAmberContainer
        }
    }

    val timeLabel = remember(order.createdAtMillis) {
        SimpleDateFormat("dd MMM, HH:mm", Locale("id", "ID")).format(Date(order.createdAtMillis))
    }

    Surface(
        color = SlateCard,
        shape = RoundedCornerShape(18.dp),
        modifier = Modifier
            .fillMaxWidth()
            .testTag("order_card_${order.orderCode}")
            .border(1.dp, SlateBorder, RoundedCornerShape(18.dp))
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            // Top Row: Order Code, Time, Status Pill
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text(
                        text = "#${order.orderCode}",
                        fontFamily = JetBrainsMonoFontFamily,
                        fontWeight = FontWeight.Bold,
                        fontSize = 14.sp,
                        color = ElectricTeal
                    )
                    Text(
                        text = "• $timeLabel",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }

                Surface(
                    color = statusBg,
                    shape = RoundedCornerShape(8.dp),
                    modifier = Modifier.border(1.dp, statusColor.copy(alpha = 0.55f), RoundedCornerShape(8.dp))
                ) {
                    Text(
                        text = order.status,
                        fontFamily = JetBrainsMonoFontFamily,
                        fontWeight = FontWeight.Bold,
                        fontSize = 11.sp,
                        color = statusColor,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                    )
                }
            }

            // Customer & Service
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    text = "${order.customerName} (${order.customerPhone})",
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.onSurface
                )
                Text(
                    text = order.serviceName,
                    style = MaterialTheme.typography.bodyMedium,
                    color = BarberAmber
                )
            }

            // Geospatial Distance & Mode Metadata
            Surface(
                color = MidnightSurface,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, SlateBorder, RoundedCornerShape(12.dp))
            ) {
                Column(
                    modifier = Modifier.padding(10.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(
                                imageVector = if (order.mode == ServiceMode.HOME_SERVICE.name) {
                                    Icons.Filled.DirectionsBike
                                } else {
                                    Icons.Filled.Storefront
                                },
                                contentDescription = null,
                                tint = ElectricTeal,
                                modifier = Modifier.size(15.dp)
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(
                                text = order.boothName,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurface,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        Spacer(modifier = Modifier.width(8.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Filled.Route,
                                contentDescription = null,
                                tint = RouteCyan,
                                modifier = Modifier.size(14.dp)
                            )
                            Spacer(modifier = Modifier.width(4.dp))
                            Text(
                                text = GeoSpatialEngine.formatDistanceKm(order.distanceKm),
                                fontFamily = JetBrainsMonoFontFamily,
                                fontWeight = FontWeight.Bold,
                                fontSize = 12.sp,
                                color = RouteCyan
                            )
                        }
                    }

                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = Icons.Filled.LocationOn,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(14.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = order.addressNote,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }

            HorizontalDivider(color = SlateBorder)

            // Tariff Breakdown & Action Buttons
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text(
                        text = "Dasar ${GeoSpatialEngine.formatRupiah(order.basePrice)} + Ongkir ${GeoSpatialEngine.formatRupiah(order.deliveryFee)}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Text(
                        text = GeoSpatialEngine.formatRupiah(order.totalPrice),
                        fontFamily = JetBrainsMonoFontFamily,
                        fontWeight = FontWeight.Bold,
                        fontSize = 17.sp,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                }

                if (order.status == OrderStatus.PENDING.name) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = onCancelClick,
                            shape = RoundedCornerShape(10.dp),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                            modifier = Modifier
                                .height(42.dp)
                                .testTag("cancel_order_${order.orderCode}")
                        ) {
                            Icon(
                                imageVector = Icons.Filled.Cancel,
                                contentDescription = "Batalkan",
                                tint = CoralCancelled,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Batal", color = CoralCancelled, fontSize = 12.sp)
                        }

                        Button(
                            onClick = onPayClick,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = EmeraldPaid,
                                contentColor = ObsidianBg
                            ),
                            shape = RoundedCornerShape(10.dp),
                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                            modifier = Modifier
                                .height(42.dp)
                                .testTag("pay_order_${order.orderCode}")
                        ) {
                            Icon(
                                imageVector = Icons.Filled.CheckCircle,
                                contentDescription = "Lunasi",
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Lunasi", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                        }
                    }
                }
            }
        }
    }
}
