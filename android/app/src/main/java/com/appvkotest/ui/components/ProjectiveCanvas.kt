package com.appvkotest.ui.components

import android.graphics.Bitmap
import android.graphics.Canvas as AndroidCanvas
import android.graphics.Paint
import android.graphics.Path as AndroidPath
import android.util.Base64
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import com.appvkotest.ui.theme.LocalStageTokens
import java.io.ByteArrayOutputStream
import kotlin.math.max
import kotlin.math.roundToInt

data class DrawStroke(
    val color: Color,
    val widthPx: Float,
    val points: List<Offset>,
)

private val PALETTE_COLORS = listOf(
    "Merah" to Color(0xFFDC2626),
    "Kuning" to Color(0xFFEAB308),
    "Hijau" to Color(0xFF16A34A),
    "Biru" to Color(0xFF2563EB),
    "Cokelat" to Color(0xFF92400E),
    "Hitam" to Color(0xFF1E293B),
)

private val BRUSH_SIZES = listOf(
    "Tipis" to 4f,
    "Sedang" to 10f,
    "Tebal" to 20f,
)

object ProjectiveBitmapExporter {
    fun renderToWhiteBgPngDataUrl(
        strokes: List<DrawStroke>,
        canvasSize: IntSize,
        maxSidePx: Int = 1024,
    ): String {
        val srcW = canvasSize.width.coerceAtLeast(300)
        val srcH = canvasSize.height.coerceAtLeast(300)
        val scale = if (max(srcW, srcH) > maxSidePx) maxSidePx.toFloat() / max(srcW, srcH).toFloat() else 1f
        val outW = (srcW * scale).roundToInt().coerceAtLeast(1)
        val outH = (srcH * scale).roundToInt().coerceAtLeast(1)

        val bitmap = Bitmap.createBitmap(outW, outH, Bitmap.Config.ARGB_8888)
        val canvas = AndroidCanvas(bitmap)
        canvas.drawColor(android.graphics.Color.WHITE)

        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeCap = Paint.Cap.ROUND
            strokeJoin = Paint.Join.ROUND
        }

        for (st in strokes) {
            if (st.points.size < 2) continue
            paint.color = st.color.toArgb()
            paint.strokeWidth = st.widthPx * scale
            val path = AndroidPath().apply {
                moveTo(st.points[0].x * scale, st.points[0].y * scale)
                for (i in 1 until st.points.size) {
                    lineTo(st.points[i].x * scale, st.points[i].y * scale)
                }
            }
            canvas.drawPath(path, paint)
        }

        val baos = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.PNG, 100, baos)
        val b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
        return "data:image/png;base64,$b64"
    }
}

@Composable
fun ProjectiveCanvasPanel(
    minStrokes: Int = 5,
    minDurationMs: Long = 10_000L,
    isBusy: Boolean = false,
    onFinish: (imageDataUrl: String, strokeCount: Int, drawingMs: Long) -> Unit,
) {
    val tokens = LocalStageTokens.current
    var strokes by remember { mutableStateOf<List<DrawStroke>>(emptyList()) }
    var history by remember { mutableStateOf<List<List<DrawStroke>>>(listOf(emptyList())) }
    var activeColor by remember { mutableStateOf(PALETTE_COLORS.last().second) }
    var activeSize by remember { mutableFloatStateOf(BRUSH_SIZES[1].second) }
    var activePoints by remember { mutableStateOf<List<Offset>>(emptyList()) }
    var accumulatedMs by remember { mutableLongStateOf(0L) }
    var dragStartedAt by remember { mutableStateOf<Long?>(null) }
    var canvasSize by remember { mutableStateOf(IntSize(600, 500)) }
    var tickNow by remember { mutableLongStateOf(System.currentTimeMillis()) }

    LaunchedEffect(strokes.size, accumulatedMs, dragStartedAt) {
        while (accumulatedMs < minDurationMs) {
            kotlinx.coroutines.delay(400)
            tickNow = System.currentTimeMillis()
        }
    }

    val liveDragMs = dragStartedAt?.let { (tickNow - it).coerceAtLeast(0L) } ?: 0L
    val totalMs = accumulatedMs + liveDragMs
    val isValid = strokes.size >= minStrokes && totalMs >= minDurationMs && !isBusy

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        // 6-color palette (56dp touch targets)
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            PALETTE_COLORS.forEach { (name, col) ->
                val selected = col == activeColor
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .heightIn(min = 56.dp)
                        .clip(RoundedCornerShape(tokens.buttonRadius))
                        .background(col)
                        .border(
                            width = if (selected) 3.dp else 1.dp,
                            color = if (selected) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.outline,
                            shape = RoundedCornerShape(tokens.buttonRadius),
                        )
                        .clickable(role = Role.RadioButton) { activeColor = col }
                        .semantics { contentDescription = "Warna $name" },
                )
            }
        }

        // 3 brush sizes
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            BRUSH_SIZES.forEach { (label, width) ->
                val selected = width == activeSize
                OutlinedButton(
                    onClick = { activeSize = width },
                    modifier = Modifier.weight(1f).heightIn(min = 56.dp),
                    shape = RoundedCornerShape(tokens.buttonRadius),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface,
                        contentColor = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
                    ),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                ) {
                    Text(label, style = MaterialTheme.typography.bodyMedium)
                }
            }
        }

        // Drawing canvas
        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(260.dp)
                .clip(RoundedCornerShape(tokens.cardRadius))
                .background(MaterialTheme.colorScheme.surface)
                .border(2.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(tokens.cardRadius))
                .onSizeChanged { canvasSize = it }
                .pointerInput(activeColor, activeSize) {
                    detectDragGestures(
                        onDragStart = { offset ->
                            dragStartedAt = System.currentTimeMillis()
                            activePoints = listOf(offset)
                        },
                        onDrag = { change, _ ->
                            change.consume()
                            activePoints = activePoints + change.position
                        },
                        onDragEnd = {
                            dragStartedAt?.let { accumulatedMs += System.currentTimeMillis() - it }
                            dragStartedAt = null
                            if (activePoints.size >= 2) {
                                val next = strokes + DrawStroke(activeColor, activeSize, activePoints)
                                strokes = next
                                history = history + listOf(next)
                            }
                            activePoints = emptyList()
                        },
                        onDragCancel = {
                            dragStartedAt = null
                            activePoints = emptyList()
                        },
                    )
                }
                .semantics { contentDescription = "Area menggambar" },
        ) {
            fun drawStroke(st: DrawStroke) {
                if (st.points.size < 2) return
                val path = Path().apply {
                    moveTo(st.points[0].x, st.points[0].y)
                    for (i in 1 until st.points.size) lineTo(st.points[i].x, st.points[i].y)
                }
                drawPath(
                    path = path,
                    color = st.color,
                    style = Stroke(width = st.widthPx, cap = StrokeCap.Round, join = StrokeJoin.Round),
                )
            }
            strokes.forEach { drawStroke(it) }
            if (activePoints.size >= 2) {
                drawStroke(DrawStroke(activeColor, activeSize, activePoints))
            }
        }

        // Undo + Ulangi (Ulangi pushes empty snapshot so it can also be undone)
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(
                onClick = {
                    if (history.size > 1) {
                        val dropped = history.dropLast(1)
                        history = dropped
                        strokes = dropped.last()
                    }
                },
                enabled = history.size > 1,
                modifier = Modifier.weight(1f).heightIn(min = 56.dp),
                shape = RoundedCornerShape(tokens.buttonRadius),
            ) {
                Text("Undo")
            }
            OutlinedButton(
                onClick = {
                    strokes = emptyList()
                    history = history + listOf(emptyList())
                },
                modifier = Modifier.weight(1f).heightIn(min = 56.dp),
                shape = RoundedCornerShape(tokens.buttonRadius),
            ) {
                Text("Ulangi")
            }
        }

        val requirementsMet = strokes.size >= minStrokes && totalMs >= minDurationMs
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(tokens.buttonRadius),
            color = if (requirementsMet) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant,
        ) {
            Text(
                text = "Goresan: ${strokes.size}/$minStrokes · Waktu: ${totalMs / 1000}d/${minDurationMs / 1000}d" +
                    if (requirementsMet) " · Siap dikirim" else "",
                style = MaterialTheme.typography.bodyMedium,
                color = if (requirementsMet) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
            )
        }

        Button(
            onClick = {
                val url = ProjectiveBitmapExporter.renderToWhiteBgPngDataUrl(strokes, canvasSize)
                onFinish(url, strokes.size, totalMs)
            },
            enabled = isValid,
            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            shape = RoundedCornerShape(tokens.buttonRadius),
        ) {
            if (isBusy) {
                CircularProgressIndicator(
                    modifier = Modifier.size(22.dp),
                    strokeWidth = 2.5.dp,
                    color = MaterialTheme.colorScheme.onPrimary,
                )
            } else {
                Text("Selesai Menggambar", style = MaterialTheme.typography.bodyLarge)
            }
        }
    }
}
