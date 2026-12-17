package com.appvkotest.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

val AVATAR_IDS = (0..7).map { "av_$it" }

@Composable
fun VectorAvatar(
    avatarId: String,
    selected: Boolean = false,
    size: Dp = 56.dp,
    onClick: (() -> Unit)? = null,
) {
    val idx = avatarId.removePrefix("av_").toIntOrNull() ?: 0
    val accent = MaterialTheme.colorScheme.primary
    val soft = MaterialTheme.colorScheme.primaryContainer
    val ink = MaterialTheme.colorScheme.onPrimaryContainer

    val mod = Modifier
        .size(size)
        .clip(CircleShape)
        .background(soft)
        .border(
            width = if (selected) 3.dp else 1.dp,
            color = if (selected) accent else MaterialTheme.colorScheme.outline,
            shape = CircleShape,
        )
        .let { m ->
            if (onClick != null) m.clickable(role = Role.RadioButton, onClick = onClick) else m
        }
        .semantics { contentDescription = "Avatar bentuk ${idx + 1}" }

    Box(modifier = mod, contentAlignment = Alignment.Center) {
        Canvas(modifier = Modifier.size(size * 0.55f)) {
            val w = this.size.width
            val h = this.size.height
            when (idx % 8) {
                0 -> drawCircle(color = accent, radius = w * 0.4f)
                1 -> drawRect(color = accent, topLeft = Offset(w * 0.15f, h * 0.15f), size = Size(w * 0.7f, h * 0.7f))
                2 -> {
                    val path = Path().apply {
                        moveTo(w / 2f, h * 0.1f)
                        lineTo(w * 0.9f, h * 0.85f)
                        lineTo(w * 0.1f, h * 0.85f)
                        close()
                    }
                    drawPath(path, color = accent)
                }
                3 -> {
                    val path = Path().apply {
                        moveTo(w / 2f, h * 0.05f)
                        lineTo(w * 0.95f, h / 2f)
                        lineTo(w / 2f, h * 0.95f)
                        lineTo(w * 0.05f, h / 2f)
                        close()
                    }
                    drawPath(path, color = accent)
                }
                4 -> {
                    drawCircle(color = accent, radius = w * 0.42f)
                    drawCircle(color = soft, radius = w * 0.2f)
                }
                5 -> {
                    drawRect(color = accent, topLeft = Offset(w * 0.1f, h * 0.3f), size = Size(w * 0.8f, h * 0.4f))
                    drawRect(color = ink, topLeft = Offset(w * 0.3f, h * 0.1f), size = Size(w * 0.4f, h * 0.8f))
                }
                6 -> {
                    drawArc(color = accent, startAngle = 0f, sweepAngle = 240f, useCenter = true)
                }
                else -> {
                    drawCircle(color = accent, radius = w * 0.22f, center = Offset(w * 0.3f, h * 0.35f))
                    drawCircle(color = ink, radius = w * 0.22f, center = Offset(w * 0.7f, h * 0.65f))
                }
            }
        }
    }
}
