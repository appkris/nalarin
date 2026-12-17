package com.appvkotest.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.appvkotest.data.CognitiveAnalyticsResponse
import com.appvkotest.data.CurriculumProgressResponse
import com.appvkotest.data.LearningHistoryResponse
import com.appvkotest.data.LearningLoadResult
import com.appvkotest.data.LearningRepository
import com.appvkotest.data.RewardSummaryResponse
import com.appvkotest.data.SubmitCurriculumResponse
import com.appvkotest.data.local.LocalSessionRecord
import com.appvkotest.domain.phase1.CurriculumCatalog
import com.appvkotest.domain.phase1.LevelConfiguration
import com.appvkotest.domain.phase2.ActiveTimeTracker
import com.appvkotest.domain.phase2.AnswerStatus
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class LearningLoadState { Loading, Success, Empty, Error, Offline, Submitting }

enum class LearningDestination {
    HOME,
    TIER_OVERVIEW,
    LEVEL_SELECTION,
    SESSION_INTRO,
    QUESTION_PLAY,
    SESSION_SUMMARY,
    ASSESSMENT_RESULT,
    PROGRESS_DETAIL,
    ANALYTICS_DASHBOARD,
    LEARNING_HISTORY,
}

data class LearningEngineUiState(
    val loadState: LearningLoadState = LearningLoadState.Loading,
    val destination: LearningDestination = LearningDestination.HOME,
    val isOffline: Boolean = false,
    val offlineBannerMessage: String? = null,
    val errorMessage: String? = null,
    val progressData: CurriculumProgressResponse? = null,
    val rewardSummary: RewardSummaryResponse? = null,
    val selectedTierId: Int = 1,
    val selectedLevelConfig: LevelConfiguration = CurriculumCatalog.levels.first(),
    val activeSession: LocalSessionRecord? = null,
    val resumableSession: LocalSessionRecord? = null,
    val currentQuestionIndex: Int = 0,
    val selectedOption: String? = null,
    val savedAnswerCount: Int = 0,
    val answerSavedIndicator: String? = null,
    val lastResult: SubmitCurriculumResponse? = null,
    val pendingOutboxCount: Int = 0,
    val analyticsData: CognitiveAnalyticsResponse? = null,
    val historyData: LearningHistoryResponse? = null,
    val selectedRange: String = "30d",
)

class LearningEngineViewModel(
    private val repository: LearningRepository,
    private val profileId: String = "local-profile",
    clock: () -> Long = { System.currentTimeMillis() },
) : ViewModel() {

    private val _uiState = MutableStateFlow(LearningEngineUiState())
    val uiState: StateFlow<LearningEngineUiState> = _uiState.asStateFlow()

    private val timeTracker = ActiveTimeTracker(clock)

    init {
        refreshDashboard()
    }

    fun refreshDashboard() {
        viewModelScope.launch {
            _uiState.update { it.copy(loadState = LearningLoadState.Loading, errorMessage = null) }
            val progRes = repository.loadProgress(profileId)
            val rewRes = repository.loadRewards(profileId)
            val activeLocal = repository.getActiveLocalSession(profileId)
            val outboxCount = repository.getPendingOutboxCount(profileId)

            val reward = when (rewRes) {
                is LearningLoadResult.Online -> rewRes.data
                is LearningLoadResult.OfflineFallback -> rewRes.data
                is LearningLoadResult.Error -> null
            }

            when (progRes) {
                is LearningLoadResult.Online -> {
                    val activeLv = progRes.data.progress.highestUnlockedLevel
                    repository.cacheContentPackage(activeLv)
                    _uiState.update {
                        it.copy(
                            loadState = LearningLoadState.Success,
                            isOffline = false,
                            offlineBannerMessage = null,
                            progressData = progRes.data,
                            rewardSummary = reward,
                            selectedTierId = progRes.data.progress.currentTierId,
                            selectedLevelConfig = CurriculumCatalog.levels.firstOrNull { lv -> lv.levelId == activeLv } ?: CurriculumCatalog.levels.first(),
                            resumableSession = activeLocal,
                            pendingOutboxCount = outboxCount,
                        )
                    }
                }
                is LearningLoadResult.OfflineFallback -> {
                    val activeLv = progRes.data.progress.highestUnlockedLevel
                    _uiState.update {
                        it.copy(
                            loadState = LearningLoadState.Offline,
                            isOffline = true,
                            offlineBannerMessage = progRes.reason,
                            progressData = progRes.data,
                            rewardSummary = reward,
                            selectedTierId = progRes.data.progress.currentTierId,
                            selectedLevelConfig = CurriculumCatalog.levels.firstOrNull { lv -> lv.levelId == activeLv } ?: CurriculumCatalog.levels.first(),
                            resumableSession = activeLocal,
                            pendingOutboxCount = outboxCount,
                        )
                    }
                }
                is LearningLoadResult.Error -> {
                    _uiState.update {
                        it.copy(
                            loadState = LearningLoadState.Error,
                            errorMessage = progRes.message,
                        )
                    }
                }
            }
        }
    }

    fun navigateTo(dest: LearningDestination) {
        _uiState.update { it.copy(destination = dest, errorMessage = null) }
    }

    fun selectTier(tierId: Int) {
        _uiState.update {
            it.copy(selectedTierId = tierId, destination = LearningDestination.LEVEL_SELECTION, errorMessage = null)
        }
    }

    fun openLevelIntro(levelId: Int) {
        val cfg = CurriculumCatalog.levels.firstOrNull { it.levelId == levelId } ?: return
        _uiState.update {
            it.copy(selectedLevelConfig = cfg, destination = LearningDestination.SESSION_INTRO, errorMessage = null)
        }
    }

    fun startOrResumeSelectedLevel(forceNew: Boolean = false) {
        val levelId = _uiState.value.selectedLevelConfig.levelId
        viewModelScope.launch {
            _uiState.update { it.copy(loadState = LearningLoadState.Loading, errorMessage = null) }
            when (val res = repository.startOrResumeLevelSession(profileId, levelId, forceNew)) {
                is LearningLoadResult.Online -> activateSession(res.data, isOffline = false, banner = null)
                is LearningLoadResult.OfflineFallback -> activateSession(res.data, isOffline = true, banner = res.reason)
                is LearningLoadResult.Error -> _uiState.update {
                    it.copy(loadState = LearningLoadState.Error, errorMessage = res.message)
                }
            }
        }
    }

    private fun activateSession(session: LocalSessionRecord, isOffline: Boolean, banner: String?) {
        val answeredIds = session.answers.map { it.questionId }.toSet()
        val nextIdx = session.questions.indexOfFirst { it.id !in answeredIds }
            .let { if (it == -1) session.questions.lastIndex.coerceAtLeast(0) else it }
        timeTracker.start()
        _uiState.update {
            it.copy(
                loadState = if (isOffline) LearningLoadState.Offline else LearningLoadState.Success,
                isOffline = isOffline,
                offlineBannerMessage = banner,
                activeSession = session,
                resumableSession = session,
                currentQuestionIndex = nextIdx,
                selectedOption = null,
                savedAnswerCount = session.answers.size,
                answerSavedIndicator = null,
                destination = LearningDestination.QUESTION_PLAY,
            )
        }
    }

    fun selectOption(option: String) {
        _uiState.update { it.copy(selectedOption = option, errorMessage = null) }
    }

    fun saveAndAdvance(skip: Boolean = false) {
        val st = _uiState.value
        if (st.loadState == LearningLoadState.Submitting) return
        val session = st.activeSession ?: return
        val q = session.questions.getOrNull(st.currentQuestionIndex) ?: return
        val option = if (skip) null else st.selectedOption
        if (!skip && option.isNullOrBlank()) {
            _uiState.update { it.copy(errorMessage = "Pilih salah satu jawaban atau ketuk Lewati.") }
            return
        }

        val durationMs = timeTracker.stop()
        viewModelScope.launch {
            val savedRes = repository.saveAnswer(
                profileId = profileId,
                sessionId = session.sessionId,
                question = q,
                rawAnswer = option,
                explicitStatus = if (skip) AnswerStatus.SKIPPED else AnswerStatus.VALID,
                durationMs = durationMs,
            )
            val refreshed = repository.getActiveLocalSession(profileId) ?: session
            val nextIdx = st.currentQuestionIndex + 1
            if (nextIdx < session.questions.size) {
                timeTracker.start()
                _uiState.update {
                    it.copy(
                        activeSession = refreshed,
                        currentQuestionIndex = nextIdx,
                        selectedOption = null,
                        savedAnswerCount = savedRes.answeredCount,
                        answerSavedIndicator = if (savedRes.saved) "Tersimpan lokal" else null,
                        errorMessage = null,
                    )
                }
            } else {
                _uiState.update {
                    it.copy(
                        activeSession = refreshed,
                        savedAnswerCount = savedRes.answeredCount,
                        destination = LearningDestination.SESSION_SUMMARY,
                        errorMessage = null,
                    )
                }
            }
        }
    }

    fun submitActiveSession() {
        val st = _uiState.value
        if (st.loadState == LearningLoadState.Submitting) return
        val session = st.activeSession ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(loadState = LearningLoadState.Submitting, errorMessage = null) }
            when (val res = repository.submitSession(profileId, session.sessionId)) {
                is LearningLoadResult.Online -> {
                    _uiState.update {
                        it.copy(
                            loadState = LearningLoadState.Success,
                            isOffline = false,
                            lastResult = res.data,
                            activeSession = null,
                            resumableSession = null,
                            destination = LearningDestination.ASSESSMENT_RESULT,
                        )
                    }
                    refreshAfterResult()
                }
                is LearningLoadResult.OfflineFallback -> {
                    _uiState.update {
                        it.copy(
                            loadState = LearningLoadState.Offline,
                            isOffline = true,
                            offlineBannerMessage = res.reason,
                            lastResult = res.data,
                            activeSession = null,
                            resumableSession = null,
                            destination = LearningDestination.ASSESSMENT_RESULT,
                        )
                    }
                    refreshAfterResult()
                }
                is LearningLoadResult.Error -> {
                    _uiState.update {
                        it.copy(loadState = LearningLoadState.Error, errorMessage = res.message)
                    }
                }
            }
        }
    }

    private suspend fun refreshAfterResult() {
        val outboxCount = repository.getPendingOutboxCount(profileId)
        val rew = repository.loadRewards(profileId)
        val prog = repository.loadProgress(profileId)
        _uiState.update {
            it.copy(
                pendingOutboxCount = outboxCount,
                rewardSummary = (rew as? LearningLoadResult.Online)?.data
                    ?: (rew as? LearningLoadResult.OfflineFallback)?.data
                    ?: it.rewardSummary,
                progressData = (prog as? LearningLoadResult.Online)?.data
                    ?: (prog as? LearningLoadResult.OfflineFallback)?.data
                    ?: it.progressData,
            )
        }
    }

    fun onAppBackground() {
        timeTracker.pause()
    }

    fun onAppForeground() {
        if (_uiState.value.destination == LearningDestination.QUESTION_PLAY) {
            timeTracker.resume()
        }
    }

    fun openAnalyticsDashboard(range: String = _uiState.value.selectedRange) {
        viewModelScope.launch {
            _uiState.update { it.copy(loadState = LearningLoadState.Loading, selectedRange = range, destination = LearningDestination.ANALYTICS_DASHBOARD) }
            when (val res = repository.loadAnalytics(range)) {
                is LearningLoadResult.Online -> _uiState.update { it.copy(loadState = LearningLoadState.Success, isOffline = false, analyticsData = res.data) }
                is LearningLoadResult.OfflineFallback -> _uiState.update { it.copy(loadState = LearningLoadState.Offline, isOffline = true, offlineBannerMessage = res.reason, analyticsData = res.data) }
                is LearningLoadResult.Error -> _uiState.update { it.copy(loadState = LearningLoadState.Error, errorMessage = res.message) }
            }
        }
    }

    fun openLearningHistory(range: String = _uiState.value.selectedRange) {
        viewModelScope.launch {
            _uiState.update { it.copy(loadState = LearningLoadState.Loading, selectedRange = range, destination = LearningDestination.LEARNING_HISTORY) }
            when (val res = repository.loadLearningHistory(range)) {
                is LearningLoadResult.Online -> _uiState.update { it.copy(loadState = LearningLoadState.Success, isOffline = false, historyData = res.data) }
                is LearningLoadResult.OfflineFallback -> _uiState.update { it.copy(loadState = LearningLoadState.Offline, isOffline = true, offlineBannerMessage = res.reason, historyData = res.data) }
                is LearningLoadResult.Error -> _uiState.update { it.copy(loadState = LearningLoadState.Error, errorMessage = res.message) }
            }
        }
    }

    fun startRemedialSession(category: String? = null) {
        viewModelScope.launch {
            _uiState.update { it.copy(loadState = LearningLoadState.Loading, errorMessage = null) }
            when (val res = repository.startRemedial(profileId, category)) {
                is LearningLoadResult.Online -> activateSession(res.data, isOffline = false, banner = null)
                is LearningLoadResult.OfflineFallback -> activateSession(res.data, isOffline = true, banner = res.reason)
                is LearningLoadResult.Error -> _uiState.update { it.copy(loadState = LearningLoadState.Error, errorMessage = res.message) }
            }
        }
    }
}
