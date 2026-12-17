package com.appvkotest

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import com.appvkotest.data.AppRepository
import com.appvkotest.data.CreateSessionResponse
import com.appvkotest.data.NetworkResult
import com.appvkotest.data.OnboardingRequest
import com.appvkotest.data.OnboardingResponse
import com.appvkotest.data.ProfileDto
import com.appvkotest.data.ProgressProfileDto
import com.appvkotest.data.ProgressResponse
import com.appvkotest.data.ProjectiveDrawingResponse
import com.appvkotest.data.QuestionDto
import com.appvkotest.data.StageChangeResponse
import com.appvkotest.data.SubmitAnswerDto
import com.appvkotest.data.SubmitResponse
import com.appvkotest.ui.AppRoute
import com.appvkotest.ui.OnboardingUiState
import com.appvkotest.ui.OnboardingViewModel
import com.appvkotest.ui.TestPlayViewModel
import com.appvkotest.ui.screens.HomeScreen
import com.appvkotest.ui.screens.LevelMapScreen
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
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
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
class D3FlowAndScreenshotTest {

    @get:Rule
    val composeRule = createComposeRule()

    private val testDispatcher = UnconfinedTestDispatcher()
    private val outDir = "../../docs/screenshots/android"

    class FakeD3Repo : AppRepository {
        var failNextSubmit = false
        var submitCallCount = 0
        var lastSubmittedSessionId: String? = null
        val profile = ProfileDto(
            id = "d3-user",
            displayName = "Rani",
            avatarId = "av_0",
            birthYear = 2016,
            stage = "SD",
            grade = 4,
            onboardingStep = "DONE",
            consentStatus = "GRANTED",
        )
        var progress = ProgressResponse(
            userId = "d3-user",
            stage = "SD",
            levels = mapOf("COGNITIVE" to 2, "ACCURACY" to 1, "PROJECTIVE" to 0, "SITUATIONAL" to 1),
            levelStars = mapOf("COGNITIVE" to mapOf("0" to 3, "1" to 2)),
            profile = ProgressProfileDto(155, 2, 0, "Pemula Ceria", "🌱", 35, 140),
        )

        override suspend fun getCachedProfile(): ProfileDto? = profile
        override suspend fun ensureAuthAndFetchProfile(): NetworkResult<ProfileDto> = NetworkResult.Success(profile)
        override suspend fun submitOnboarding(request: OnboardingRequest): NetworkResult<OnboardingResponse> =
            NetworkResult.Success(OnboardingResponse(profile, "DONE"))
        override suspend fun updateGrade(grade: Int): NetworkResult<ProfileDto> = NetworkResult.Success(profile)
        override suspend fun changeStage(stage: String, grade: Int?): NetworkResult<StageChangeResponse> =
            NetworkResult.Success(StageChangeResponse(profile, emptyMap(), "FORWARD", true))
        override suspend fun startPlacementSession(): NetworkResult<CreateSessionResponse> =
            NetworkResult.Success(CreateSessionResponse("p1", "SD", "PLACEMENT", "COGNITIVE", 0, emptyList()))
        override suspend fun submitPlacementAnswers(sessionId: String, answers: List<SubmitAnswerDto>): NetworkResult<SubmitResponse> =
            NetworkResult.Success(SubmitResponse("COGNITIVE", 0, 100.0, true, 1, 0, 0, 1, 0, "Pemula Ceria", false, false, "Pemula Ceria", "ok", 1))
        override suspend fun getProgress(): NetworkResult<ProgressResponse> = NetworkResult.Success(progress)
        override suspend fun startLevelSession(category: String, level: Int, count: Int): NetworkResult<CreateSessionResponse> {
            val timer = if (category == "ACCURACY") 20 else null
            return NetworkResult.Success(
                CreateSessionResponse(
                    sessionId = "sess-$category-$level",
                    stage = "SD",
                    purpose = "LEVEL",
                    category = category,
                    level = level,
                    questions = listOf(
                        QuestionDto("q1", "SD", category, level, if (timer != null) "TIMED_SYMBOL" else "MULTIPLE_CHOICE", "Lanjutkan pola: 2, 4, 6, ...", listOf("7", "8", "9", "10"), timer),
                    ),
                ),
            )
        }
        override suspend fun submitLevelAnswers(sessionId: String, answers: List<SubmitAnswerDto>): NetworkResult<SubmitResponse> {
            submitCallCount++
            lastSubmittedSessionId = sessionId
            if (failNextSubmit) {
                failNextSubmit = false
                return NetworkResult.NetworkFailure(RuntimeException("Timeout"))
            }
            return NetworkResult.Success(
                SubmitResponse("COGNITIVE", 2, 100.0, true, 3, 3, 35, 2, 0, "Pemula Ceria", false, false, "Pemula Ceria", "Hebat!"),
            )
        }
        override suspend fun uploadProjectiveDrawing(level: Int, imageDataUrl: String, strokeCount: Int, drawingMs: Long): NetworkResult<ProjectiveDrawingResponse> =
            NetworkResult.Success(ProjectiveDrawingResponse(true, "d3.png"))
        override suspend fun getJulyDismissedYear(): Int? = null
        override suspend fun dismissJulyReminder(year: Int) {}
    }

    @Before
    fun setup() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun `idempotent retry submit reuses same sessionId and Mode Santai toggles timer visibility`() {
        val repo = FakeD3Repo()
        val testVm = TestPlayViewModel(repo)
        testVm.loadProgress()

        testVm.startLevelSession("ACCURACY", 1)
        assertFalse(testVm.uiState.value.relaxedMode)
        testVm.toggleRelaxedMode()
        assertTrue(testVm.uiState.value.relaxedMode)

        repo.failNextSubmit = true
        testVm.answerCurrentQuestion("8")
        assertTrue(testVm.uiState.value.canRetrySubmit)
        val firstSid = repo.lastSubmittedSessionId

        testVm.submitCurrentSession()
        assertFalse(testVm.uiState.value.canRetrySubmit)
        assertEquals(firstSid, repo.lastSubmittedSessionId)
        assertEquals(2, repo.submitCallCount)
        testVm.cancelTimer()
    }

    @Test
    fun `capture D3 screenshots for Home, LevelMap, QuestionScreen, and ResultScreen`() {
        val repo = FakeD3Repo()
        val onboardingVm = OnboardingViewModel(repo, currentYearProvider = { 2026 })
        val testVm = TestPlayViewModel(repo)
        testVm.loadProgress()

        var currentShot by mutableStateOf<@Composable () -> Unit>({})
        composeRule.setContent {
            StageThemeProvider(stage = Stage.SD, darkTheme = false) {
                Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                    Box(modifier = Modifier.padding(20.dp)) {
                        currentShot()
                    }
                }
            }
        }

        // 1. Home
        currentShot = {
            val oState by onboardingVm.uiState.collectAsState()
            val tState by testVm.uiState.collectAsState()
            HomeScreen(oState, tState, onboardingVm, testVm, onOpenLevelMap = {}, onStartLevel = { _, _ -> })
        }
        composeRule.waitForIdle()
        composeRule.onNodeWithText("Level profil 2").assertExists()
        composeRule.onRoot().captureRoboImage("$outDir/D3-Home-SD.png")

        // 2. LevelMap
        currentShot = {
            LevelMapScreen(
                categoryCode = "COGNITIVE",
                unlockedLevel = 2,
                starsMap = mapOf("0" to 3, "1" to 2),
                onBack = {},
                onSelectLevel = {},
            )
        }
        composeRule.waitForIdle()
        composeRule.onNodeWithText("🔒 Lv 3\nTerkunci").assertExists()
        composeRule.onRoot().captureRoboImage("$outDir/D3-LevelMap-SD.png")

        // 3. QuestionScreen (ACCURACY with timer + Mode Santai button)
        testVm.startLevelSession("ACCURACY", 1)
        currentShot = {
            val tState by testVm.uiState.collectAsState()
            QuestionScreen(tState, testVm, onBackToMap = {}, onResultReady = {})
        }
        composeRule.waitForIdle()
        composeRule.onNodeWithText("Mode Santai").assertExists()
        composeRule.onRoot().captureRoboImage("$outDir/D3-Question-ACCURACY.png")
        testVm.answerCurrentQuestion("8")
        testVm.cancelTimer()

        // 4. ResultScreen
        currentShot = {
            val oState by onboardingVm.uiState.collectAsState()
            val tState by testVm.uiState.collectAsState()
            ResultScreen(oState, tState, onBackToMap = {}, onBackToHome = {})
        }
        composeRule.waitForIdle()
        composeRule.onNodeWithText("Perolehan: +35 EXP").assertExists()
        composeRule.onRoot().captureRoboImage("$outDir/D3-Result-SD.png")
    }
}
