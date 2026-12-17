package com.appvkotest

import com.appvkotest.data.AppRepository
import com.appvkotest.data.CategorySummaryDto
import com.appvkotest.data.CreateSessionResponse
import com.appvkotest.data.HistoryResponse
import com.appvkotest.data.HistorySessionDto
import com.appvkotest.data.NetworkResult
import com.appvkotest.data.OnboardingRequest
import com.appvkotest.data.OnboardingResponse
import com.appvkotest.data.ProfileDto
import com.appvkotest.data.ProgressProfileDto
import com.appvkotest.data.ProgressResponse
import com.appvkotest.data.ProjectiveDrawingResponse
import com.appvkotest.data.QuestionDto
import com.appvkotest.data.ReviewItemDto
import com.appvkotest.data.SessionReviewResponse
import com.appvkotest.data.StageChangeResponse
import com.appvkotest.data.SubmitAnswerDto
import com.appvkotest.data.SubmitResponse
import com.appvkotest.ui.TestPlayViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class TestPlayViewModelTest {

    private val testDispatcher = UnconfinedTestDispatcher()

    private class FakeTestRepo : AppRepository {
        var lastSubmittedAnswers: List<SubmitAnswerDto> = emptyList()
        var submitCount: Int = 0

        override suspend fun getCachedProfile(): ProfileDto? = null
        override suspend fun ensureAuthAndFetchProfile(): NetworkResult<ProfileDto> =
            NetworkResult.ApiError(501, "UNUSED", "Unused")
        override suspend fun submitOnboarding(request: OnboardingRequest): NetworkResult<OnboardingResponse> =
            NetworkResult.ApiError(501, "UNUSED", "Unused")
        override suspend fun updateGrade(grade: Int): NetworkResult<ProfileDto> =
            NetworkResult.ApiError(501, "UNUSED", "Unused")
        override suspend fun changeStage(stage: String, grade: Int?): NetworkResult<StageChangeResponse> =
            NetworkResult.ApiError(501, "UNUSED", "Unused")
        override suspend fun startPlacementSession(): NetworkResult<CreateSessionResponse> =
            NetworkResult.ApiError(501, "UNUSED", "Unused")
        override suspend fun submitPlacementAnswers(sessionId: String, answers: List<SubmitAnswerDto>): NetworkResult<SubmitResponse> =
            NetworkResult.ApiError(501, "UNUSED", "Unused")

        override suspend fun getProgress(): NetworkResult<ProgressResponse> = NetworkResult.Success(
            ProgressResponse(
                userId = "u1",
                stage = "SD",
                levels = mapOf("COGNITIVE" to 1),
                levelStars = mapOf("COGNITIVE" to mapOf("0" to 3)),
                profile = ProgressProfileDto(55, 1, 0, "Pemula Ceria", "🌱", 55, 120),
            ),
        )

        override suspend fun startLevelSession(category: String, level: Int, count: Int): NetworkResult<CreateSessionResponse> =
            NetworkResult.Success(
                CreateSessionResponse(
                    sessionId = "sess-1",
                    stage = "SD",
                    purpose = "LEVEL",
                    category = category,
                    level = level,
                    questions = listOf(
                        QuestionDto("q1", "SD", category, level, "MULTIPLE_CHOICE", "1+1=?", listOf("1", "2", "3", "4")),
                        QuestionDto("q2", "SD", category, level, "MULTIPLE_CHOICE", "2+2=?", listOf("2", "3", "4", "5")),
                    ),
                ),
            )

        override suspend fun submitLevelAnswers(sessionId: String, answers: List<SubmitAnswerDto>): NetworkResult<SubmitResponse> {
            submitCount++
            lastSubmittedAnswers = answers
            return NetworkResult.Success(
                SubmitResponse(
                    category = "COGNITIVE",
                    level = 0,
                    score = 100.0,
                    passed = true,
                    unlockedLevel = 1,
                    stars = 3,
                    gainedExp = 55,
                    profileLevel = 1,
                    tierIndex = 0,
                    tier = "Pemula Ceria",
                    leveledUpProfile = false,
                    tierChanged = false,
                    previousTier = "Pemula Ceria",
                    feedback = "Hebat!",
                ),
            )
        }

        override suspend fun uploadProjectiveDrawing(
            level: Int,
            imageDataUrl: String,
            strokeCount: Int,
            drawingMs: Long,
        ): NetworkResult<ProjectiveDrawingResponse> = NetworkResult.Success(ProjectiveDrawingResponse(true, "draw.png"))

        override suspend fun getHistory(limit: Int): NetworkResult<HistoryResponse> = NetworkResult.Success(
            HistoryResponse(
                summaryByCategory = mapOf("COGNITIVE" to CategorySummaryDto(2, 90, 2)),
                sessions = listOf(
                    HistorySessionDto("sess-1", "SD", "COGNITIVE", 0, 100.0, true, 3, 55, "2026-12-09T00:00:00Z"),
                ),
            ),
        )

        override suspend fun getSessionReview(sessionId: String): NetworkResult<SessionReviewResponse> = NetworkResult.Success(
            SessionReviewResponse(
                sessionId = sessionId,
                stage = "SD",
                category = "COGNITIVE",
                level = 0,
                items = listOf(
                    ReviewItemDto("q1", "1+1=?", "2", "2", true, 1200L),
                ),
            ),
        )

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
    fun answerCurrentQuestion_capturesResponseTimeMs_andPreventsDuplicates() {
        val repo = FakeTestRepo()
        val vm = TestPlayViewModel(repo)

        vm.startLevelSession("COGNITIVE", 0)
        vm.answerCurrentQuestion("2")
        vm.answerCurrentQuestion("4")
        // Second tap on same final question should be ignored
        vm.answerCurrentQuestion("4")

        assertEquals(1, repo.submitCount)
        assertEquals(2, repo.lastSubmittedAnswers.size)
        assertTrue(repo.lastSubmittedAnswers.all { (it.responseTimeMs ?: -1L) >= 0L })
    }

    @Test
    fun loadHistory_and_loadSessionReview_populateUiState() {
        val repo = FakeTestRepo()
        val vm = TestPlayViewModel(repo)

        vm.loadHistory()
        assertNotNull(vm.uiState.value.history)
        assertEquals(1, vm.uiState.value.history?.sessions?.size)

        vm.loadSessionReview("sess-1")
        assertNotNull(vm.uiState.value.sessionReview)
        assertEquals(1, vm.uiState.value.sessionReview?.items?.size)
        assertEquals(1200L, vm.uiState.value.sessionReview?.items?.first()?.responseTimeMs)
    }
}
