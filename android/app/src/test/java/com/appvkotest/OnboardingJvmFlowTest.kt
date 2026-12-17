package com.appvkotest

import android.content.Context
import android.view.accessibility.AccessibilityManager
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import com.appvkotest.data.AppRepository
import com.appvkotest.data.CreateSessionResponse
import com.appvkotest.data.NetworkResult
import com.appvkotest.data.OnboardingRequest
import com.appvkotest.data.OnboardingResponse
import com.appvkotest.data.ProfileDto
import com.appvkotest.data.ProgressProfileDto
import com.appvkotest.data.ProgressResponse
import com.appvkotest.data.ProjectiveDrawingResponse
import com.appvkotest.data.StageChangeResponse
import com.appvkotest.data.SubmitAnswerDto
import com.appvkotest.data.SubmitResponse
import com.appvkotest.ui.OnboardingViewModel
import com.appvkotest.ui.theme.Stage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w412dp-h915dp-xxhdpi")
@OptIn(ExperimentalCoroutinesApi::class)
class OnboardingJvmFlowTest {

    @get:Rule
    val composeRule = createComposeRule()

    private val testDispatcher = UnconfinedTestDispatcher()

    @Before
    fun setup() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    class FakeFlowRepo(var profile: ProfileDto) : AppRepository {
        var cooldownActive = false
        override suspend fun getCachedProfile(): ProfileDto? = null
        override suspend fun ensureAuthAndFetchProfile(): NetworkResult<ProfileDto> = NetworkResult.Success(profile)
        override suspend fun submitOnboarding(request: OnboardingRequest): NetworkResult<OnboardingResponse> {
            val next = when (request.step) {
                "AGE" -> if (2026 - (request.birthYear ?: 2000) < 19) "CONSENT" else "STAGE"
                "CONSENT" -> "STAGE"
                "STAGE" -> if (request.stage in listOf("SD", "SMP", "SMA")) "GRADE" else "PROFILE"
                "GRADE" -> "PROFILE"
                "PROFILE" -> "PLACEMENT"
                else -> "DONE"
            }
            profile = profile.copy(
                birthYear = request.birthYear ?: profile.birthYear,
                stage = request.stage ?: profile.stage,
                grade = request.grade ?: profile.grade,
                displayName = request.displayName ?: profile.displayName,
                onboardingStep = next,
            )
            return NetworkResult.Success(OnboardingResponse(profile, next))
        }
        override suspend fun updateGrade(grade: Int): NetworkResult<ProfileDto> = NetworkResult.Success(profile.copy(grade = grade))
        override suspend fun changeStage(stage: String, grade: Int?): NetworkResult<StageChangeResponse> {
            if (cooldownActive) {
                return NetworkResult.ApiError(
                    409,
                    "STAGE_CHANGE_COOLDOWN",
                    "Tahap baru dapat diubah kembali setelah jeda 30 hari.",
                    buildJsonObject { put("nextAllowedAt", "2027-01-01T00:00:00.000Z") },
                )
            }
            profile = profile.copy(stage = stage, grade = grade)
            return NetworkResult.Success(StageChangeResponse(profile, emptyMap(), "FORWARD", true))
        }
        override suspend fun startPlacementSession(): NetworkResult<CreateSessionResponse> =
            NetworkResult.Success(CreateSessionResponse("s1", profile.stage, "PLACEMENT", "COGNITIVE", 0, emptyList()))
        override suspend fun submitPlacementAnswers(sessionId: String, answers: List<SubmitAnswerDto>): NetworkResult<SubmitResponse> =
            NetworkResult.Success(SubmitResponse("COGNITIVE", 0, 100.0, true, 1, 0, 0, 1, 0, "Pemula", false, false, "Pemula", "ok", 1))
        override suspend fun getProgress(): NetworkResult<ProgressResponse> =
            NetworkResult.Success(ProgressResponse(profile.id, profile.stage, emptyMap(), emptyMap(), ProgressProfileDto(0, 1, 0, "Pemula", null, 0, 120)))
        override suspend fun startLevelSession(category: String, level: Int, count: Int): NetworkResult<CreateSessionResponse> =
            NetworkResult.Success(CreateSessionResponse("s1", profile.stage, "LEVEL", category, level, emptyList()))
        override suspend fun submitLevelAnswers(sessionId: String, answers: List<SubmitAnswerDto>): NetworkResult<SubmitResponse> =
            NetworkResult.Success(SubmitResponse("COGNITIVE", 0, 100.0, true, 1, 3, 55, 1, 0, "Pemula", false, false, "Pemula", "ok"))
        override suspend fun uploadProjectiveDrawing(level: Int, imageDataUrl: String, strokeCount: Int, drawingMs: Long): NetworkResult<ProjectiveDrawingResponse> =
            NetworkResult.Success(ProjectiveDrawingResponse(true, "test.png"))
        override suspend fun getJulyDismissedYear(): Int? = null
        override suspend fun dismissJulyReminder(year: Int) {}
    }

    @Test
    fun `resumes from last backend step and enforces min 56dp touch targets`() {
        val repo = FakeFlowRepo(ProfileDto(id = "u-resume", birthYear = 2000, stage = "SMP", onboardingStep = "STAGE", consentStatus = "NOT_REQUIRED"))
        val vm = OnboardingViewModel(repo, currentYearProvider = { 2026 })

        composeRule.setContent {
            val state by vm.uiState.collectAsState()
            AppVkoTestRoot(state = state, vm = vm)
        }

        composeRule.onNodeWithText("Kamu di jenjang mana?").assertExists()

        // Verify all clickable buttons on O4 meet >= 56dp height
        val clickables = composeRule.onAllNodes(hasClickAction()).fetchSemanticsNodes()
        for (i in clickables.indices) {
            composeRule.onAllNodes(hasClickAction())[i].assertHeightIsAtLeast(56.dp)
        }
    }

    @Test
    fun `under 19 triggers O3 and simulated accessibility uses double-tap gate`() {
        val ctx = ApplicationProvider.getApplicationContext<Context>()
        val am = ctx.getSystemService(Context.ACCESSIBILITY_SERVICE) as AccessibilityManager
        shadowOf(am).setEnabled(true)
        shadowOf(am).setTouchExplorationEnabled(true)

        val repo = FakeFlowRepo(ProfileDto(id = "u-child", stage = "SD", onboardingStep = "AGE", consentStatus = "PENDING"))
        val vm = OnboardingViewModel(repo, currentYearProvider = { 2026 })

        composeRule.setContent {
            val state by vm.uiState.collectAsState()
            AppVkoTestRoot(state = state, vm = vm)
        }

        composeRule.onNodeWithText("Mulai").performClick()
        composeRule.mainClock.advanceTimeBy(500)
        composeRule.waitForIdle()
        composeRule.onNodeWithText("Tahun Lahir").assertExists()
        composeRule.onNodeWithText("Lanjut").performClick() // default age 8 (< 19) -> O3
        composeRule.waitForIdle()
        org.junit.Assert.assertEquals(com.appvkotest.ui.AppRoute.O3, vm.uiState.value.route)
        composeRule.mainClock.advanceTimeBy(1000)
        composeRule.waitForIdle()

        composeRule.onNodeWithText("Persetujuan Orang Tua").assertExists()
        composeRule.onNodeWithText("Konfirmasi Ketuk Dua Kali (0/2)").performClick()
        composeRule.onNodeWithText("Konfirmasi Ketuk Dua Kali (1/2)").performClick()
        composeRule.onNodeWithText("Verifikasi Angka").assertExists()
    }

    @Test
    fun `cooldown 409 displays nextAllowedAt date in StageChangeConfirmScreen`() {
        val repo = FakeFlowRepo(ProfileDto(id = "u-cd", birthYear = 2000, stage = "SD", onboardingStep = "DONE", consentStatus = "NOT_REQUIRED"))
        repo.cooldownActive = true
        val vm = OnboardingViewModel(repo, currentYearProvider = { 2026 })

        composeRule.setContent {
            val state by vm.uiState.collectAsState()
            AppVkoTestRoot(state = state, vm = vm)
        }

        vm.prepareStageChange(Stage.SMP)
        composeRule.onNodeWithText("Pindah ke SMP?").assertExists()
        composeRule.onNodeWithText("Ya, pindah").performClick()
        composeRule.onNodeWithText("Tahap baru dapat diubah kembali setelah jeda 30 hari. Dapat diubah lagi pada: 2027-01-01").assertExists()
    }
}
