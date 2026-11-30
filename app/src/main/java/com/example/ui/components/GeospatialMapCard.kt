package com.example.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ContentCut
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.example.domain.GeoPoint
import com.example.domain.GeoSpatialEngine
import com.example.domain.PopUpBooth
import com.example.domain.ServiceMode
import com.example.ui.theme.BarberAmber
import com.example.ui.theme.CoralCancelled
import com.example.ui.theme.ElectricTeal
import com.example.ui.theme.JetBrainsMonoFontFamily
import com.example.ui.theme.MidnightSurface
import com.example.ui.theme.ObsidianBg
import com.example.ui.theme.RouteCyan
import com.example.ui.theme.SlateBorder
import com.example.ui.theme.SlateCard
import com.example.ui.theme.SlateElevated
import kotlin.math.atan
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.ln
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.tan

private const val TILE_BASE_SIZE_DP = 256f

private fun lonToWorldX(lon: Double, zoom: Double, tileSizePx: Float): Double {
    val worldSize = tileSizePx * 2.0.pow(zoom)
    return ((lon + 180.0) / 360.0) * worldSize
}

private fun latToWorldY(lat: Double, zoom: Double, tileSizePx: Float): Double {
    val worldSize = tileSizePx * 2.0.pow(zoom)
    val latRad = Math.toRadians(lat.coerceIn(-85.0, 85.0))
    return ((1.0 - ln(tan(latRad) + 1.0 / cos(latRad)) / Math.PI) / 2.0) * worldSize
}

private fun worldXToLon(wx: Double, zoom: Double, tileSizePx: Float): Double {
    val worldSize = tileSizePx * 2.0.pow(zoom)
    return (wx / worldSize) * 360.0 - 180.0
}

private fun worldYToLat(wy: Double, zoom: Double, tileSizePx: Float): Double {
    val worldSize = tileSizePx * 2.0.pow(zoom)
    val n = Math.PI - 2.0 * Math.PI * (wy / worldSize)
    return Math.toDegrees(atan(0.5 * (exp(n) - exp(-n))))
}

// Road geometry overlays for UBB Balunijuk -> Merawang -> Selindung -> Pangkalpinang
private val jalanRayaBalunijukPkp = listOf(
    GeoPoint(-2.0720, 106.1010),
    GeoPoint(-2.0835, 106.1030),
    GeoPoint(-2.0865, 106.1042), // UBB
    GeoPoint(-2.0940, 106.1095), // Simpang Balunijuk
    GeoPoint(-2.1060, 106.1112),
    GeoPoint(-2.1180, 106.1125), // Selindung
    GeoPoint(-2.1291, 106.1139), // Taman Merdeka
    GeoPoint(-2.1420, 106.1205), // Sudirman / Bukit Intan
    GeoPoint(-2.1520, 106.1240)
)

private val jalanLintasTimur = listOf(
    GeoPoint(-2.0865, 106.1042),
    GeoPoint(-2.0890, 106.1140),
    GeoPoint(-2.0990, 106.1235),
    GeoPoint(-2.1160, 106.1290),
    GeoPoint(-2.1310, 106.1280),
    GeoPoint(-2.1291, 106.1139)
)

private val jalanBaratGerunggang = listOf(
    GeoPoint(-2.1180, 106.1125),
    GeoPoint(-2.1245, 106.1010),
    GeoPoint(-2.1340, 106.0940),
    GeoPoint(-2.1430, 106.1040),
    GeoPoint(-2.1291, 106.1139)
)

@Composable
fun GeospatialMapCard(
    mode: ServiceMode,
    customerPin: GeoPoint,
    nearestBooth: PopUpBooth,
    selectedBoothId: String,
    distanceKm: Double,
    isInsideZone: Boolean,
    cameraCenter: GeoPoint,
    zoom: Double,
    onPinMoved: (GeoPoint) -> Unit,
    onBoothSelected: (String) -> Unit,
    onCameraChanged: (GeoPoint, Double) -> Unit,
    onFocusUbb: () -> Unit,
    onFocusPkp: () -> Unit,
    onFocusAll: () -> Unit,
    modifier: Modifier = Modifier
) {
    val density = LocalDensity.current
    val context = LocalContext.current
    val tileSizePx = with(density) { TILE_BASE_SIZE_DP.dp.toPx() }

    val latestCameraCenter by rememberUpdatedState(cameraCenter)
    val latestZoom by rememberUpdatedState(zoom)
    val latestCustomerPin by rememberUpdatedState(customerPin)
    val latestMode by rememberUpdatedState(mode)

    val infiniteTransition = rememberInfiniteTransition(label = "mapPulse")
    val pulseRadius by infiniteTransition.animateFloat(
        initialValue = 12f,
        targetValue = 30f,
        animationSpec = infiniteRepeatable(
            animation = tween(1600, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "pulseRadius"
    )
    val dashPhase by infiniteTransition.animateFloat(
        initialValue = 30f,
        targetValue = 0f,
        animationSpec = infiniteRepeatable(
            animation = tween(1200, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "dashPhase"
    )

    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(20.dp))
            .background(ObsidianBg)
            .border(
                width = 1.dp,
                color = if (isInsideZone) SlateBorder else CoralCancelled.copy(alpha = 0.7f),
                shape = RoundedCornerShape(20.dp)
            )
    ) {
        // Top Map Toolbar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(MidnightSurface)
                .padding(horizontal = 12.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                MapFocusPill(label = "UBB", onClick = onFocusUbb, tag = "map_focus_ubb")
                MapFocusPill(label = "Taman Merdeka", onClick = onFocusPkp, tag = "map_focus_pkp")
                MapFocusPill(label = "Semua", onClick = onFocusAll, tag = "map_focus_all")
            }

            Surface(
                color = if (isInsideZone) ElectricTeal.copy(alpha = 0.16f) else CoralCancelled.copy(alpha = 0.18f),
                shape = RoundedCornerShape(8.dp)
            ) {
                Text(
                    text = if (isInsideZone) "ZONA VALID" else "LUAR ZONA",
                    color = if (isInsideZone) ElectricTeal else CoralCancelled,
                    fontFamily = JetBrainsMonoFontFamily,
                    fontWeight = FontWeight.Bold,
                    fontSize = 10.sp,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                )
            }
        }

        // Interactive Map Canvas + OSM Dark Tile Layer
        BoxWithConstraints(
            modifier = Modifier
                .fillMaxWidth()
                .height(310.dp)
                .background(Color(0xFF070B10))
                .clip(RoundedCornerShape(0.dp))
        ) {
            val widthPx = with(density) { maxWidth.toPx() }
            val heightPx = with(density) { maxHeight.toPx() }

            fun geoToScreen(point: GeoPoint, cam: GeoPoint = cameraCenter, z: Double = zoom): Offset {
                val cx = lonToWorldX(cam.lon, z, tileSizePx)
                val cy = latToWorldY(cam.lat, z, tileSizePx)
                val px = lonToWorldX(point.lon, z, tileSizePx)
                val py = latToWorldY(point.lat, z, tileSizePx)
                return Offset(
                    x = (widthPx / 2f + (px - cx)).toFloat(),
                    y = (heightPx / 2f + (py - cy)).toFloat()
                )
            }

            fun screenToGeo(offset: Offset, cam: GeoPoint = cameraCenter, z: Double = zoom): GeoPoint {
                val cx = lonToWorldX(cam.lon, z, tileSizePx)
                val cy = latToWorldY(cam.lat, z, tileSizePx)
                val wx = cx + (offset.x - widthPx / 2f)
                val wy = cy + (offset.y - heightPx / 2f)
                return GeoPoint(
                    lat = worldYToLat(wy, z, tileSizePx),
                    lon = worldXToLon(wx, z, tileSizePx)
                )
            }

            // 1. OpenStreetMap / CartoDB Dark Matter Tile Layer (Web Mercator)
            val tileZoom = zoom.roundToInt().coerceIn(12, 16)
            val scale = 2.0.pow(zoom - tileZoom)
            val renderedTilePx = (tileSizePx * scale).toFloat()
            val camWorldXAtTileZoom = lonToWorldX(cameraCenter.lon, tileZoom.toDouble(), tileSizePx)
            val camWorldYAtTileZoom = latToWorldY(cameraCenter.lat, tileZoom.toDouble(), tileSizePx)

            val halfWorldSpanX = (widthPx / 2.0) / scale
            val halfWorldSpanY = (heightPx / 2.0) / scale

            val minTx = floor((camWorldXAtTileZoom - halfWorldSpanX) / tileSizePx).toInt()
            val maxTx = floor((camWorldXAtTileZoom + halfWorldSpanX) / tileSizePx).toInt()
            val minTy = floor((camWorldYAtTileZoom - halfWorldSpanY) / tileSizePx).toInt()
            val maxTy = floor((camWorldYAtTileZoom + halfWorldSpanY) / tileSizePx).toInt()
            val maxTileIndex = (1 shl tileZoom) - 1

            for (tx in minTx..maxTx) {
                if (tx !in 0..maxTileIndex) continue
                for (ty in minTy..maxTy) {
                    if (ty !in 0..maxTileIndex) continue
                    val tileLeftScreen =
                        widthPx / 2f + ((tx * tileSizePx - camWorldXAtTileZoom) * scale).toFloat()
                    val tileTopScreen =
                        heightPx / 2f + ((ty * tileSizePx - camWorldYAtTileZoom) * scale).toFloat()

                    val tileUrl = "https://basemaps.cartocdn.com/dark_all/$tileZoom/$tx/$ty.png"
                    val tileDp = with(density) { (renderedTilePx + 1f).toDp() }
                    AsyncImage(
                        model = ImageRequest.Builder(context)
                            .data(tileUrl)
                            .crossfade(true)
                            .build(),
                        contentDescription = null,
                        contentScale = ContentScale.FillBounds,
                        modifier = Modifier
                            .offset { IntOffset(tileLeftScreen.roundToInt(), tileTopScreen.roundToInt()) }
                            .size(tileDp)
                    )
                }
            }

            // 2. Cartographic Dark Vector Fallback + Geospatial Overlays (Zone, Roads, Dashed Route)
            val dragTouchRadiusPx = with(density) { 46.dp.toPx() }
            var draggingPin = false

            Canvas(
                modifier = Modifier
                    .fillMaxSize()
                    .testTag("geospatial_map_canvas")
                    .pointerInput(Unit) {
                        detectTapGestures { tapOffset ->
                            if (latestMode == ServiceMode.HOME_SERVICE) {
                                val geo = screenToGeo(tapOffset, latestCameraCenter, latestZoom)
                                onPinMoved(geo)
                            }
                        }
                    }
                    .pointerInput(Unit) {
                        detectDragGestures(
                            onDragStart = { startOffset ->
                                val pinScreen = geoToScreen(latestCustomerPin, latestCameraCenter, latestZoom)
                                val dist = hypot(startOffset.x - pinScreen.x, startOffset.y - pinScreen.y)
                                draggingPin = latestMode == ServiceMode.HOME_SERVICE && dist <= dragTouchRadiusPx
                            },
                            onDrag = { change, dragAmount ->
                                change.consume()
                                if (draggingPin && latestMode == ServiceMode.HOME_SERVICE) {
                                    val pinScreen = geoToScreen(latestCustomerPin, latestCameraCenter, latestZoom)
                                    val nextScreen = Offset(
                                        x = (pinScreen.x + dragAmount.x).coerceIn(16f, widthPx - 16f),
                                        y = (pinScreen.y + dragAmount.y).coerceIn(16f, heightPx - 16f)
                                    )
                                    onPinMoved(screenToGeo(nextScreen, latestCameraCenter, latestZoom))
                                } else {
                                    val cx = lonToWorldX(latestCameraCenter.lon, latestZoom, tileSizePx) - dragAmount.x
                                    val cy = latToWorldY(latestCameraCenter.lat, latestZoom, tileSizePx) - dragAmount.y
                                    val newCenter = GeoPoint(
                                        lat = worldYToLat(cy, latestZoom, tileSizePx).coerceIn(-2.22, -2.01),
                                        lon = worldXToLon(cx, latestZoom, tileSizePx).coerceIn(106.01, 106.21)
                                    )
                                    onCameraChanged(newCenter, latestZoom)
                                }
                            },
                            onDragEnd = { draggingPin = false },
                            onDragCancel = { draggingPin = false }
                        )
                    }
            ) {
                // Subtle cartographic grid lines (helps readability if tiles are offline)
                val gridStep = with(density) { 44.dp.toPx() }
                var gx = 0f
                while (gx < size.width) {
                    drawLine(
                        color = Color.White.copy(alpha = 0.03f),
                        start = Offset(gx, 0f),
                        end = Offset(gx, size.height),
                        strokeWidth = 1f
                    )
                    gx += gridStep
                }
                var gy = 0f
                while (gy < size.height) {
                    drawLine(
                        color = Color.White.copy(alpha = 0.03f),
                        start = Offset(0f, gy),
                        end = Offset(size.width, gy),
                        strokeWidth = 1f
                    )
                    gy += gridStep
                }

                // Arterial road network vectors (Bangka / Balunijuk / Pangkalpinang)
                fun drawRoad(points: List<GeoPoint>, widthDp: Float, color: Color) {
                    val path = Path()
                    points.forEachIndexed { idx, pt ->
                        val s = geoToScreen(pt)
                        if (idx == 0) path.moveTo(s.x, s.y) else path.lineTo(s.x, s.y)
                    }
                    drawPath(
                        path = path,
                        color = color,
                        style = Stroke(width = widthDp, cap = StrokeCap.Round)
                    )
                }

                drawRoad(jalanRayaBalunijukPkp, 4.5f, Color(0xFF1F2E40).copy(alpha = 0.72f))
                drawRoad(jalanLintasTimur, 3f, Color(0xFF1A2736).copy(alpha = 0.65f))
                drawRoad(jalanBaratGerunggang, 3f, Color(0xFF1A2736).copy(alpha = 0.65f))

                // Service Coverage Polygon (ST_Contains boundary)
                val zonePath = Path()
                GeoSpatialEngine.serviceZonePolygon.forEachIndexed { idx, pt ->
                    val s = geoToScreen(pt)
                    if (idx == 0) zonePath.moveTo(s.x, s.y) else zonePath.lineTo(s.x, s.y)
                }
                zonePath.close()

                val zoneColor = if (isInsideZone) ElectricTeal else CoralCancelled
                drawPath(path = zonePath, color = zoneColor.copy(alpha = 0.11f))
                drawPath(
                    path = zonePath,
                    color = zoneColor.copy(alpha = 0.75f),
                    style = Stroke(
                        width = 2.5f,
                        pathEffect = PathEffect.dashPathEffect(floatArrayOf(14f, 10f), 0f)
                    )
                )

                // Dashed Route Polyline from Nearest Pop-Up Booth to Customer Kos Pin
                if (mode == ServiceMode.HOME_SERVICE) {
                    val boothScreen = geoToScreen(nearestBooth.location)
                    val pinScreen = geoToScreen(customerPin)

                    drawLine(
                        color = RouteCyan.copy(alpha = 0.25f),
                        start = boothScreen,
                        end = pinScreen,
                        strokeWidth = 8f,
                        cap = StrokeCap.Round
                    )
                    drawLine(
                        color = if (isInsideZone) RouteCyan else CoralCancelled,
                        start = boothScreen,
                        end = pinScreen,
                        strokeWidth = 4f,
                        cap = StrokeCap.Round,
                        pathEffect = PathEffect.dashPathEffect(floatArrayOf(18f, 12f), dashPhase)
                    )
                }

                // Pulsing rings for Active Pop-Up Booths
                GeoSpatialEngine.activeBooths.forEach { booth ->
                    val bScreen = geoToScreen(booth.location)
                    val isFocused = (mode == ServiceMode.HOME_SERVICE && booth.id == nearestBooth.id) ||
                        (mode == ServiceMode.BOOTH_VISIT && booth.id == selectedBoothId)
                    val ringColor = if (isFocused) BarberAmber else ElectricTeal

                    drawCircle(
                        color = ringColor.copy(alpha = (1f - (pulseRadius - 12f) / 18f) * 0.45f),
                        radius = pulseRadius,
                        center = bScreen
                    )
                    drawCircle(
                        color = ringColor.copy(alpha = 0.22f),
                        radius = 18f,
                        center = bScreen
                    )
                }
            }

            // 3. Pop-Up Booth Marker Chips
            GeoSpatialEngine.activeBooths.forEach { booth ->
                val bScreen = geoToScreen(booth.location)
                if (bScreen.x in -60f..(widthPx + 60f) && bScreen.y in -40f..(heightPx + 40f)) {
                    val isActiveBooth = (mode == ServiceMode.HOME_SERVICE && booth.id == nearestBooth.id) ||
                        (mode == ServiceMode.BOOTH_VISIT && booth.id == selectedBoothId)
                    BoothMapMarker(
                        booth = booth,
                        isSelected = isActiveBooth,
                        onClick = { onBoothSelected(booth.id) },
                        modifier = Modifier.offset {
                            IntOffset(
                                x = (bScreen.x - with(density) { 54.dp.toPx() }).roundToInt(),
                                y = (bScreen.y - with(density) { 16.dp.toPx() }).roundToInt()
                            )
                        }
                    )
                }
            }

            // 4. Midpoint Distance Badge (Home-Service)
            if (mode == ServiceMode.HOME_SERVICE) {
                val bScreen = geoToScreen(nearestBooth.location)
                val pScreen = geoToScreen(customerPin)
                val midX = (bScreen.x + pScreen.x) / 2f
                val midY = (bScreen.y + pScreen.y) / 2f
                Surface(
                    color = SlateElevated.copy(alpha = 0.95f),
                    shape = RoundedCornerShape(999.dp),
                    modifier = Modifier
                        .offset {
                            IntOffset(
                                x = (midX - with(density) { 36.dp.toPx() }).roundToInt(),
                                y = (midY - with(density) { 12.dp.toPx() }).roundToInt()
                            )
                        }
                        .border(1.dp, RouteCyan.copy(alpha = 0.7f), RoundedCornerShape(999.dp))
                ) {
                    Text(
                        text = GeoSpatialEngine.formatDistanceKm(distanceKm),
                        color = RouteCyan,
                        fontFamily = JetBrainsMonoFontFamily,
                        fontWeight = FontWeight.Bold,
                        fontSize = 11.sp,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                    )
                }

                // 5. Draggable User Kos Pin
                val pScreenClampedX = pScreen.x.coerceIn(0f, widthPx)
                val pScreenClampedY = pScreen.y.coerceIn(0f, heightPx)
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier.offset {
                        IntOffset(
                            x = (pScreenClampedX - with(density) { 18.dp.toPx() }).roundToInt(),
                            y = (pScreenClampedY - with(density) { 34.dp.toPx() }).roundToInt()
                        )
                    }
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Surface(
                            color = if (isInsideZone) ElectricTeal else CoralCancelled,
                            shape = CircleShape,
                            shadowElevation = 6.dp
                        ) {
                            Icon(
                                imageVector = Icons.Filled.LocationOn,
                                contentDescription = "Pin Lokasi Kos",
                                tint = ObsidianBg,
                                modifier = Modifier
                                    .padding(6.dp)
                                    .size(20.dp)
                            )
                        }
                        Box(
                            modifier = Modifier
                                .size(8.dp, 4.dp)
                                .background(Color.Black.copy(alpha = 0.5f), CircleShape)
                        )
                    }
                }
            }

            // 6. Zoom Controls (Bottom-Right)
            Column(
                verticalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .padding(10.dp)
            ) {
                MapZoomButton(
                    icon = Icons.Filled.Add,
                    contentDescription = "Perbesar peta",
                    tag = "map_zoom_in",
                    onClick = { onCameraChanged(cameraCenter, zoom + 0.6) }
                )
                MapZoomButton(
                    icon = Icons.Filled.Remove,
                    contentDescription = "Perkecil peta",
                    tag = "map_zoom_out",
                    onClick = { onCameraChanged(cameraCenter, zoom - 0.6) }
                )
            }

            // 7. Helper Tip Pill (Bottom-Left)
            Surface(
                color = ObsidianBg.copy(alpha = 0.85f),
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier
                    .align(Alignment.BottomStart)
                    .padding(10.dp)
                    .border(1.dp, SlateBorder, RoundedCornerShape(10.dp))
            ) {
                Text(
                    text = if (mode == ServiceMode.HOME_SERVICE) {
                        "Ketuk / geser pin untuk lokasi kos"
                    } else {
                        "Pilih Booth tujuan di peta"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                )
            }
        }

        // Bottom Coordinate & Validation Bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(SlateCard)
                .padding(horizontal = 12.dp, vertical = 9.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                if (!isInsideZone) {
                    Icon(
                        imageVector = Icons.Filled.Warning,
                        contentDescription = null,
                        tint = CoralCancelled,
                        modifier = Modifier.size(16.dp)
                    )
                }
                Text(
                    text = if (mode == ServiceMode.HOME_SERVICE) {
                        "Pin Kos: ${GeoSpatialEngine.formatCoord(customerPin)}"
                    } else {
                        "Booth: ${GeoSpatialEngine.formatCoord(nearestBooth.location)}"
                    },
                    fontFamily = JetBrainsMonoFontFamily,
                    fontSize = 11.sp,
                    color = if (isInsideZone) MaterialTheme.colorScheme.onSurfaceVariant else CoralCancelled
                )
            }
            Text(
                text = if (mode == ServiceMode.HOME_SERVICE) nearestBooth.shortName else "Ambil di Booth",
                style = MaterialTheme.typography.labelMedium,
                color = BarberAmber
            )
        }
    }
}

@Composable
private fun BoothMapMarker(
    booth: PopUpBooth,
    isSelected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        color = if (isSelected) BarberAmber else MidnightSurface.copy(alpha = 0.94f),
        shape = RoundedCornerShape(999.dp),
        shadowElevation = 6.dp,
        modifier = modifier
            .border(
                width = 1.5.dp,
                color = if (isSelected) Color.White else BarberAmber.copy(alpha = 0.8f),
                shape = RoundedCornerShape(999.dp)
            )
            .clickable(onClick = onClick)
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp)
        ) {
            Icon(
                imageVector = Icons.Filled.ContentCut,
                contentDescription = booth.name,
                tint = if (isSelected) ObsidianBg else BarberAmber,
                modifier = Modifier.size(13.dp)
            )
            Spacer(modifier = Modifier.width(4.dp))
            Text(
                text = booth.shortName,
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                color = if (isSelected) ObsidianBg else Color.White
            )
        }
    }
}

@Composable
private fun MapFocusPill(
    label: String,
    tag: String,
    onClick: () -> Unit
) {
    Surface(
        color = SlateCard,
        shape = RoundedCornerShape(8.dp),
        modifier = Modifier
            .testTag(tag)
            .border(1.dp, SlateBorder, RoundedCornerShape(8.dp))
            .clickable(onClick = onClick)
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
        )
    }
}

@Composable
private fun MapZoomButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    contentDescription: String,
    tag: String,
    onClick: () -> Unit
) {
    Surface(
        color = MidnightSurface.copy(alpha = 0.92f),
        shape = CircleShape,
        modifier = Modifier
            .size(38.dp)
            .testTag(tag)
            .border(1.dp, SlateBorder, CircleShape)
            .clickable(onClick = onClick)
    ) {
        Box(contentAlignment = Alignment.Center) {
            Icon(
                imageVector = icon,
                contentDescription = contentDescription,
                tint = MaterialTheme.colorScheme.onSurface,
                modifier = Modifier.size(18.dp)
            )
        }
    }
}
