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
import com.appvkotest.domain.StageRules
import com.appvkotest.ui.AppRoute
import com.appvkotest.ui.OnboardingUiState
import com.appvkotest.ui.OnboardingViewModel
import com.appvkotest.ui.components.VectorAvatar
import com.appvkotest.ui.theme.LocalStageTokens
import com.appvkotest.ui.theme.Stage

@Composable
fun HomeStubScreen(state: OnboardingUiState, vm: OnboardingViewModel) {
    val tokens = LocalStageTokens.current
    val stage = state.selectedStage
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                VectorAvatar(avatarId = state.avatarId, size = 48.dp)
                Column {
                    Text(state.profile?.displayName ?: "Pengguna", style = MaterialTheme.typography.titleLarge)
                    Text(
                        "${stage.name}${state.profile?.grade?.let { " · Kelas $it" }.orEmpty()}",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            OutlinedButton(
                onClick = {
                    vm.resetGate()
                    vm.goTo(AppRoute.SETTINGS)
                },
                modifier = Modifier.heightIn(min = 56.dp),
                shape = RoundedCornerShape(tokens.buttonRadius),
            ) {
                Text("Pengaturan")
            }
        }

        if (state.showJulyBanner) {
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
                                vm.resetGate()
                                vm.goTo(AppRoute.SETTINGS)
                            },
                            modifier = Modifier.weight(1f).heightIn(min = 56.dp),
                            shape = RoundedCornerShape(tokens.buttonRadius),
                        ) {
                            Text("Perbarui kelas")
                        }
                        OutlinedButton(
                            onClick = { vm.dismissJulyBanner() },
                            modifier = Modifier.heightIn(min = 56.dp),
                            shape = RoundedCornerShape(tokens.buttonRadius),
                        ) {
                            Text("Tutup")
                        }
                    }
                }
            }
        }

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(tokens.cardRadius),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        ) {
            Text(
                "Beranda sementara (D2). Layar Beranda penuh, LevelMap, dan Tes akan dibangun pada D3.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(16.dp),
            )
        }
    }
}

@Composable
fun SettingsScreen(state: OnboardingUiState, vm: OnboardingViewModel) {
    val tokens = LocalStageTokens.current
    val isChild = state.profile?.consentStatus == "GRANTED" || state.profile?.consentStatus == "PENDING"
    var gatePassed by remember(state.route) { mutableStateOf(!isChild) }

    Column(
        modifier = Modifier.verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        BackButton { vm.goTo(AppRoute.HOME_STUB) }

        if (!gatePassed) {
            ParentalGateChallenge(
                title = "Pengaturan (Orang Tua)",
                gateHoldPassed = state.gateHoldPassed,
                gateWords = state.gateWords,
                errorMessage = state.errorMessage,
                onHoldPassed = { vm.markGateHoldPassed() },
                onVerifyNumber = { input ->
                    val ok = vm.verifyGateAnswer(input)
                    if (ok) gatePassed = true
                    ok
                },
            ) {}
            return
        }

        Text("Tahap dan Kelas", style = MaterialTheme.typography.headlineMedium)
        ErrorBanner(state.errorMessage)

        val grades = StageRules.gradesForStage(state.selectedStage)
        if (grades.isNotEmpty()) {
            Text("Perbarui Kelas (Tanpa Jeda)", style = MaterialTheme.typography.titleLarge)
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                grades.take(3).forEach { g ->
                    OutlinedButton(
                        onClick = { vm.updateGradeOnly(g) },
                        modifier = Modifier.weight(1f).heightIn(min = 56.dp),
                        shape = RoundedCornerShape(tokens.buttonRadius),
                    ) {
                        Text("Kls $g")
                    }
                }
            }
            if (grades.size > 3) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    grades.drop(3).forEach { g ->
                        OutlinedButton(
                            onClick = { vm.updateGradeOnly(g) },
                            modifier = Modifier.weight(1f).heightIn(min = 56.dp),
                            shape = RoundedCornerShape(tokens.buttonRadius),
                        ) {
                            Text("Kls $g")
                        }
                    }
                }
            }
        }

        Text("Ubah Tahap (Jeda 30 Hari)", style = MaterialTheme.typography.titleLarge)
        Stage.entries.filter { it != state.selectedStage }.forEach { target ->
            OutlinedButton(
                onClick = { vm.prepareStageChange(target) },
                modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                shape = RoundedCornerShape(tokens.buttonRadius),
            ) {
                Text("Pindah ke ${StageRules.stageLabel(target)}", style = MaterialTheme.typography.bodyLarge)
            }
        }
    }
}

@Composable
fun StageChangeConfirmScreen(state: OnboardingUiState, vm: OnboardingViewModel) {
    val tokens = LocalStageTokens.current
    val target = state.pendingTargetStage ?: return
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Pindah ke ${target.name}?", style = MaterialTheme.typography.headlineMedium)
        ErrorBanner(state.errorMessage)
        Text("Tetap: EXP dan level profil, lencana & riwayat, progres tahap lama.", style = MaterialTheme.typography.bodyMedium)
        Text("Berubah: Soal & gaya tampilan, level awal tahap baru, nama peringkat.", style = MaterialTheme.typography.bodyMedium)
        Text("Tahap baru dapat diubah lagi setelah 30 hari.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Button(
            onClick = { vm.confirmStageChange() },
            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            shape = RoundedCornerShape(tokens.buttonRadius),
        ) {
            Text("Ya, pindah", style = MaterialTheme.typography.bodyLarge)
        }
        OutlinedButton(
            onClick = { vm.goTo(AppRoute.SETTINGS) },
            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            shape = RoundedCornerShape(tokens.buttonRadius),
        ) {
            Text("Batal", style = MaterialTheme.typography.bodyLarge)
        }
    }
}

@Composable
fun StageDoneScreen(state: OnboardingUiState, vm: OnboardingViewModel) {
    val tokens = LocalStageTokens.current
    val isForward = state.stageChangeDirection == "FORWARD"
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(
            text = if (isForward) "Selamat naik ke ${state.selectedStage.name}!" else "Tahap diperbarui ke ${state.selectedStage.name}",
            style = MaterialTheme.typography.headlineMedium,
        )
        Text(
            text = if (isForward) "Petualangan baru di tahap ${state.selectedStage.name} menantimu." else "Pengaturan tahap telah disimpan.",
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Button(
            onClick = { vm.goTo(AppRoute.HOME_STUB) },
            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            shape = RoundedCornerShape(tokens.buttonRadius),
        ) {
            Text("Ke Beranda", style = MaterialTheme.typography.bodyLarge)
        }
    }
}
