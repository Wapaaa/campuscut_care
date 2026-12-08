package com.example.data.local

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "orders")
data class OrderEntity(
    @PrimaryKey(autoGenerate = true) val id: Int = 0,
    val orderCode: String,
    val customerName: String,
    val customerPhone: String,
    val serviceName: String,
    val mode: String,
    val boothId: String,
    val boothName: String,
    val customerLat: Double,
    val customerLon: Double,
    val addressNote: String,
    val distanceKm: Double,
    val basePrice: Long,
    val deliveryFee: Long,
    val totalPrice: Long,
    val status: String,
    val createdAtMillis: Long = System.currentTimeMillis()
)
