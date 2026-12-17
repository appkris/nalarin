package com.appvkotest

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import com.appvkotest.ui.OnboardingViewModel
import com.appvkotest.ui.TestPlayViewModel
import com.appvkotest.ui.components.DrawStroke
import com.appvkotest.ui.components.ProjectiveBitmapExporter
import com.appvkotest.ui.components.ProjectiveCanvasPanel
import com.appvkotest.ui.components.TtsController
import com.appvkotest.ui.screens.HomeScreen
import com.appvkotest.ui.screens.QuestionScreen
import com.appvkotest.ui.screens.ResultScreen
import com.appvkotest.ui.theme.Stage
import com.appvkotest.ui.theme.StageThemeProvider
import com.github.takahirom.roborazzi.captureRoboImage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.math.max

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w412dp-h915dp-xxhdpi")
@OptIn(ExperimentalCoroutinesApi::class)
class D4ProjectiveAndTtsTest {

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

    @Test
    fun `TTS auto-speak is enabled ONLY for SD grades 1 and 2`() {
        assertTrue(TtsController.isAutoSpeakDefault(Stage.SD, 1))
        assertTrue(TtsController.isAutoSpeakDefault(Stage.SD, 2))
        assertFalse(TtsController.isAutoSpeakDefault(Stage.SD, 3))
        assertFalse(TtsController.isAutoSpeakDefault(Stage.SMP, 7))
        assertFalse(TtsController.isAutoSpeakDefault(Stage.SMA, 10))
        assertFalse(TtsController.isAutoSpeakDefault(Stage.KULIAH, null))
        assertFalse(TtsController.isAutoSpeakDefault(Stage.KERJA, null))
    }

    @Test
    fun `ProjectiveBitmapExporter exports white-background PNG capped at 1024px`() {
        val strokes = listOf(
            DrawStroke(Color(0xFFDC2626), 8f, listOf(Offset(10f, 10f), Offset(200f, 200f))),
        )
        val dataUrl = ProjectiveBitmapExporter.renderToWhiteBgPngDataUrl(strokes, IntSize(2048, 1536), maxSidePx = 1024)
        assertTrue(dataUrl.startsWith("data:image/png;base64,"))

        val bytes = Base64.decode(dataUrl.removePrefix("data:image/png;base64,"), Base64.DEFAULT)
        val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        assertTrue(max(bmp.width, bmp.height) <= 1024)
        assertTrue(bmp.getPixel(0, 0) == android.graphics.Color.WHITE)
    }

    @Test
    fun `ProjectiveCanvas accessibility, 56dp controls, fontScale 2_0, and 5-stage Home screenshots`() {
        val repo = D3FlowAndScreenshotTest.FakeD3Repo()
        val onboardingVm = OnboardingViewModel(repo, currentYearProvider = { 2026 })
        val testVm = TestPlayViewModel(repo)
        testVm.loadProgress()

        var currentShot by mutableStateOf<@Composable () -> Unit>({})
        composeRule.setContent { currentShot() }

        fun snap(filename: String, stage: Stage, dark: Boolean, fontScale: Float = 1f, content: @Composable () -> Unit) {
            currentShot = {
                val baseDensity = LocalDensity.current
                CompositionLocalProvider(LocalDensity provides Density(baseDensity.density, fontScale = fontScale)) {
                    StageThemeProvider(stage = stage, darkTheme = dark) {
                        Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                            Box(modifier = Modifier.padding(20.dp)) { content() }
                        }
                    }
                }
            }
            composeRule.waitForIdle()
            composeRule.onRoot().captureRoboImage("$outDir/$filename")
        }

        // 1. ProjectiveCanvas panel: verify contentDescription, disabled Done button, >= 56dp controls
        snap("D4-ProjectiveCanvas-SD.png", Stage.SD, dark = false) {
            ProjectiveCanvasPanel(onFinish = { _, _, _ -> })
        }
        composeRule.onNodeWithContentDescription("Area menggambar").assertExists()
        composeRule.onNodeWithContentDescription("Warna Merah").assertExists()
        composeRule.onNodeWithText("Selesai Menggambar").assertIsNotEnabled()

        val clickables = composeRule.onAllNodes(hasClickAction()).fetchSemanticsNodes()
        for (i in clickables.indices) {
            composeRule.onAllNodes(hasClickAction())[i].assertHeightIsAtLeast(56.dp)
        }

        // 2. QuestionScreen at fontScale 2.0 (with TTS controls)
        testVm.startLevelSession("COGNITIVE", 0)
        snap("D4-Question-SD-fontScale2.0.png", Stage.SD, dark = false, fontScale = 2.0f) {
            val tState by testVm.uiState.collectAsState()
            QuestionScreen(tState, testVm, stage = Stage.SD, grade = 1, onBackToMap = {}, onResultReady = {})
        }
        composeRule.onNodeWithContentDescription("Bacakan soal dengan suara").assertExists()

        // 3. Home across all 5 stages (light/dark)
        val stageThemes = listOf(
            Stage.SD to true,
            Stage.SMP to false,
            Stage.SMA to true,
            Stage.KULIAH to false,
            Stage.KERJA to false,
        )
        for ((st, dark) in stageThemes) {
            val mode = if (dark) "dark" else "light"
            snap("D4-Home-${st.name}-$mode.png", st, dark = dark) {
                val oState by onboardingVm.uiState.collectAsState()
                val tState by testVm.uiState.collectAsState()
                HomeScreen(oState.copy(selectedStage = st), tState, onboardingVm, testVm, onOpenLevelMap = {}, onStartLevel = { _, _ -> })
            }
        }

        // 4. ResultScreen in KERJA theme
        testVm.answerCurrentQuestion("8")
        snap("D4-Result-KERJA-light.png", Stage.KERJA, dark = false) {
            val oState by onboardingVm.uiState.collectAsState()
            val tState by testVm.uiState.collectAsState()
            ResultScreen(oState.copy(selectedStage = Stage.KERJA), tState, onBackToMap = {}, onBackToHome = {})
        }
    }
}
