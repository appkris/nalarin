package com.appvkotest

import androidx.test.core.app.ApplicationProvider
import com.appvkotest.data.CategoryAnalyticsDto
import com.appvkotest.data.CognitiveAnalyticsResponse
import com.appvkotest.data.CurriculumProgressResponse
import com.appvkotest.data.LearningHistoryItemDto
import com.appvkotest.data.LearningHistoryResponse
import com.appvkotest.data.LearningLoadResult
import com.appvkotest.data.LearningRepository
import com.appvkotest.data.MainPathProgressDto
import com.appvkotest.data.PersonalizedRecommendationDto
import com.appvkotest.data.RemedialPlanDto
import com.appvkotest.data.RewardSummaryResponse
import com.appvkotest.data.SaveSingleAnswerResponse
import com.appvkotest.data.SubmitCurriculumResponse
import com.appvkotest.data.local.LocalSessionRecord
import com.appvkotest.domain.phase2.AnswerStatus
import com.appvkotest.domain.phase2.QuestionItem
import com.appvkotest.domain.phase2.SessionStatus
import com.appvkotest.ui.LearningDestination
import com.appvkotest.ui.LearningEngineViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
class Phase3PersonalizationTest {

    private val testDispatcher = UnconfinedTestDispatcher()

    private class FakePhase3Repo : LearningRepository {
        override suspend fun loadProgress(profileId: String) = LearningLoadResult.Online(
            CurriculumProgressResponse(progress = MainPathProgressDto(profileId, 1, 1, emptyList(), 1)),
        )
        override suspend fun loadRewards(profileId: String) = LearningLoadResult.Online(RewardSummaryResponse(0, 1, 0, 120))
        override suspend fun getActiveLocalSession(profileId: String): LocalSessionRecord? = null
        override suspend fun startOrResumeLevelSession(profileId: String, levelId: Int, forceNew: Boolean) =
            LearningLoadResult.Error("unused")
        override suspend fun saveAnswer(profileId: String, sessionId: String, question: QuestionItem, rawAnswer: String?, explicitStatus: AnswerStatus?, durationMs: Long) =
            SaveSingleAnswerResponse(true, false, question.id)
        override suspend fun submitSession(profileId: String, sessionId: String): LearningLoadResult<SubmitCurriculumResponse> =
            LearningLoadResult.Error("unused")
        override suspend fun abandonSession(sessionId: String) {}
        override suspend fun getResult(sessionId: String): SubmitCurriculumResponse? = null
        override suspend fun cacheContentPackage(levelId: Int) = true
        override suspend fun getPendingOutboxCount(profileId: String) = 0

        override suspend fun loadAnalytics(range: String) = LearningLoadResult.Online(
            CognitiveAnalyticsResponse(
                range = range,
                categories = listOf(CategoryAnalyticsDto("VERBAL", 10, 5, 50, 1200, "D1", true, 10, "Perlu Latihan")),
                recommendations = listOf(PersonalizedRecommendationDto("r1", "VERBAL", "HIGH", "REMEDIAL", "D1", "Latihan VERBAL perlu ditingkatkan", "Akurasi 50%")),
                remedialPlan = RemedialPlanDto(true, "VERBAL", "D1", 6, "Akurasi 50%"),
            ),
        )

        override suspend fun loadLearningHistory(range: String) = LearningLoadResult.Online(
            LearningHistoryResponse(
                range = range,
                sessions = listOf(LearningHistoryItemDto("s1", "MAIN_LEVEL", 1, null, "COMPLETED", accuracyPct = 80, validAnswers = 8, correctAnswers = 6)),
            ),
        )

        override suspend fun startRemedial(profileId: String, category: String?) = LearningLoadResult.Online(
            LocalSessionRecord("rem-1", profileId, "REMEDIAL", null, category ?: "VERBAL", SessionStatus.CREATED, "adaptive-v1.0", "", "", false, emptyList(), emptyList()),
        )
    }

    @Before fun setup() { Dispatchers.setMain(testDispatcher) }
    @After fun tearDown() { Dispatchers.resetMain() }

    @Test
    fun `analytics dashboard, history, and remedial session flow update UI state`() {
        val vm = LearningEngineViewModel(FakePhase3Repo())
        vm.openAnalyticsDashboard("7d")
        assertEquals(LearningDestination.ANALYTICS_DASHBOARD, vm.uiState.value.destination)
        assertNotNull(vm.uiState.value.analyticsData)
        assertEquals(true, vm.uiState.value.analyticsData?.remedialPlan?.needed)

        vm.openLearningHistory("30d")
        assertEquals(LearningDestination.LEARNING_HISTORY, vm.uiState.value.destination)
        assertEquals(1, vm.uiState.value.historyData?.sessions?.size)

        vm.startRemedialSession("VERBAL")
        assertEquals(LearningDestination.QUESTION_PLAY, vm.uiState.value.destination)
        assertEquals("REMEDIAL", vm.uiState.value.activeSession?.mode)
    }
}
