package com.appvkotest.ui.components

import android.content.Context
import android.provider.Settings
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.appvkotest.data.ProgressProfileDto
import com.appvkotest.ui.theme.LocalStageTokens

fun isAnimatorScaleZero(context: Context): Boolean =
    runCatching {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }.getOrDefault(false)

@Composable
fun ProfileHeaderCard(
    displayName: String,
    avatarId: String,
    profile: ProgressProfileDto?,
    modifier: Modifier = Modifier,
) {
    val tokens = LocalStageTokens.current
    val lvl = profile?.profileLevel ?: 1
    val expIn = profile?.expInLevel ?: 0
    val nextExp = (profile?.nextLevelExp ?: 120).coerceAtLeast(1)
    val fraction = (expIn.toFloat() / nextExp.toFloat()).coerceIn(0f, 1f)
    val tierText = listOfNotNull(profile?.tierIcon, profile?.tier ?: "Pemula").joinToString(" ")

    Card(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(tokens.cardRadius),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(2.dp, MaterialTheme.colorScheme.primary),
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    VectorAvatar(avatarId = avatarId, size = 48.dp)
                    Column {
                        Text(displayName.ifBlank { "Pengguna" }, style = MaterialTheme.typography.titleLarge)
                        Text(
                            "Level profil $lvl",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = MaterialTheme.colorScheme.primaryContainer,
                ) {
                    Text(
                        text = tierText,
                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                    )
                }
            }

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(12.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(MaterialTheme.colorScheme.outline)
                    .semantics { contentDescription = "$expIn dari $nextExp EXP menuju level ${lvl + 1}" },
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth(fraction)
                        .fillMaxHeight()
                        .background(tokens.expBar),
                )
            }

            Text(
                text = "$expIn dari $nextExp EXP menuju level ${lvl + 1}",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
fun CategoryShapeIcon(category: String, color: Color) {
    Canvas(
        modifier = Modifier
            .size(24.dp)
            .semantics { contentDescription = "Ikon kategori $category" },
    ) {
        val w = size.width
        val h = size.height
        when (category) {
            "COGNITIVE" -> {
                val s = w * 0.36f
                drawRoundRect(color, Offset(w * 0.1f, h * 0.1f), Size(s, s), CornerRadius(4f, 4f))
                drawRoundRect(color, Offset(w * 0.54f, h * 0.1f), Size(s, s), CornerRadius(4f, 4f))
                drawRoundRect(color, Offset(w * 0.1f, h * 0.54f), Size(s, s), CornerRadius(4f, 4f))
                drawRoundRect(color, Offset(w * 0.54f, h * 0.54f), Size(s, s), CornerRadius(4f, 4f))
            }
            "ACCURACY" -> {
                drawCircle(color, radius = w * 0.42f, style = Stroke(width = 4f))
                drawCircle(color, radius = w * 0.18f, style = Stroke(width = 4f))
            }
            "PROJECTIVE" -> {
                val p = Path().apply {
                    moveTo(w * 0.15f, h * 0.78f)
                    cubicTo(w * 0.35f, h * 0.25f, w * 0.65f, h * 0.7f, w * 0.85f, h * 0.22f)
                }
                drawPath(p, color = color, style = Stroke(width = 5f))
            }
            else -> {
                drawRoundRect(color, Offset(w * 0.12f, h * 0.18f), Size(w * 0.76f, h * 0.52f), CornerRadius(6f, 6f), style = Stroke(4f))
            }
        }
    }
}

@Composable
fun CategoryCard(
    categoryCode: String,
    title: String,
    description: String,
    unlockedLevel: Int,
    accentColor: Color,
    onOpenLevelMap: () -> Unit,
    onQuickStartLevel: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val tokens = LocalStageTokens.current

    Card(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(tokens.cardRadius),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
    ) {
        Row(modifier = Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
            Box(
                modifier = Modifier
                    .width(6.dp)
                    .fillMaxHeight()
                    .background(accentColor),
            )
            Column(
                modifier = Modifier.weight(1f).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    CategoryShapeIcon(category = categoryCode, color = accentColor)
                    Text(title, style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onSurface)
                }
                Text(description, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)

                // 11-dot rail (Level 0..10)
                Row(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.semantics { contentDescription = "Rel level $unlockedLevel dari 10" },
                ) {
                    for (lv in 0..10) {
                        val isDone = lv < unlockedLevel
                        val isCurrent = lv == unlockedLevel
                        Box(
                            modifier = Modifier
                                .size(if (isCurrent) 14.dp else 10.dp)
                                .clip(CircleShape)
                                .background(
                                    when {
                                        isDone -> MaterialTheme.colorScheme.primary
                                        isCurrent -> MaterialTheme.colorScheme.primaryContainer
                                        else -> Color.Transparent
                                    },
                                )
                                .border(
                                    width = 2.dp,
                                    color = if (isDone || isCurrent) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                                    shape = CircleShape,
                                ),
                        )
                    }
                }

                Text("Level $unlockedLevel dari 10", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = onQuickStartLevel,
                        modifier = Modifier.weight(1f).heightIn(min = 56.dp),
                        shape = RoundedCornerShape(tokens.buttonRadius),
                    ) {
                        Text("Lanjut Level $unlockedLevel", style = MaterialTheme.typography.bodyLarge)
                    }
                    OutlinedButton(
                        onClick = onOpenLevelMap,
                        modifier = Modifier.heightIn(min = 56.dp),
                        shape = RoundedCornerShape(tokens.buttonRadius),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    ) {
                        Text("Peta")
                    }
                }
            }
        }
    }
}
