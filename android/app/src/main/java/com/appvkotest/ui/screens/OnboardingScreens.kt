package com.appvkotest.ui.screens

import android.content.Context
import android.view.accessibility.AccessibilityManager
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.appvkotest.domain.StageRules
import com.appvkotest.ui.AppRoute
import com.appvkotest.ui.OnboardingUiState
import com.appvkotest.ui.OnboardingViewModel
import com.appvkotest.ui.components.AVATAR_IDS
import com.appvkotest.ui.components.QuestionCard
import com.appvkotest.ui.components.VectorAvatar
import com.appvkotest.ui.theme.LocalStageTokens
import com.appvkotest.ui.theme.Stage
import kotlinx.coroutines.delay
import java.time.Year

@Composable
fun ErrorBanner(message: String?) {
    if (message.isNullOrBlank()) return
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Polite },
        color = MaterialTheme.colorScheme.errorContainer,
        shape = RoundedCornerShape(LocalStageTokens.current.buttonRadius),
    ) {
        Text(
            text = message,
            color = MaterialTheme.colorScheme.onErrorContainer,
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.padding(12.dp),
        )
    }
}

@Composable
fun BackButton(onClick: () -> Unit) {
    val tokens = LocalStageTokens.current
    OutlinedButton(
        onClick = onClick,
        modifier = Modifier.heightIn(min = 56.dp),
        shape = RoundedCornerShape(tokens.buttonRadius),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
    ) {
        Text("← Kembali", color = MaterialTheme.colorScheme.onBackground)
    }
}

@Composable
private fun OnboardingTopBar(stepLabel: String, onBack: () -> Unit) {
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
                stepLabel,
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.onSecondaryContainer,
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
            )
        }
    }
}

@Composable
fun OnboardingO1Welcome(onStart: () -> Unit) {
    val tokens = LocalStageTokens.current
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Spacer(Modifier.height(8.dp))
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(tokens.cardRadius),
            color = MaterialTheme.colorScheme.primaryContainer,
        ) {
            Column(
                modifier = Modifier.padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    "Nalarin",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.primary,
                )
                Text(
                    "Selamat datang",
                    style = MaterialTheme.typography.headlineMedium,
                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                )
                Text(
                    "Latihan kognitif, ketelitian, gambar proyektif, dan situasi sesuai jenjang belajarmu.",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                )
            }
        }

        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(tokens.buttonRadius),
            color = MaterialTheme.colorScheme.surfaceVariant,
        ) {
            Text(
                "Media latihan mandiri, bukan asesmen psikologis resmi.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(14.dp),
            )
        }

        Spacer(Modifier.weight(1f))

        Button(
            onClick = onStart,
            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            shape = RoundedCornerShape(tokens.buttonRadius),
        ) {
            Text("Mulai", style = MaterialTheme.typography.bodyLarge)
        }
    }
}

@Composable
fun OnboardingO2BirthYear(
    initialYear: Int,
    errorMessage: String?,
    onBack: () -> Unit,
    onNext: (Int) -> Unit,
    isBusy: Boolean = false,
) {
    val tokens = LocalStageTokens.current
    val currentYear = Year.now().value
    val years = remember { (currentYear - 100..currentYear - 6).reversed().toList() }
    var selectedYear by remember(initialYear) {
        mutableIntStateOf(initialYear.coerceIn(currentYear - 100, currentYear - 6))
    }
    val estimatedAge = currentYear - selectedYear
    val suggestedStage = StageRules.suggestStageByAge(estimatedAge)

    Column(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        OnboardingTopBar(stepLabel = "Langkah 1 · Usia", onBack = onBack)

        Text("Tahun Lahir", style = MaterialTheme.typography.headlineMedium)
        Text(
            "Pilih tahun lahirmu untuk menyesuaikan tingkat soal. Kami tidak mengumpulkan tanggal lahir lengkap atau gender.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        ErrorBanner(errorMessage)

        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(tokens.cardRadius),
            color = MaterialTheme.colorScheme.primaryContainer,
        ) {
            Row(
                modifier = Modifier.padding(16.dp).fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        "Pilihan saat ini",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                    )
                    Text(
                        "$selectedYear · Usia ~$estimatedAge tahun",
                        style = MaterialTheme.typography.titleLarge,
                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                    )
                }
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = MaterialTheme.colorScheme.primary,
                ) {
                    Text(
                        "Saran: ${suggestedStage.name}",
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.onPrimary,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                    )
                }
            }
        }

        LazyColumn(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .selectableGroup(),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            items(years) { yr ->
                val active = yr == selectedYear
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 56.dp)
                        .selectable(selected = active, role = Role.RadioButton) { selectedYear = yr },
                    shape = RoundedCornerShape(tokens.buttonRadius),
                    color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface,
                    border = BorderStroke(
                        width = if (active) 2.dp else 1.dp,
                        color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant,
                    ),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 16.dp).fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "$yr (usia ~${currentYear - yr} tahun)",
                            color = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
                            style = MaterialTheme.typography.bodyLarge,
                        )
                        if (active) {
                            Text(
                                "✓",
                                color = MaterialTheme.colorScheme.onPrimary,
                                style = MaterialTheme.typography.titleMedium,
                            )
                        }
                    }
                }
            }
        }

        Button(
            onClick = { onNext(selectedYear) },
            enabled = !isBusy,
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
                Text("Lanjut", style = MaterialTheme.typography.bodyLarge)
            }
        }
    }
}

@Composable
fun ParentalGateChallenge(
    title: String,
    gateHoldPassed: Boolean,
    gateWords: String,
    errorMessage: String?,
    onHoldPassed: () -> Unit,
    onVerifyNumber: (String) -> Boolean,
    onSuccessContent: @Composable () -> Unit,
) {
    val tokens = LocalStageTokens.current
    val context = LocalContext.current
    val a11yEnabled = remember {
        val am = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
        am?.isEnabled == true || am?.isTouchExplorationEnabled == true
    }
    var holding by remember { mutableStateOf(false) }
    var tapCount by remember { mutableIntStateOf(0) }
    var input by remember { mutableStateOf("") }
    var wordVerified by remember { mutableStateOf(false) }

    LaunchedEffect(holding) {
        if (holding && !gateHoldPassed) {
            delay(3000)
            onHoldPassed()
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(title, style = MaterialTheme.typography.headlineMedium)
        ErrorBanner(errorMessage)

        if (!gateHoldPassed) {
            if (a11yEnabled) {
                Text(
                    "Khusus orang tua/wali: ketuk tombol di bawah dua kali untuk membuka verifikasi.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Button(
                    onClick = {
                        tapCount++
                        if (tapCount >= 2) onHoldPassed()
                    },
                    modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                    shape = RoundedCornerShape(tokens.buttonRadius),
                ) {
                    Text("Konfirmasi Ketuk Dua Kali ($tapCount/2)", style = MaterialTheme.typography.bodyLarge)
                }
            } else {
                Text(
                    "Khusus orang tua/wali: tahan tombol di bawah selama 3 detik.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 56.dp)
                        .pointerInput(Unit) {
                            detectTapGestures(
                                onPress = {
                                    holding = true
                                    tryAwaitRelease()
                                    holding = false
                                },
                            )
                        }
                        .semantics { contentDescription = "Tahan tombol selama 3 detik" },
                    shape = RoundedCornerShape(tokens.buttonRadius),
                    color = MaterialTheme.colorScheme.primary,
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Text(
                            text = if (holding) "Tahan terus..." else "Tahan 3 Detik",
                            color = MaterialTheme.colorScheme.onPrimary,
                            style = MaterialTheme.typography.bodyLarge,
                        )
                    }
                }
            }
        } else if (!wordVerified) {
            Text(
                "Ketik angka untuk kata: \"$gateWords\"",
                style = MaterialTheme.typography.bodyLarge,
            )
            OutlinedTextField(
                value = input,
                onValueChange = { input = it },
                label = { Text("Masukkan angka") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Button(
                onClick = {
                    if (onVerifyNumber(input)) {
                        wordVerified = true
                    } else {
                        input = ""
                    }
                },
                modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                shape = RoundedCornerShape(tokens.buttonRadius),
            ) {
                Text("Verifikasi Angka", style = MaterialTheme.typography.bodyLarge)
            }
        } else {
            onSuccessContent()
        }
    }
}

@Composable
fun OnboardingO3Consent(
    state: OnboardingUiState,
    vm: OnboardingViewModel,
) {
    val tokens = LocalStageTokens.current
    var checked by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        OnboardingTopBar(stepLabel = "Langkah 2 · Persetujuan") { vm.goTo(AppRoute.O2) }

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(tokens.cardRadius),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        ) {
            Box(modifier = Modifier.padding(18.dp)) {
                ParentalGateChallenge(
                    title = "Persetujuan Orang Tua",
                    gateHoldPassed = state.gateHoldPassed,
                    gateWords = state.gateWords,
                    errorMessage = state.errorMessage,
                    onHoldPassed = { vm.markGateHoldPassed() },
                    onVerifyNumber = { vm.verifyGateAnswer(it) },
                ) {
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(tokens.buttonRadius),
                        color = MaterialTheme.colorScheme.surfaceVariant,
                    ) {
                        Column(
                            modifier = Modifier.padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text("Ringkasan Privasi", style = MaterialTheme.typography.titleSmall)
                            Text(
                                "Data yang dikumpulkan hanya: tahun lahir, tahap, kelas, dan nama panggilan. Tidak ada iklan atau pelacakan lintas aplikasi.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }

                    Surface(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 56.dp)
                            .selectable(selected = checked, role = Role.Checkbox) { checked = !checked },
                        shape = RoundedCornerShape(tokens.buttonRadius),
                        color = if (checked) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
                        border = BorderStroke(
                            width = if (checked) 2.dp else 1.dp,
                            color = if (checked) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant,
                        ),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Checkbox(checked = checked, onCheckedChange = null)
                            Spacer(Modifier.width(8.dp))
                            Text(
                                "Saya orang tua/wali menyetujui penggunaan aplikasi latihan ini.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = if (checked) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
                            )
                        }
                    }

                    Button(
                        onClick = { vm.submitConsent(checked) },
                        enabled = !state.isBusy,
                        modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                        shape = RoundedCornerShape(tokens.buttonRadius),
                    ) {
                        if (state.isBusy) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(22.dp),
                                strokeWidth = 2.5.dp,
                                color = MaterialTheme.colorScheme.onPrimary,
                            )
                        } else {
                            Text("Setuju & Lanjut", style = MaterialTheme.typography.bodyLarge)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun StageSelector(
    selectedStage: Stage,
    suggestedStage: Stage,
    onSelectStage: (Stage) -> Unit,
) {
    val tokens = LocalStageTokens.current
    Column(
        modifier = Modifier.fillMaxWidth().selectableGroup(),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Stage.entries.forEach { st ->
            val selected = st == selectedStage
            val badge = if (st == suggestedStage) " [Disarankan]" else ""
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 56.dp)
                    .selectable(selected = selected, role = Role.RadioButton) { onSelectStage(st) },
                shape = RoundedCornerShape(tokens.buttonRadius),
                color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        text = "${StageRules.stageLabel(st)}$badge",
                        color = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
                        style = MaterialTheme.typography.bodyLarge,
                    )
                    RadioButton(selected = selected, onClick = null)
                }
            }
        }
    }
}

@Composable
fun OnboardingO4Stage(state: OnboardingUiState, vm: OnboardingViewModel) {
    val tokens = LocalStageTokens.current
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        OnboardingTopBar(stepLabel = "Langkah 3 · Jenjang") { vm.goTo(AppRoute.O2) }
        Text("Kamu di jenjang mana?", style = MaterialTheme.typography.headlineMedium)
        Text(
            "Tema dan tingkat kesulitan soal akan menyesuaikan pilihanmu.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        ErrorBanner(state.errorMessage)
        StageSelector(
            selectedStage = state.selectedStage,
            suggestedStage = state.suggestedStage,
            onSelectStage = { vm.highlightStage(it) },
        )
        state.stageMismatchHint?.let {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(tokens.buttonRadius),
                color = MaterialTheme.colorScheme.surfaceVariant,
            ) {
                Text(
                    it,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(12.dp),
                )
            }
        }
        Spacer(Modifier.weight(1f))
        Button(
            onClick = { vm.submitStage() },
            enabled = !state.isBusy,
            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            shape = RoundedCornerShape(tokens.buttonRadius),
        ) {
            if (state.isBusy) {
                CircularProgressIndicator(
                    modifier = Modifier.size(22.dp),
                    strokeWidth = 2.5.dp,
                    color = MaterialTheme.colorScheme.onPrimary,
                )
            } else {
                Text("Lanjut", style = MaterialTheme.typography.bodyLarge)
            }
        }
    }
}

@Composable
fun OnboardingO5Grade(state: OnboardingUiState, vm: OnboardingViewModel) {
    val tokens = LocalStageTokens.current
    val grades = StageRules.gradesForStage(state.selectedStage)
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        OnboardingTopBar(stepLabel = "Langkah 4 · Kelas") { vm.goTo(AppRoute.O4) }
        Text("Pilih Kelas (${state.selectedStage.name})", style = MaterialTheme.typography.headlineMedium)
        Text(
            "Pilih kelasmu saat ini agar materi latihan lebih tepat sasaran.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        ErrorBanner(state.errorMessage)
        grades.chunked(2).forEach { pair ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                pair.forEach { g ->
                    Button(
                        onClick = { vm.submitGrade(g) },
                        enabled = !state.isBusy,
                        modifier = Modifier.weight(1f).heightIn(min = 60.dp),
                        shape = RoundedCornerShape(tokens.buttonRadius),
                    ) {
                        Text("Kelas $g", style = MaterialTheme.typography.titleMedium)
                    }
                }
            }
        }
    }
}

@Composable
fun OnboardingO6Profile(state: OnboardingUiState, vm: OnboardingViewModel) {
    val tokens = LocalStageTokens.current
    var name by remember(state.displayName) { mutableStateOf(state.displayName) }
    var selectedAvatar by remember(state.avatarId) { mutableStateOf(state.avatarId) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        OnboardingTopBar(stepLabel = "Langkah 5 · Profil") { vm.goTo(AppRoute.O4) }
        Text("Nama Panggilan & Avatar", style = MaterialTheme.typography.headlineMedium)
        Text(
            "Gunakan nama panggilan 2–20 karakter, bukan nama lengkap.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        ErrorBanner(state.errorMessage)
        OutlinedTextField(
            value = name,
            onValueChange = { name = it },
            label = { Text("Nama panggilan") },
            singleLine = true,
            shape = RoundedCornerShape(tokens.buttonRadius),
            modifier = Modifier.fillMaxWidth(),
        )
        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(tokens.cardRadius),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text("Pilih Avatar", style = MaterialTheme.typography.titleSmall)
                Row(
                    modifier = Modifier.fillMaxWidth().selectableGroup(),
                    horizontalArrangement = Arrangement.SpaceEvenly,
                ) {
                    AVATAR_IDS.take(4).forEach { id ->
                        VectorAvatar(avatarId = id, selected = selectedAvatar == id) { selectedAvatar = id }
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth().selectableGroup(),
                    horizontalArrangement = Arrangement.SpaceEvenly,
                ) {
                    AVATAR_IDS.drop(4).forEach { id ->
                        VectorAvatar(avatarId = id, selected = selectedAvatar == id) { selectedAvatar = id }
                    }
                }
            }
        }
        Spacer(Modifier.weight(1f))
        Button(
            onClick = { vm.submitProfileInfo(name, selectedAvatar) },
            enabled = !state.isBusy,
            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            shape = RoundedCornerShape(tokens.buttonRadius),
        ) {
            if (state.isBusy) {
                CircularProgressIndicator(
                    modifier = Modifier.size(22.dp),
                    strokeWidth = 2.5.dp,
                    color = MaterialTheme.colorScheme.onPrimary,
                )
            } else {
                Text("Lanjut", style = MaterialTheme.typography.bodyLarge)
            }
        }
    }
}

@Composable
fun OnboardingO7Placement(state: OnboardingUiState, vm: OnboardingViewModel) {
    val tokens = LocalStageTokens.current
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        OnboardingTopBar(stepLabel = "Opsional · Penempatan") { vm.goTo(AppRoute.O6) }
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(tokens.cardRadius),
            color = MaterialTheme.colorScheme.primaryContainer,
        ) {
            Column(
                modifier = Modifier.padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    "Tes Penempatan Singkat",
                    style = MaterialTheme.typography.headlineSmall,
                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                )
                Text(
                    "6 soal singkat untuk menentukan level awal. Tanpa skor lulus/gagal dan tanpa EXP.",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                )
            }
        }
        ErrorBanner(state.errorMessage)
        Spacer(Modifier.weight(1f))
        Button(
            onClick = { vm.startPlacement() },
            enabled = !state.isBusy,
            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            shape = RoundedCornerShape(tokens.buttonRadius),
        ) {
            if (state.isBusy) {
                CircularProgressIndicator(
                    modifier = Modifier.size(22.dp),
                    strokeWidth = 2.5.dp,
                    color = MaterialTheme.colorScheme.onPrimary,
                )
            } else {
                Text("Mulai", style = MaterialTheme.typography.bodyLarge)
            }
        }
        OutlinedButton(
            onClick = { vm.skipPlacement() },
            enabled = !state.isBusy,
            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            shape = RoundedCornerShape(tokens.buttonRadius),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        ) {
            Text("Lewati, mulai dari level rekomendasi", style = MaterialTheme.typography.bodyLarge)
        }
    }
}

@Composable
fun PlacementTestScreen(state: OnboardingUiState, vm: OnboardingViewModel) {
    val q = state.placementQuestions.getOrNull(state.placementIndex) ?: return
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        ErrorBanner(state.errorMessage)
        QuestionCard(
            headerText = "Penempatan ${state.placementIndex + 1} dari ${state.placementQuestions.size}",
            promptText = q.promptText,
            options = q.options.orEmpty(),
            onSelectOption = { vm.answerPlacement(it) },
        )
    }
}

@Composable
fun OnboardingO8Ready(state: OnboardingUiState, vm: OnboardingViewModel) {
    val tokens = LocalStageTokens.current
    val startLevel = state.recommendedStartLevel
        ?: state.profile?.stageStates?.firstOrNull { it.stage == state.selectedStage.name }?.startLevel
        ?: 0
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Spacer(Modifier.height(12.dp))
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(tokens.cardRadius),
            color = MaterialTheme.colorScheme.primaryContainer,
        ) {
            Column(
                modifier = Modifier.padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    "Siap Memulai",
                    style = MaterialTheme.typography.headlineMedium,
                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                )
                Text(
                    "Tahap: ${state.selectedStage.name}${state.profile?.grade?.let { " · Kelas $it" }.orEmpty()}",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                )
                Text(
                    "Level awal: Level $startLevel (Gambar Proyektif mulai dari Level 0).",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                )
            }
        }
        ErrorBanner(state.errorMessage)
        Spacer(Modifier.weight(1f))
        Button(
            onClick = { vm.completeOnboarding() },
            enabled = !state.isBusy,
            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            shape = RoundedCornerShape(tokens.buttonRadius),
        ) {
            if (state.isBusy) {
                CircularProgressIndicator(
                    modifier = Modifier.size(22.dp),
                    strokeWidth = 2.5.dp,
                    color = MaterialTheme.colorScheme.onPrimary,
                )
            } else {
                Text("Ke Beranda", style = MaterialTheme.typography.bodyLarge)
            }
        }
    }
}
