package com.appvkotest

import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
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
import org.junit.Rule
import org.junit.Test

class OnboardingUiTest {

    @get:Rule
    val composeRule = createComposeRule()

    private class FakeUiRepo : AppRepository {
        var p = ProfileDto(id = "ui-1", stage = "SD", onboardingStep = "AGE", consentStatus = "PENDING")
        override suspend fun getCachedProfile(): ProfileDto? = null
        override suspend fun ensureAuthAndFetchProfile(): NetworkResult<ProfileDto> = NetworkResult.Success(p)
        override suspend fun submitOnboarding(request: OnboardingRequest): NetworkResult<OnboardingResponse> {
            val next = when (request.step) {
                "AGE" -> "STAGE"
                "STAGE" -> "PROFILE"
                "PROFILE" -> "PLACEMENT"
                else -> "DONE"
            }
            p = p.copy(
                birthYear = request.birthYear ?: p.birthYear,
                stage = request.stage ?: p.stage,
                displayName = request.displayName ?: p.displayName,
                onboardingStep = next,
            )
            return NetworkResult.Success(OnboardingResponse(p, next))
        }
        override suspend fun updateGrade(grade: Int): NetworkResult<ProfileDto> = NetworkResult.Success(p)
        override suspend fun changeStage(stage: String, grade: Int?): NetworkResult<StageChangeResponse> =
            NetworkResult.Success(StageChangeResponse(p, emptyMap(), "FORWARD", true))
        override suspend fun startPlacementSession(): NetworkResult<CreateSessionResponse> =
            NetworkResult.Success(CreateSessionResponse("s1", "KULIAH", "PLACEMENT", "COGNITIVE", 0, emptyList()))
        override suspend fun submitPlacementAnswers(sessionId: String, answers: List<SubmitAnswerDto>): NetworkResult<SubmitResponse> =
            NetworkResult.Success(SubmitResponse("COGNITIVE", 0, 100.0, true, 1, 0, 0, 1, 0, "Dasar", false, false, "Dasar", "ok", 4))
        override suspend fun getProgress(): NetworkResult<ProgressResponse> =
            NetworkResult.Success(ProgressResponse(p.id, p.stage, emptyMap(), emptyMap(), ProgressProfileDto(0, 1, 0, "Dasar", null, 0, 120)))
        override suspend fun startLevelSession(category: String, level: Int, count: Int): NetworkResult<CreateSessionResponse> =
            NetworkResult.Success(CreateSessionResponse("s1", p.stage, "LEVEL", category, level, emptyList()))
        override suspend fun submitLevelAnswers(sessionId: String, answers: List<SubmitAnswerDto>): NetworkResult<SubmitResponse> =
            NetworkResult.Success(SubmitResponse("COGNITIVE", 0, 100.0, true, 1, 3, 55, 1, 0, "Dasar", false, false, "Dasar", "ok"))
        override suspend fun uploadProjectiveDrawing(level: Int, imageDataUrl: String, strokeCount: Int, drawingMs: Long): NetworkResult<ProjectiveDrawingResponse> =
            NetworkResult.Success(ProjectiveDrawingResponse(true, "test.png"))
        override suspend fun getJulyDismissedYear(): Int? = null
        override suspend fun dismissJulyReminder(year: Int) {}
    }

    @Test
    fun onboarding_O1_to_O2_navigation_works() {
        val vm = OnboardingViewModel(FakeUiRepo(), currentYearProvider = { 2026 })
        composeRule.setContent {
            val state by vm.uiState.collectAsState()
            AppVkoTestRoot(state = state, vm = vm)
        }
        composeRule.onNodeWithText("Mulai").performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithText("Tahun Lahir").assertExists()
    }
}
