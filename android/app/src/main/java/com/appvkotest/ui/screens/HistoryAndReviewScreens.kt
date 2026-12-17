package com.appvkotest.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.appvkotest.domain.CategoryCatalog
import com.appvkotest.ui.TestPlayUiState
import com.appvkotest.ui.theme.LocalStageTokens

private fun formatResponseTime(ms: Long?): String {
    if (ms == null || ms <= 0L) return ""
    val seconds = ms / 1000.0
    return String.format("%.1f dtk", seconds)
}

@Composable
fun HistoryScreen(
    testState: TestPlayUiState,
    onBack: () -> Unit,
    onRetry: () -> Unit,
    onOpenReview: (String) -> Unit,
    onPracticeCategory: (String) -> Unit = {},
) {
    val tokens = LocalStageTokens.current

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        BackButton(onClick = onBack)
        Text("Riwayat & Analitik", style = MaterialTheme.typography.headlineMedium)

        ErrorBanner(testState.historyError)
        if (testState.historyError != null) {
            OutlinedButton(
                onClick = onRetry,
                modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                shape = RoundedCornerShape(tokens.buttonRadius),
            ) {
                Text("Muat Ulang", style = MaterialTheme.typography.bodyLarge)
            }
        }

        if (testState.isHistoryLoading) {
            Box(
                modifier = Modifier.fillMaxWidth().padding(vertical = 24.dp),
                contentAlignment = Alignment.Center,
            ) {
                CircularProgressIndicator()
            }
            return@Column
        }

        val history = testState.history
        if (history == null) {
            Text(
                "Belum ada data riwayat.",
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            return@Column
        }

        Text("Ringkasan Kategori", style = MaterialTheme.typography.titleLarge)
        val orderedCats = CategoryCatalog.orderedCodes
        val recommendedCat = orderedCats.firstOrNull { (history.summaryByCategory[it]?.totalSessions ?: 0) == 0 }
            ?: orderedCats.minByOrNull { history.summaryByCategory[it]?.avgScore ?: 0 }
        if (recommendedCat != null) {
            val recSummary = history.summaryByCategory[recommendedCat]
            val recReason = if ((recSummary?.totalSessions ?: 0) == 0) {
                "Belum ada sesi pada kategori ini."
            } else {
                "Rata-rata skor saat ini ${recSummary?.avgScore ?: 0}%."
            }
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(tokens.cardRadius),
                color = MaterialTheme.colorScheme.primaryContainer,
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        "Rekomendasi: ${CategoryCatalog.displayName(recommendedCat)}",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                    )
                    Text(
                        recReason,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                    )
                    Button(
                        onClick = { onPracticeCategory(recommendedCat) },
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                        shape = RoundedCornerShape(tokens.buttonRadius),
                    ) {
                        Text("Latih ${CategoryCatalog.displayName(recommendedCat)}", style = MaterialTheme.typography.bodyLarge)
                    }
                }
            }
        }

        orderedCats.chunked(2).forEach { pair ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                pair.forEach { cat ->
                    val summary = history.summaryByCategory[cat]
                    val avg = (summary?.avgScore ?: 0).coerceIn(0, 100)
                    Card(
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(tokens.cardRadius),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text(CategoryCatalog.displayName(cat), style = MaterialTheme.typography.titleMedium)
                            Text(
                                "Sesi: ${summary?.totalSessions ?: 0} · Lulus: ${summary?.passCount ?: 0}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Text(
                                "Rata-rata: $avg%",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.primary,
                            )
                            LinearProgressIndicator(
                                progress = { avg / 100f },
                                modifier = Modifier.fillMaxWidth().height(6.dp),
                            )
                        }
                    }
                }
            }
        }

        Spacer(Modifier.height(4.dp))
        Text("Sesi Terakhir", style = MaterialTheme.typography.titleLarge)

        if (history.sessions.isEmpty()) {
            Text(
                "Belum ada sesi tes yang selesai. Mulai latihan dari Beranda!",
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else {
            history.sessions.forEach { session ->
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onOpenReview(session.sessionId) },
                    shape = RoundedCornerShape(tokens.cardRadius),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                "${CategoryCatalog.displayName(session.category)} · Lv ${session.level}",
                                style = MaterialTheme.typography.titleMedium,
                            )
                            val badge = if (session.passed) "✓ Lulus" else "Belum Lulus"
                            Text(
                                badge,
                                style = MaterialTheme.typography.bodyMedium,
                                color = if (session.passed) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error,
                            )
                        }
                        val stars = if (session.stars > 0) " · ${"★".repeat(session.stars)}" else ""
                        Text(
                            "Skor: ${session.score.toInt()}%$stars · +${session.gainedExp} EXP · ${session.stage}",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Text(
                            "Ketuk untuk lihat review jawaban →",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.primary,
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun SessionReviewScreen(
    testState: TestPlayUiState,
    onBack: () -> Unit,
) {
    val tokens = LocalStageTokens.current

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        BackButton(onClick = onBack)
        Text("Review Jawaban", style = MaterialTheme.typography.headlineMedium)

        ErrorBanner(testState.reviewError)

        if (testState.isReviewLoading) {
            Box(
                modifier = Modifier.fillMaxWidth().padding(vertical = 24.dp),
                contentAlignment = Alignment.Center,
            ) {
                CircularProgressIndicator()
            }
            return@Column
        }

        val review = testState.sessionReview
        if (review == null) {
            Text(
                "Detail review tidak tersedia.",
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            return@Column
        }

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(tokens.cardRadius),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    "${CategoryCatalog.displayName(review.category)} · Lv ${review.level} (${review.stage})",
                    style = MaterialTheme.typography.titleLarge,
                )
                review.result?.let { res ->
                    val stars = if (res.stars > 0) " ${"★".repeat(res.stars)}" else ""
                    Text(
                        "Skor: ${res.score.toInt()}%$stars · +${res.gainedExp} EXP",
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.primary,
                    )
                }
            }
        }

        if (review.items.isEmpty()) {
            Text(
                "Tidak ada rincian soal pada sesi ini.",
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else {
            review.items.forEachIndexed { idx, item ->
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(tokens.cardRadius),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text(
                            "${idx + 1}. ${item.promptText}",
                            style = MaterialTheme.typography.bodyLarge,
                        )
                        val status = if (item.isCorrect) "✓ Benar" else "✗ Kurang tepat"
                        val timeText = formatResponseTime(item.responseTimeMs)
                        val timeSuffix = if (timeText.isNotEmpty()) " · $timeText" else ""
                        Text(
                            "Jawabanmu: ${item.userAnswer.ifBlank { "-" }} ($status)$timeSuffix",
                            style = MaterialTheme.typography.bodyMedium,
                            color = if (item.isCorrect) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error,
                        )
                        if (!item.isCorrect && !item.correctAnswer.isNullOrBlank()) {
                            Text(
                                "Kunci jawaban: ${item.correctAnswer}",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        if (!item.explanation.isNullOrBlank()) {
                            Surface(
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(tokens.buttonRadius),
                                color = MaterialTheme.colorScheme.surfaceVariant,
                            ) {
                                Text(
                                    "Pembahasan: ${item.explanation}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(10.dp),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
