package com.appvkotest.ui.screens

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.scale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.appvkotest.domain.CategoryCatalog
import com.appvkotest.domain.CelebrationLevel
import com.appvkotest.domain.StageCopyRegistry
import com.appvkotest.ui.AppRoute
import com.appvkotest.ui.OnboardingUiState
import com.appvkotest.ui.OnboardingViewModel
import com.appvkotest.ui.TestPlayUiState
import com.appvkotest.ui.TestPlayViewModel
import com.appvkotest.ui.components.CategoryCard
import com.appvkotest.ui.components.ProfileHeaderCard
import com.appvkotest.ui.components.ProjectiveCanvasPanel
import com.appvkotest.ui.components.QuestionCard
import com.appvkotest.ui.components.TtsController
import com.appvkotest.ui.components.isAnimatorScaleZero
import com.appvkotest.ui.theme.LocalStageTokens
import com.appvkotest.ui.theme.Stage

@Composable
fun DailyStreakBanner(streakDays: Int) {
    val tokens = LocalStageTokens.current
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(tokens.buttonRadius),
        color = if (streakDays > 0) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surfaceVariant,
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = if (streakDays > 0) "Streak latihan: $streakDays hari" else "Belum ada streak hari ini",
                style = MaterialTheme.typography.titleSmall,
                color = if (streakDays > 0) MaterialTheme.colorScheme.onSecondaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (streakDays > 0) {
                Text(
                    text = "Aktif",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
        }
    }
}

@Composable
fun HomeScreen(
    onboardingState: OnboardingUiState,
    testState: TestPlayUiState,
    onboardingVm: OnboardingViewModel,
    testVm: TestPlayViewModel,
    onOpenLevelMap: (String) -> Unit,
    onStartLevel: (String, Int) -> Unit,
    onOpenHistory: () -> Unit = {},
) {
    val tokens = LocalStageTokens.current
    val stage = onboardingState.selectedStage
    val copy = StageCopyRegistry.forStage(stage)
    val levels = testState.progress?.levels ?: emptyMap()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Nalarin", style = MaterialTheme.typography.headlineMedium)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(
                    onClick = onOpenHistory,
                    modifier = Modifier.heightIn(min = 56.dp),
                    shape = RoundedCornerShape(tokens.buttonRadius),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                ) {
                    Text("Riwayat")
                }
                OutlinedButton(
                    onClick = {
                        onboardingVm.resetGate()
                        onboardingVm.goTo(AppRoute.SETTINGS)
                    },
                    modifier = Modifier.heightIn(min = 56.dp),
                    shape = RoundedCornerShape(tokens.buttonRadius),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                ) {
                    Text("${stage.name}${onboardingState.profile?.grade?.let { " · Kls $it" }.orEmpty()} ⚙")
                }
            }
        }

        if (onboardingState.showJulyBanner) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(tokens.cardRadius),
                color = MaterialTheme.colorScheme.primaryContainer,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        "Sudah naik kelas? Perbarui kelasmu.",
                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                        style = MaterialTheme.typography.bodyLarge,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = {
                                onboardingVm.resetGate()
                                onboardingVm.goTo(AppRoute.SETTINGS)
                            },
                            modifier = Modifier.weight(1f).heightIn(min = 56.dp),
                            shape = RoundedCornerShape(tokens.buttonRadius),
                        ) {
                            Text("Perbarui kelas")
                        }
                        OutlinedButton(
                            onClick = { onboardingVm.dismissJulyBanner() },
                            modifier = Modifier.heightIn(min = 56.dp),
                            shape = RoundedCornerShape(tokens.buttonRadius),
                        ) {
                            Text("Tutup")
                        }
                    }
                }
            }
        }

        ProfileHeaderCard(
            displayName = onboardingState.displayName,
            avatarId = onboardingState.avatarId,
            profile = testState.progress?.profile,
        )

        DailyStreakBanner(streakDays = testState.progress?.profile?.streakDays ?: 0)

        Text(
            text = copy.greeting(onboardingState.displayName.ifBlank { "Teman" }),
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        if (testState.isBusy || onboardingState.isBusy) {
            LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
        }

        val homeError = testState.errorMessage ?: onboardingState.errorMessage
        ErrorBanner(homeError)
        if (homeError != null || (testState.progress == null && !testState.isBusy)) {
            OutlinedButton(
                onClick = {
                    if (onboardingState.errorMessage != null || onboardingState.profile == null) {
                        onboardingVm.boot()
                    }
                    testVm.loadProgress()
                },
                enabled = !testState.isBusy && !onboardingState.isBusy,
                modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                shape = RoundedCornerShape(tokens.buttonRadius),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
            ) {
                Text("Coba Lagi", style = MaterialTheme.typography.bodyLarge)
            }
        }

        CategoryCatalog.all.forEach { cat ->
            val unlocked = levels[cat.code] ?: 0
            val catColor = when (cat.code) {
                "COGNITIVE" -> tokens.catCognitive
                "ACCURACY" -> tokens.catAccuracy
                "PROJECTIVE" -> tokens.catProjective
                else -> tokens.catSituational
            }
            CategoryCard(
                categoryCode = cat.code,
                title = cat.title,
                description = copy.categoryDescriptions[cat.code].orEmpty(),
                unlockedLevel = unlocked,
                accentColor = catColor,
                onOpenLevelMap = {
                    testVm.selectCategory(cat.code)
                    onOpenLevelMap(cat.code)
                },
                onQuickStartLevel = { onStartLevel(cat.code, unlocked) },
            )
        }
    }
}

@Composable
fun LevelMapScreen(
    categoryCode: String,
    unlockedLevel: Int,
    starsMap: Map<String, Int>,
    onBack: () -> Unit,
    onSelectLevel: (Int) -> Unit,
) {
    val tokens = LocalStageTokens.current
    val categoryTitle = CategoryCatalog.displayName(categoryCode)
    val totalStars = starsMap.values.sum()
    Column(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            BackButton(onBack)
            Surface(
                shape = RoundedCornerShape(999.dp),
                color = MaterialTheme.colorScheme.secondaryContainer,
            ) {
                Text(
                    "★ $totalStars / 33",
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.onSecondaryContainer,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                )
            }
        }
        Text("Peta Level · $categoryTitle", style = MaterialTheme.typography.headlineMedium)
        Text(
            "Level terbuka: 0–$unlockedLevel dari 10. Ketuk level yang terbuka untuk mulai latihan.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        LazyVerticalGrid(
            columns = GridCells.Fixed(3),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier.fillMaxSize(),
        ) {
            items(11) { lv ->
                val locked = lv > unlockedLevel
                val stars = starsMap[lv.toString()] ?: 0
                val starLabel = if (stars > 0) " ${"★".repeat(stars)}" else ""
                val text = if (locked) "Lv $lv\nTerkunci" else "Lv $lv$starLabel"

                Button(
                    onClick = { onSelectLevel(lv) },
                    enabled = !locked,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 68.dp)
                        .semantics {
                            contentDescription = if (locked) "Level $lv terkunci" else "Level $lv terbuka, $stars bintang"
                        },
                    shape = RoundedCornerShape(tokens.buttonRadius),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.primary,
                        contentColor = MaterialTheme.colorScheme.onPrimary,
                        disabledContainerColor = MaterialTheme.colorScheme.surfaceVariant,
                        disabledContentColor = MaterialTheme.colorScheme.onSurfaceVariant,
                    ),
                ) {
                    Text(text, style = MaterialTheme.typography.bodyMedium)
                }
            }
        }
    }
}

@Composable
fun QuestionScreen(
    state: TestPlayUiState,
    vm: TestPlayViewModel,
    stage: Stage = Stage.SD,
    grade: Int? = null,
    onBackToMap: () -> Unit,
    onResultReady: () -> Unit,
) {
    val tokens = LocalStageTokens.current
    val context = LocalContext.current
    val q = state.questions.getOrNull(state.questionIndex)
    val tts = remember { TtsController(context) }
    var showExitDialog by remember { mutableStateOf(false) }

    DisposableEffect(Unit) {
        onDispose { tts.shutdown() }
    }

    LaunchedEffect(q?.id, tts.isReady) {
        if (q != null && tts.isReady && TtsController.isAutoSpeakDefault(stage, grade)) {
            tts.speak(q.promptText, stage)
        }
    }

    LaunchedEffect(state.submitResult) {
        if (state.submitResult != null) {
            tts.stop()
            onResultReady()
        }
    }

    if (showExitDialog) {
        AlertDialog(
            onDismissRequest = { showExitDialog = false },
            title = { Text("Keluar dari sesi tes?") },
            text = { Text("Progres jawaban pada sesi ini belum tersimpan dan akan hilang jika kamu keluar.") },
            confirmButton = {
                Button(
                    onClick = {
                        showExitDialog = false
                        tts.stop()
                        vm.cancelTimer()
                        onBackToMap()
                    },
                ) {
                    Text("Keluar")
                }
            },
            dismissButton = {
                OutlinedButton(onClick = { showExitDialog = false }) {
                    Text("Lanjut Tes")
                }
            },
        )
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            BackButton {
                if (q != null && state.submitResult == null) {
                    showExitDialog = true
                } else {
                    tts.stop()
                    vm.cancelTimer()
                    onBackToMap()
                }
            }
            if (state.questions.isNotEmpty()) {
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = MaterialTheme.colorScheme.secondaryContainer,
                ) {
                    Text(
                        "Soal ${state.questionIndex + 1} / ${state.questions.size}",
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.onSecondaryContainer,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                    )
                }
            }
        }
        if (state.questions.isNotEmpty()) {
            LinearProgressIndicator(
                progress = { (state.questionIndex + 1f) / state.questions.size.coerceAtLeast(1) },
                modifier = Modifier.fillMaxWidth().height(6.dp),
            )
        }
        ErrorBanner(state.errorMessage)

        if (state.canRetrySubmit) {
            Button(
                onClick = { vm.submitCurrentSession(onResultReady) },
                modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                shape = RoundedCornerShape(tokens.buttonRadius),
            ) {
                Text("Kirim Ulang Jawaban", style = MaterialTheme.typography.bodyLarge)
            }
        }

        if (q == null) {
            Text("Memuat soal...", style = MaterialTheme.typography.bodyLarge)
            return@Column
        }

        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(
                onClick = { tts.speak(q.promptText, stage) },
                modifier = Modifier
                    .weight(1f)
                    .heightIn(min = 56.dp)
                    .semantics { contentDescription = "Bacakan soal dengan suara" },
                shape = RoundedCornerShape(tokens.buttonRadius),
            ) {
                Text("🔊 Bacakan soal")
            }
            OutlinedButton(
                onClick = { tts.toggleMute() },
                modifier = Modifier
                    .heightIn(min = 56.dp)
                    .semantics { contentDescription = if (tts.isMuted) "Hidupkan suara" else "Bisukan suara" },
                shape = RoundedCornerShape(tokens.buttonRadius),
            ) {
                Text(if (tts.isMuted) "🔇 Bisu" else "🔊 Aktif")
            }
        }

        if (!tts.indonesianAvailable) {
            Text(
                "Suara bahasa Indonesia belum tersedia di perangkat ini.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        if (q.timeLimitSeconds != null) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (state.relaxedMode) "Mode Santai aktif" else "⏱️ Sisa waktu: ${state.remainingSeconds ?: q.timeLimitSeconds}d",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.primary,
                )
                OutlinedButton(
                    onClick = { vm.toggleRelaxedMode() },
                    modifier = Modifier.heightIn(min = 56.dp),
                    shape = RoundedCornerShape(tokens.buttonRadius),
                ) {
                    Text(if (state.relaxedMode) "Tampilkan Timer" else "Mode Santai")
                }
            }
        }

        if (q.type == "DRAWING_PROMPT") {
            Text(q.promptText, style = MaterialTheme.typography.titleLarge)
            ProjectiveCanvasPanel(
                isBusy = state.isBusy,
                onFinish = { imageDataUrl, strokeCount, drawingMs ->
                    tts.stop()
                    vm.submitProjectiveDrawing(imageDataUrl, strokeCount, drawingMs, onResultReady)
                },
            )
        } else {
            QuestionCard(
                headerText = "${q.category} · Level ${state.selectedLevel} (${state.questionIndex + 1}/${state.questions.size})",
                promptText = q.promptText,
                imageUrl = q.imageUrl,
                options = q.options.orEmpty(),
                onSelectOption = { opt ->
                    tts.stop()
                    vm.answerCurrentQuestion(opt, onResultReady)
                },
            )
        }
    }
}

@Composable
fun ResultScreen(
    onboardingState: OnboardingUiState,
    testState: TestPlayUiState,
    onBackToMap: () -> Unit,
    onBackToHome: () -> Unit,
) {
    val tokens = LocalStageTokens.current
    val context = LocalContext.current
    val reduceAnim = remember { isAnimatorScaleZero(context) }
    val copy = StageCopyRegistry.forStage(onboardingState.selectedStage)
    val result = testState.submitResult ?: return

    val targetScale = if (result.passed && !reduceAnim && copy.celebration != CelebrationLevel.RINGAN) 1.05f else 1.0f
    val animScale by animateFloatAsState(
        targetValue = targetScale,
        animationSpec = tween(durationMillis = if (reduceAnim) 0 else 350),
        label = "resultScale",
    )

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Card(
            modifier = Modifier.fillMaxWidth().scale(animScale),
            shape = RoundedCornerShape(tokens.cardRadius),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        ) {
            Column(modifier = Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = if (result.passed) copy.passMessage else copy.failMessage,
                    style = MaterialTheme.typography.headlineMedium,
                )
                val starIcons = if (result.stars > 0) " ${"★".repeat(result.stars)}" else ""
                Text("Skor: ${result.score.toInt()}%$starIcons", style = MaterialTheme.typography.titleLarge)
                Text("Perolehan: +${result.gainedExp} EXP", style = MaterialTheme.typography.bodyLarge)
                if (result.tierChanged) {
                    Text(
                        text = copy.tierUpMessage(result.tier),
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.primary,
                    )
                }
            }
        }

        ProfileHeaderCard(
            displayName = onboardingState.displayName,
            avatarId = onboardingState.avatarId,
            profile = testState.progress?.profile,
        )

        DailyStreakBanner(streakDays = testState.progress?.profile?.streakDays ?: 0)

        result.insight?.let { ins ->
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(tokens.cardRadius),
                color = MaterialTheme.colorScheme.secondaryContainer,
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        text = ins.title,
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onSecondaryContainer,
                    )
                    Text(
                        text = ins.summary,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSecondaryContainer,
                    )
                    Text(
                        text = "Saran: ${ins.suggestion}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSecondaryContainer,
                    )
                }
            }
        }

        if (result.reviewItems.isNotEmpty()) {
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(tokens.cardRadius),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Ringkasan Evaluasi", style = MaterialTheme.typography.titleLarge)
                    result.reviewItems.forEachIndexed { idx, item ->
                        HorizontalDivider(color = MaterialTheme.colorScheme.outline)
                        Text("${idx + 1}. ${item.promptText}", style = MaterialTheme.typography.bodyMedium)
                        val status = if (item.isCorrect) "✓ Benar" else "✗ Kurang tepat"
                        val keyHint = if (!item.isCorrect && item.correctAnswer != null) " · Kunci: ${item.correctAnswer}" else ""
                        Text(
                            text = "Jawaban: ${item.userAnswer.ifBlank { "-" }} ($status)$keyHint",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        if (!item.explanation.isNullOrBlank()) {
                            Text(
                                text = "Pembahasan: ${item.explanation}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            }
        }

        Button(
            onClick = onBackToMap,
            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            shape = RoundedCornerShape(tokens.buttonRadius),
        ) {
            Text("Pilih Level", style = MaterialTheme.typography.bodyLarge)
        }
        OutlinedButton(
            onClick = onBackToHome,
            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            shape = RoundedCornerShape(tokens.buttonRadius),
        ) {
            Text("Ke Beranda", style = MaterialTheme.typography.bodyLarge)
        }
    }
}
