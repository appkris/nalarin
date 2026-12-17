package com.appvkotest

import androidx.test.core.app.ApplicationProvider
import com.appvkotest.data.ContentPackageQuestionDto
import com.appvkotest.data.ContentPackageQuestionEvaluationDto
import com.appvkotest.data.ContentPackageResponse
import com.appvkotest.data.OfflineFirstLearningRepository
import com.appvkotest.data.PsychotestApi
import com.appvkotest.data.TokenStorage
import com.appvkotest.data.local.LearningLocalDatabase
import com.appvkotest.domain.phase1.DifficultyLevel
import com.appvkotest.domain.phase2.ActiveTimeTracker
import com.appvkotest.domain.phase2.AnswerStatus
import com.appvkotest.domain.phase2.AnswerValidator
import com.appvkotest.domain.phase2.AssessmentCalculator
import com.appvkotest.domain.phase2.QuestionItem
import com.appvkotest.domain.phase2.SessionStatus
import com.appvkotest.ui.LearningDestination
import com.appvkotest.ui.LearningEngineViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import okhttp3.MediaType.Companion.toMediaType
import com.appvkotest.data.NetworkClientFactory

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
class Phase2LearningEngineTest {

    private val testDispatcher = UnconfinedTestDispatcher()
    private lateinit var localDb: LearningLocalDatabase
    private lateinit var mockServer: MockWebServer

    private class FakeTokenStore : TokenStorage {
        private var tok: String? = "test-token"
        override fun saveToken(token: String) { tok = token }
        override fun getToken(): String? = tok
        override fun clearToken() { tok = null }
    }

    @Before
    fun setup() {
        Dispatchers.setMain(testDispatcher)
        localDb = LearningLocalDatabase(ApplicationProvider.getApplicationContext(), inMemory = true)
        mockServer = MockWebServer()
        mockServer.start()
    }

    @After
    fun tearDown() {
        localDb.close()
        mockServer.shutdown()
        Dispatchers.resetMain()
    }

    @Test
    fun `answer validator and assessment calculator enforce parity with backend`() {
        val q = QuestionItem(
            id = "q1",
            category = "NUMERICAL",
            difficulty = DifficultyLevel.D1,
            type = "MULTIPLE_CHOICE",
            promptText = "2 + 2 = ?",
            options = listOf("3", "4", "5", "6"),
            version = "qgen-v1.0",
            correctAnswer = "4",
            explanation = "2 + 2 = 4",
        )
        val validCorrect = AnswerValidator.validate(q, "4", rawDurationMs = 1500)
        assertEquals(AnswerStatus.VALID, validCorrect.status)
        assertTrue(validCorrect.isCorrect)

        val invalidOption = AnswerValidator.validate(q, "99")
        assertEquals(AnswerStatus.INVALID, invalidOption.status)
        assertFalse(invalidOption.isCorrect)

        val skipped = AnswerValidator.validate(q, null, explicitStatus = AnswerStatus.SKIPPED)
        assertEquals(AnswerStatus.SKIPPED, skipped.status)

        val wrongVersion = AnswerValidator.validate(q, "4", questionVersion = "old-ver")
        assertEquals(AnswerStatus.INVALID, wrongVersion.status)

        val report = AssessmentCalculator.build(listOf(validCorrect, invalidOption, skipped))
        assertEquals(1, report.validAnswers)
        assertEquals(1, report.correctAnswers)
        assertEquals(1, report.skippedAnswers)
        assertEquals(1, report.invalidAnswers)
        assertEquals(100, report.accuracyPct)
        assertEquals(7, report.categories.size)
        assertFalse(report.categories.first { it.category == "NUMERICAL" }.sampleSufficient)
    }

    @Test
    fun `active time tracker excludes background duration`() {
        var now = 1000L
        val tracker = ActiveTimeTracker { now }
        tracker.start()
        now += 2000L
        tracker.pause()
        now += 30_000L // background 30 detik tidak boleh dihitung
        tracker.resume()
        now += 1500L
        assertEquals(3500L, tracker.stop())
    }

    @Test
    fun `offline local-first learning flow persists answers across resume and records outbox`() = runTest {
        // Matikan mockServer agar repository otomatis masuk mode offline
        mockServer.shutdown()
        val api = Retrofit.Builder()
            .baseUrl("http://127.0.0.1:1/")
            .client(OkHttpClient())
            .addConverterFactory(NetworkClientFactory.json.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(PsychotestApi::class.java)

        // Seed 1 paket konten Level 1 (8 soal) ke cache SQLite lokal
        val qs = (0 until 8).map { i ->
            ContentPackageQuestionDto(
                id = "off-q-$i",
                category = "NUMERICAL",
                difficulty = "D1",
                levelId = 1,
                type = "MULTIPLE_CHOICE",
                promptText = "Soal #$i",
                options = listOf("A", "B", "C", "D"),
                evaluation = ContentPackageQuestionEvaluationDto("B", "Penjelasan #$i"),
            )
        }
        localDb.saveContentPackage(
            ContentPackageResponse(
                packageId = "pkg-1",
                packageVersion = "tier-cfg-v1.0/qgen-v1.0",
                levelId = 1,
                tierId = 1,
                levelConfigVersion = "tier-cfg-v1.0",
                generatedAt = "2026-12-12T00:00:00Z",
                questions = qs,
            ),
        )

        val repo = OfflineFirstLearningRepository(api, localDb, FakeTokenStore())
        val vm1 = LearningEngineViewModel(repo, profileId = "local-u1")
        assertTrue(vm1.uiState.value.isOffline)

        vm1.openLevelIntro(1)
        vm1.startOrResumeSelectedLevel()
        val sessionId = vm1.uiState.value.activeSession?.sessionId
        assertNotNull(sessionId)

        // Jawab 3 soal pertama lalu simulasikan app ditutup (buat ViewModel baru)
        repeat(3) {
            vm1.selectOption("B")
            vm1.saveAndAdvance()
        }
        assertEquals(3, vm1.uiState.value.savedAnswerCount)

        val vm2 = LearningEngineViewModel(repo, profileId = "local-u1")
        assertNotNull(vm2.uiState.value.resumableSession)
        vm2.openLevelIntro(1)
        vm2.startOrResumeSelectedLevel()
        // Harus melanjutkan sesi yang sama di soal ke-4 (index 3), bukan membuat sesi duplikat!
        assertEquals(sessionId, vm2.uiState.value.activeSession?.sessionId)
        assertEquals(3, vm2.uiState.value.currentQuestionIndex)

        // Jawab sisa 5 soal -> Summary -> Submit
        repeat(5) {
            vm2.selectOption("B")
            vm2.saveAndAdvance()
        }
        assertEquals(LearningDestination.SESSION_SUMMARY, vm2.uiState.value.destination)

        vm2.submitActiveSession()
        assertEquals(LearningDestination.ASSESSMENT_RESULT, vm2.uiState.value.destination)
        val result = vm2.uiState.value.lastResult
        assertNotNull(result)
        assertEquals(100, result!!.assessment.accuracyPct)
        assertEquals(true, result.levelProgression?.passed)
        assertEquals(2, result.levelProgression?.newHighestUnlockedLevel)
        assertTrue(localDb.getPendingOutboxEvents("local-u1").isNotEmpty())
        assertEquals(SessionStatus.COMPLETED, localDb.getSession(sessionId!!)?.status)
    }
}
