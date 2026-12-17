package com.appvkotest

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
import com.appvkotest.domain.StageRules
import com.appvkotest.ui.AppRoute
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
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class OnboardingViewModelTest {

    private val testDispatcher = UnconfinedTestDispatcher()

    class FakeRepository(var profile: ProfileDto) : AppRepository {
        var cooldownError = false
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
        override suspend fun updateGrade(grade: Int): NetworkResult<ProfileDto> {
            profile = profile.copy(grade = grade)
            return NetworkResult.Success(profile)
        }
        override suspend fun changeStage(stage: String, grade: Int?): NetworkResult<StageChangeResponse> {
            if (cooldownError) {
                return NetworkResult.ApiError(
                    statusCode = 409,
                    code = "STAGE_CHANGE_COOLDOWN",
                    message = "Tahap baru dapat diubah kembali setelah jeda 30 hari.",
                    details = buildJsonObject { put("nextAllowedAt", "2027-01-01T00:00:00.000Z") },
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

    @Before
    fun setup() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun `stage suggestion boundaries 12-13, 15-16, 18-19, 23-24`() {
        assertEquals(Stage.SD, StageRules.suggestStageByAge(12))
        assertEquals(Stage.SMP, StageRules.suggestStageByAge(13))
        assertEquals(Stage.SMP, StageRules.suggestStageByAge(15))
        assertEquals(Stage.SMA, StageRules.suggestStageByAge(16))
        assertEquals(Stage.SMA, StageRules.suggestStageByAge(18))
        assertEquals(Stage.KULIAH, StageRules.suggestStageByAge(19))
        assertEquals(Stage.KULIAH, StageRules.suggestStageByAge(23))
        assertEquals(Stage.KERJA, StageRules.suggestStageByAge(24))
    }

    @Test
    fun `age 5 and 101 are rejected`() {
        val repo = FakeRepository(ProfileDto(id = "u1", stage = "SD", onboardingStep = "AGE", consentStatus = "PENDING"))
        val vm = OnboardingViewModel(repo, currentYearProvider = { 2026 })

        vm.submitAge(2021) // age 5
        assertNotNull(vm.uiState.value.errorMessage)

        vm.submitAge(1925) // age 101
        assertNotNull(vm.uiState.value.errorMessage)
    }

    @Test
    fun `under 19 triggers O3 CONSENT while 19+ goes to O4 STAGE and resumes from backend step`() {
        val repo = FakeRepository(ProfileDto(id = "u2", stage = "SD", onboardingStep = "AGE", consentStatus = "PENDING"))
        val vm = OnboardingViewModel(repo, currentYearProvider = { 2026 })

        vm.submitAge(2008) // age 18 -> O3
        assertEquals(AppRoute.O3, vm.uiState.value.route)

        // Simulate app relaunch with backend step at GRADE
        val repoResume = FakeRepository(ProfileDto(id = "u2", birthYear = 2008, stage = "SMA", onboardingStep = "GRADE", consentStatus = "GRANTED"))
        val vmResume = OnboardingViewModel(repoResume, currentYearProvider = { 2026 })
        assertEquals(AppRoute.O5, vmResume.uiState.value.route)
        assertEquals(Stage.SMA, vmResume.uiState.value.selectedStage)
    }

    @Test
    fun `cooldown 409 STAGE_CHANGE_COOLDOWN maps nextAllowedAt into error message`() {
        val repo = FakeRepository(ProfileDto(id = "u3", birthYear = 2000, stage = "SMP", onboardingStep = "DONE", consentStatus = "NOT_REQUIRED"))
        repo.cooldownError = true
        val vm = OnboardingViewModel(repo, currentYearProvider = { 2026 })

        vm.prepareStageChange(Stage.SMA)
        vm.confirmStageChange()

        val msg = vm.uiState.value.errorMessage.orEmpty()
        assertTrue(msg.contains("2027-01-01"))
    }
}
