package com.appvkotest.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.appvkotest.domain.phase1.CurriculumCatalog
import com.appvkotest.ui.LearningDestination
import com.appvkotest.ui.LearningEngineUiState
import com.appvkotest.ui.LearningEngineViewModel
import com.appvkotest.ui.LearningLoadState
import com.appvkotest.ui.theme.LocalStageTokens

@Composable
fun LearningEngineHost(
    state: LearningEngineUiState,
    vm: LearningEngineViewModel,
    onOpenLegacySettings: (() -> Unit)? = null,
) {
    Column(modifier = Modifier.fillMaxSize()) {
        if (state.isOffline && !state.offlineBannerMessage.isNullOrBlank()) {
            Surface(
                modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp),
                shape = RoundedCornerShape(8.dp),
                color = MaterialTheme.colorScheme.secondaryContainer,
            ) {
                Text(
                    text = "Mode Offline · ${state.offlineBannerMessage}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSecondaryContainer,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                )
            }
        }
        ErrorBanner(state.errorMessage)

        when (state.destination) {
            LearningDestination.HOME -> LearningHomeScreen(state, vm, onOpenLegacySettings)
            LearningDestination.TIER_OVERVIEW -> TierOverviewScreen(state, vm)
            LearningDestination.LEVEL_SELECTION -> LevelSelectionScreen(state, vm)
            LearningDestination.SESSION_INTRO -> SessionIntroScreen(state, vm)
            LearningDestination.QUESTION_PLAY -> CognitiveQuestionScreen(state, vm)
            LearningDestination.SESSION_SUMMARY -> SessionSummaryScreen(state, vm)
            LearningDestination.ASSESSMENT_RESULT -> AssessmentResultScreen(state, vm)
            LearningDestination.PROGRESS_DETAIL -> ProgressDetailScreen(state, vm)
            LearningDestination.ANALYTICS_DASHBOARD -> CognitiveAnalyticsDashboardScreen(state, vm)
            LearningDestination.LEARNING_HISTORY -> LearningHistoryScreen(state, vm)
        }
    }
}

@Composable
fun LearningHomeScreen(
    state: LearningEngineUiState,
    vm: LearningEngineViewModel,
    onOpenLegacySettings: (() -> Unit)? = null,
) {
    val tokens = LocalStageTokens.current
    val prog = state.progressData
    val activeLv = prog?.progress?.highestUnlockedLevel ?: 1
    val activeTier = CurriculumCatalog.tierForLevel(activeLv)

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Nalarin · Latihan Kognitif", style = MaterialTheme.typography.headlineSmall)
            if (onOpenLegacySettings != null) {
                OutlinedButton(
                    onClick = onOpenLegacySettings,
                    modifier = Modifier.heightIn(min = 48.dp),
                    shape = RoundedCornerShape(tokens.buttonRadius),
                ) { Text("Akun") }
            }
        }

        if (state.loadState == LearningLoadState.Loading && prog == null) {
            LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
        }

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(tokens.cardRadius),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary),
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Tier ${activeTier.tierId}: ${activeTier.name}", style = MaterialTheme.typography.titleMedium)
                Text("Level Aktif: Level $activeLv dari ${CurriculumCatalog.TOTAL_LEVELS}", style = MaterialTheme.typography.headlineSmall)
                LinearProgressIndicator(
                    progress = { (prog?.overallProgressPct ?: 0) / 100f },
                    modifier = Modifier.fillMaxWidth().height(8.dp),
                )
                Text(
                    "Progres keseluruhan: ${prog?.overallProgressPct ?: 0}% · Total EXP: ${state.rewardSummary?.totalExp ?: 0}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Button(
                    onClick = { vm.openLevelIntro(state.resumableSession?.levelId ?: activeLv) },
                    modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                    shape = RoundedCornerShape(tokens.buttonRadius),
                ) {
                    Text(
                        if (state.resumableSession != null) "Lanjutkan Sesi Aktif (Level ${state.resumableSession.levelId ?: activeLv})"
                        else "Continue Learning · Level $activeLv",
                    )
                }
            }
        }

        prog?.lastSession?.let { last ->
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(tokens.cardRadius),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("Latihan Terakhir", style = MaterialTheme.typography.titleSmall)
                    Text(
                        "Level ${last.levelId ?: "-"} · Akurasi ${last.accuracyPct ?: 0}%",
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }
            }
        }

        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            OutlinedButton(
                onClick = { vm.navigateTo(LearningDestination.TIER_OVERVIEW) },
                modifier = Modifier.weight(1f).heightIn(min = 56.dp),
                shape = RoundedCornerShape(tokens.buttonRadius),
            ) { Text("5 Tier & 55 Level") }
            OutlinedButton(
                onClick = { vm.navigateTo(LearningDestination.PROGRESS_DETAIL) },
                modifier = Modifier.weight(1f).heightIn(min = 56.dp),
                shape = RoundedCornerShape(tokens.buttonRadius),
            ) { Text("Detail Progres") }
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            OutlinedButton(
                onClick = { vm.openAnalyticsDashboard() },
                modifier = Modifier.weight(1f).heightIn(min = 56.dp),
                shape = RoundedCornerShape(tokens.buttonRadius),
            ) { Text("Analitik & Rekomendasi") }
            OutlinedButton(
                onClick = { vm.openLearningHistory() },
                modifier = Modifier.weight(1f).heightIn(min = 56.dp),
                shape = RoundedCornerShape(tokens.buttonRadius),
            ) { Text("Riwayat") }
        }
    }
}

@Composable
fun TierOverviewScreen(state: LearningEngineUiState, vm: LearningEngineViewModel) {
    val tokens = LocalStageTokens.current
    val highest = state.progressData?.progress?.highestUnlockedLevel ?: 1
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        BackButton { vm.navigateTo(LearningDestination.HOME) }
        Text("Peta 5 Tier (55 Level)", style = MaterialTheme.typography.headlineMedium)
        CurriculumCatalog.tiers.forEach { t ->
            val unlocked = highest >= t.startLevel
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(tokens.cardRadius),
                border = BorderStroke(1.dp, if (unlocked) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline),
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Tier ${t.tierId} · ${t.name}", style = MaterialTheme.typography.titleLarge)
                    Text("Level ${t.startLevel}–${t.endLevel} · Default ${t.defaultDifficulty.name}", style = MaterialTheme.typography.bodyMedium)
                    Button(
                        onClick = { vm.selectTier(t.tierId) },
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                        shape = RoundedCornerShape(tokens.buttonRadius),
                    ) { Text(if (unlocked) "Pilih Level" else "Lihat Level (Terkunci)") }
                }
            }
        }
    }
}

@Composable
fun LevelSelectionScreen(state: LearningEngineUiState, vm: LearningEngineViewModel) {
    val tokens = LocalStageTokens.current
    val tier = CurriculumCatalog.tiers.first { it.tierId == state.selectedTierId }
    val statusMap = state.progressData?.levelStatuses?.associateBy { it.levelId } ?: emptyMap()
    val highest = state.progressData?.progress?.highestUnlockedLevel ?: 1

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        BackButton { vm.navigateTo(LearningDestination.TIER_OVERVIEW) }
        Text("Tier ${tier.tierId}: ${tier.name}", style = MaterialTheme.typography.headlineMedium)
        CurriculumCatalog.levels.filter { it.tierId == tier.tierId }.forEach { lv ->
            val st = statusMap[lv.levelId]?.status ?: if (lv.levelId <= highest) "AVAILABLE" else "LOCKED"
            val locked = st == "LOCKED"
            OutlinedButton(
                onClick = { vm.openLevelIntro(lv.levelId) },
                enabled = !locked,
                modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                shape = RoundedCornerShape(tokens.buttonRadius),
            ) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(lv.title)
                    Text(st)
                }
            }
        }
    }
}

@Composable
fun SessionIntroScreen(state: LearningEngineUiState, vm: LearningEngineViewModel) {
    val tokens = LocalStageTokens.current
    val lv = state.selectedLevelConfig
    val hasResume = state.resumableSession?.levelId == lv.levelId
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        BackButton { vm.navigateTo(LearningDestination.LEVEL_SELECTION) }
        Text(lv.title, style = MaterialTheme.typography.headlineMedium)
        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(tokens.cardRadius),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Jumlah soal: ${lv.questionCount}", style = MaterialTheme.typography.bodyLarge)
                Text("Syarat lulus: Akurasi >= ${lv.minPassAccuracyPct}%", style = MaterialTheme.typography.bodyLarge)
                Text(
                    "Kategori: ${lv.categoryWeights.joinToString { it.category }}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        Button(
            onClick = { vm.startOrResumeSelectedLevel(forceNew = false) },
            enabled = state.loadState != LearningLoadState.Loading,
            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            shape = RoundedCornerShape(tokens.buttonRadius),
        ) {
            Text(if (hasResume) "Lanjutkan Sesi Tersimpan" else "Mulai Latihan")
        }
    }
}

@Composable
fun CognitiveQuestionScreen(state: LearningEngineUiState, vm: LearningEngineViewModel) {
    val tokens = LocalStageTokens.current
    val session = state.activeSession ?: return
    val q = session.questions.getOrNull(state.currentQuestionIndex) ?: return

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text("Soal ${state.currentQuestionIndex + 1} / ${session.questions.size}", style = MaterialTheme.typography.titleMedium)
            Text("${q.category} · ${q.difficulty.name}", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
        }
        LinearProgressIndicator(
            progress = { (state.currentQuestionIndex + 1f) / session.questions.size.coerceAtLeast(1) },
            modifier = Modifier.fillMaxWidth().height(6.dp),
        )
        state.answerSavedIndicator?.let {
            Text(it, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
        }
        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(tokens.cardRadius),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        ) {
            Text(q.promptText, style = MaterialTheme.typography.titleLarge, modifier = Modifier.padding(16.dp))
        }
        q.options.forEach { opt ->
            val selected = state.selectedOption == opt
            OutlinedButton(
                onClick = { vm.selectOption(opt) },
                modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                shape = RoundedCornerShape(tokens.buttonRadius),
                border = BorderStroke(if (selected) 2.dp else 1.dp, if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline),
            ) {
                Text(opt, style = MaterialTheme.typography.bodyLarge)
            }
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            OutlinedButton(
                onClick = { vm.saveAndAdvance(skip = true) },
                modifier = Modifier.weight(1f).heightIn(min = 56.dp),
                shape = RoundedCornerShape(tokens.buttonRadius),
            ) { Text("Lewati") }
            Button(
                onClick = { vm.saveAndAdvance(skip = false) },
                modifier = Modifier.weight(2f).heightIn(min = 56.dp),
                shape = RoundedCornerShape(tokens.buttonRadius),
            ) { Text("Simpan & Lanjut") }
        }
    }
}

@Composable
fun SessionSummaryScreen(state: LearningEngineUiState, vm: LearningEngineViewModel) {
    val tokens = LocalStageTokens.current
    val session = state.activeSession ?: return
    val answered = session.answers.size
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text("Ringkasan Sebelum Kirim", style = MaterialTheme.typography.headlineMedium)
        Text("Total soal: ${session.questions.size} · Tersimpan lokal: $answered", style = MaterialTheme.typography.bodyLarge)
        Button(
            onClick = { vm.submitActiveSession() },
            enabled = state.loadState != LearningLoadState.Submitting,
            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            shape = RoundedCornerShape(tokens.buttonRadius),
        ) {
            Text(if (state.loadState == LearningLoadState.Submitting) "Menilai..." else "Kirim & Lihat Hasil")
        }
    }
}

@Composable
fun AssessmentResultScreen(state: LearningEngineUiState, vm: LearningEngineViewModel) {
    val tokens = LocalStageTokens.current
    val res = state.lastResult ?: return
    val a = res.assessment
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("Hasil Latihan", style = MaterialTheme.typography.headlineMedium)
        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(tokens.cardRadius),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary),
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Akurasi: ${a.accuracyPct}% (${a.correctAnswers}/${a.validAnswers} benar)", style = MaterialTheme.typography.titleLarge)
                Text("Salah: ${a.wrongAnswers} · Dilewati: ${a.skippedAnswers}", style = MaterialTheme.typography.bodyMedium)
                Text(a.feedbackSummary, style = MaterialTheme.typography.bodyMedium)
                Text(
                    "EXP Diperoleh: +${res.reward.gainedExp} EXP · Level: ${if (res.levelProgression?.passed == true) "LULUS" else "Belum Lulus"}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
        }
        Text("Performa per Kategori", style = MaterialTheme.typography.titleMedium)
        a.categoryResults.filter { it.totalQuestions > 0 }.forEach { c ->
            Text("${c.category}: ${c.accuracyPct?.let { "$it%" } ?: "-"} · ${c.statusMessage}", style = MaterialTheme.typography.bodySmall)
        }
        Text(a.nextRecommendation, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Button(
            onClick = { vm.navigateTo(LearningDestination.HOME) },
            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            shape = RoundedCornerShape(tokens.buttonRadius),
        ) { Text("Kembali ke Beranda Latihan") }
    }
}

@Composable
fun ProgressDetailScreen(state: LearningEngineUiState, vm: LearningEngineViewModel) {
    val prog = state.progressData
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        BackButton { vm.navigateTo(LearningDestination.HOME) }
        Text("Detail Progres & Kemampuan", style = MaterialTheme.typography.headlineMedium)
        Text(
            "Level Terbuka: ${prog?.progress?.highestUnlockedLevel ?: 1} / ${CurriculumCatalog.TOTAL_LEVELS} · Outbox Pending: ${state.pendingOutboxCount}",
            style = MaterialTheme.typography.bodyLarge,
        )
        prog?.skillStats?.values?.forEach { st ->
            Text("${st.category}: Difficulty ${st.currentDifficulty} · ${st.totalCorrectAnswers}/${st.totalValidAnswers} benar", style = MaterialTheme.typography.bodyMedium)
        }
    }
}

@Composable
fun CognitiveAnalyticsDashboardScreen(state: LearningEngineUiState, vm: LearningEngineViewModel) {
    val tokens = LocalStageTokens.current
    val data = state.analyticsData
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        BackButton { vm.navigateTo(LearningDestination.HOME) }
        Text("Analitik & Rekomendasi", style = MaterialTheme.typography.headlineMedium)

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("7d" to "7 Hari", "30d" to "30 Hari", "all" to "Semua").forEach { (code, label) ->
                OutlinedButton(
                    onClick = { vm.openAnalyticsDashboard(code) },
                    shape = RoundedCornerShape(tokens.buttonRadius),
                ) { Text(if (state.selectedRange == code) "✓ $label" else label) }
            }
        }

        if (data == null) {
            Text("Memuat data analitik...", style = MaterialTheme.typography.bodyMedium)
            return
        }

        if (data.remedialPlan?.needed == true) {
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(tokens.cardRadius),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary),
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Latihan Remedial Disarankan", style = MaterialTheme.typography.titleMedium)
                    Text(data.remedialPlan.reason, style = MaterialTheme.typography.bodyMedium)
                    Button(
                        onClick = { vm.startRemedialSession(data.remedialPlan.category) },
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                        shape = RoundedCornerShape(tokens.buttonRadius),
                    ) { Text("Mulai Remedial ${data.remedialPlan.category}") }
                }
            }
        }

        Text("Rekomendasi Latihan", style = MaterialTheme.typography.titleMedium)
        if (data.recommendations.isEmpty()) {
            Text("Belum ada rekomendasi khusus. Lanjutkan latihan rutin.", style = MaterialTheme.typography.bodyMedium)
        } else {
            data.recommendations.forEach { rec ->
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(tokens.cardRadius),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                ) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(rec.title, style = MaterialTheme.typography.titleSmall)
                        Text(rec.reason, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }

        Text("Performa 7 Kategori", style = MaterialTheme.typography.titleMedium)
        data.categories.forEach { c ->
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(tokens.cardRadius),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
            ) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("${c.category} · ${c.trendLabel}", style = MaterialTheme.typography.titleSmall)
                    Text(
                        "Akurasi: ${c.accuracyPct?.let { "$it%" } ?: "-"} · Sampel: ${c.totalValidAnswers}/${c.minRequiredSample} · ${c.currentDifficulty}",
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }
        }
    }
}

@Composable
fun LearningHistoryScreen(state: LearningEngineUiState, vm: LearningEngineViewModel) {
    val tokens = LocalStageTokens.current
    val history = state.historyData
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        BackButton { vm.navigateTo(LearningDestination.HOME) }
        Text("Riwayat Latihan", style = MaterialTheme.typography.headlineMedium)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("7d" to "7 Hari", "30d" to "30 Hari", "all" to "Semua").forEach { (code, label) ->
                OutlinedButton(
                    onClick = { vm.openLearningHistory(code) },
                    shape = RoundedCornerShape(tokens.buttonRadius),
                ) { Text(if (state.selectedRange == code) "✓ $label" else label) }
            }
        }
        val list = history?.sessions.orEmpty()
        if (list.isEmpty()) {
            Text("Belum ada riwayat sesi pada rentang waktu ini.", style = MaterialTheme.typography.bodyMedium)
        } else {
            list.forEach { s ->
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(tokens.cardRadius),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                ) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text("${s.mode} · ${s.levelId?.let { "Level $it" } ?: s.category ?: "-"}", style = MaterialTheme.typography.titleSmall)
                        Text("Akurasi: ${s.accuracyPct ?: 0}% · Benar ${s.correctAnswers}/${s.validAnswers}", style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
    }
}
