package com.appvkotest

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import com.appvkotest.data.ProfileDto
import com.appvkotest.ui.AppRoute
import com.appvkotest.ui.OnboardingUiState
import com.appvkotest.ui.OnboardingViewModel
import com.appvkotest.ui.screens.OnboardingO2BirthYear
import com.appvkotest.ui.screens.OnboardingO3Consent
import com.appvkotest.ui.screens.OnboardingO4Stage
import com.appvkotest.ui.screens.OnboardingO6Profile
import com.appvkotest.ui.screens.OnboardingO8Ready
import com.appvkotest.ui.screens.SettingsScreen
import com.appvkotest.ui.screens.StageChangeConfirmScreen
import com.appvkotest.ui.theme.Stage
import com.appvkotest.ui.theme.StageThemeProvider
import com.github.takahirom.roborazzi.captureRoboImage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w412dp-h915dp-xxhdpi")
@OptIn(ExperimentalCoroutinesApi::class)
class ScreenshotRoborazziTest {

    @get:Rule
    val composeRule = createComposeRule()

    private val testDispatcher = UnconfinedTestDispatcher()
    private val outDir = "../../docs/screenshots/android"

    @Before
    fun setup() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    private fun makeVm(): OnboardingViewModel {
        val repo = OnboardingJvmFlowTest.FakeFlowRepo(
            ProfileDto(id = "shot-1", displayName = "Rani", birthYear = 2000, stage = "SD", grade = 4, onboardingStep = "DONE", consentStatus = "NOT_REQUIRED"),
        )
        return OnboardingViewModel(repo, currentYearProvider = { 2026 })
    }

    @Composable
    private fun ThemedShotHost(stage: Stage, dark: Boolean, fontScale: Float = 1f, content: @Composable () -> Unit) {
        val baseDensity = LocalDensity.current
        CompositionLocalProvider(LocalDensity provides Density(baseDensity.density, fontScale = fontScale)) {
            StageThemeProvider(stage = stage, darkTheme = dark) {
                Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                    Box(modifier = Modifier.padding(20.dp)) {
                        content()
                    }
                }
            }
        }
    }

    @Test
    fun capture_all_themes_and_onboarding_screens() {
        val vm = makeVm()
        var currentShot by mutableStateOf<@Composable () -> Unit>({})

        composeRule.setContent {
            currentShot()
        }

        fun snap(filename: String, content: @Composable () -> Unit) {
            currentShot = content
            composeRule.waitForIdle()
            composeRule.onRoot().captureRoboImage("$outDir/$filename")
        }

        // 1. O2, O3, O8
        snap("O2-SD-light.png") {
            ThemedShotHost(Stage.SD, dark = false) {
                OnboardingO2BirthYear(initialYear = 2016, errorMessage = null, onBack = {}, onNext = {})
            }
        }

        snap("O3-SD-light.png") {
            ThemedShotHost(Stage.SD, dark = false) {
                OnboardingO3Consent(
                    state = OnboardingUiState(route = AppRoute.O3, gateHoldPassed = true, gateWords = "tiga puluh tujuh"),
                    vm = vm,
                )
            }
        }

        snap("O8-SD-light.png") {
            ThemedShotHost(Stage.SD, dark = false) {
                OnboardingO8Ready(
                    state = OnboardingUiState(route = AppRoute.O8, selectedStage = Stage.SD, recommendedStartLevel = 1),
                    vm = vm,
                )
            }
        }

        // 2. O4 for each stage (light & dark; SMA is always dark)
        for (stage in Stage.entries) {
            val modes = if (stage == Stage.SMA) listOf(true) else listOf(false, true)
            for (dark in modes) {
                val modeName = if (dark) "dark" else "light"
                snap("O4-${stage.name}-$modeName.png") {
                    ThemedShotHost(stage, dark = dark) {
                        OnboardingO4Stage(
                            state = OnboardingUiState(route = AppRoute.O4, selectedStage = stage, suggestedStage = stage),
                            vm = vm,
                        )
                    }
                }
            }
        }

        // 3. O4 and O6 at fontScale 2.0
        snap("O4-SD-fontScale2.0.png") {
            ThemedShotHost(Stage.SD, dark = false, fontScale = 2.0f) {
                OnboardingO4Stage(
                    state = OnboardingUiState(route = AppRoute.O4, selectedStage = Stage.SD, suggestedStage = Stage.SD),
                    vm = vm,
                )
            }
        }

        snap("O6-SD-fontScale2.0.png") {
            ThemedShotHost(Stage.SD, dark = false, fontScale = 2.0f) {
                OnboardingO6Profile(
                    state = OnboardingUiState(route = AppRoute.O6, selectedStage = Stage.SD, displayName = "Rani"),
                    vm = vm,
                )
            }
        }

        // 4. Settings > Ubah Tahap & Cooldown error state
        snap("Settings-UbahTahap.png") {
            ThemedShotHost(Stage.SD, dark = false) {
                SettingsScreen(
                    state = OnboardingUiState(
                        route = AppRoute.SETTINGS,
                        selectedStage = Stage.SD,
                        profile = ProfileDto(id = "s", stage = "SD", grade = 4, onboardingStep = "DONE", consentStatus = "NOT_REQUIRED"),
                    ),
                    vm = vm,
                )
            }
        }

        snap("Settings-Cooldown.png") {
            ThemedShotHost(Stage.SD, dark = false) {
                StageChangeConfirmScreen(
                    state = OnboardingUiState(
                        route = AppRoute.STAGE_CONFIRM,
                        selectedStage = Stage.SD,
                        pendingTargetStage = Stage.SMP,
                        errorMessage = "Tahap baru dapat diubah kembali setelah jeda 30 hari. Dapat diubah lagi pada: 2027-01-01",
                    ),
                    vm = vm,
                )
            }
        }

        // 5. D1 5-theme gallery (light & dark; SMA is always dark)
        for (stage in Stage.entries) {
            val modes = if (stage == Stage.SMA) listOf(true) else listOf(false, true)
            for (dark in modes) {
                val modeName = if (dark) "dark" else "light"
                snap("ThemeGallery-${stage.name}-$modeName.png") {
                    ThemedShotHost(stage, dark = dark) {
                        OnboardingO4Stage(
                            state = OnboardingUiState(route = AppRoute.O4, selectedStage = stage, suggestedStage = stage),
                            vm = vm,
                        )
                    }
                }
            }
        }
    }
}
