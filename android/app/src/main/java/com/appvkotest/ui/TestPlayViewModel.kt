package com.appvkotest.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.appvkotest.data.AppRepository
import com.appvkotest.data.HistoryResponse
import com.appvkotest.data.NetworkResult
import com.appvkotest.data.ProgressResponse
import com.appvkotest.data.QuestionDto
import com.appvkotest.data.SessionReviewResponse
import com.appvkotest.data.SubmitAnswerDto
import com.appvkotest.data.SubmitResponse
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class TestPlayUiState(
    val isBusy: Boolean = false,
    val progress: ProgressResponse? = null,
    val selectedCategory: String = "COGNITIVE",
    val selectedLevel: Int = 0,
    val sessionId: String? = null,
    val questions: List<QuestionDto> = emptyList(),
    val questionIndex: Int = 0,
    val answers: List<SubmitAnswerDto> = emptyList(),
    val remainingSeconds: Int? = null,
    val relaxedMode: Boolean = false,
    val submitResult: SubmitResponse? = null,
    val errorMessage: String? = null,
    val canRetrySubmit: Boolean = false,
    val history: HistoryResponse? = null,
    val isHistoryLoading: Boolean = false,
    val historyError: String? = null,
    val sessionReview: SessionReviewResponse? = null,
    val isReviewLoading: Boolean = false,
    val reviewError: String? = null,
)

class TestPlayViewModel(
    private val repository: AppRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(TestPlayUiState())
    val uiState: StateFlow<TestPlayUiState> = _uiState.asStateFlow()

    private var timerJob: Job? = null
    private var questionStartedAtMs: Long = 0L

    fun loadProgress() {
        viewModelScope.launch {
            _uiState.update { it.copy(isBusy = true, errorMessage = null) }
            when (val res = repository.getProgress()) {
                is NetworkResult.Success -> _uiState.update { it.copy(isBusy = false, progress = res.data) }
                is NetworkResult.ApiError -> _uiState.update { it.copy(isBusy = false, errorMessage = res.message) }
                is NetworkResult.NetworkFailure -> _uiState.update { it.copy(isBusy = false, errorMessage = "Gagal memuat progres.") }
            }
        }
    }

    fun selectCategory(category: String) {
        _uiState.update { it.copy(selectedCategory = category, errorMessage = null) }
    }

    fun toggleRelaxedMode() {
        _uiState.update { it.copy(relaxedMode = !it.relaxedMode) }
    }

    fun startLevelSession(category: String, level: Int, onStarted: () -> Unit = {}) {
        cancelTimer()
        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isBusy = true,
                    selectedCategory = category,
                    selectedLevel = level,
                    errorMessage = null,
                    submitResult = null,
                    canRetrySubmit = false,
                )
            }
            when (val res = repository.startLevelSession(category, level, count = 3)) {
                is NetworkResult.Success -> {
                    val qs = res.data.questions
                    _uiState.update {
                        it.copy(
                            isBusy = false,
                            sessionId = res.data.sessionId,
                            questions = qs,
                            questionIndex = 0,
                            answers = emptyList(),
                            remainingSeconds = qs.firstOrNull()?.timeLimitSeconds,
                        )
                    }
                    questionStartedAtMs = System.currentTimeMillis()
                    startQuestionTimer()
                    onStarted()
                }
                is NetworkResult.ApiError -> _uiState.update { it.copy(isBusy = false, errorMessage = res.message) }
                is NetworkResult.NetworkFailure -> _uiState.update { it.copy(isBusy = false, errorMessage = "Gagal memulai sesi tes.") }
            }
        }
    }

    private fun startQuestionTimer() {
        cancelTimer()
        val limit = _uiState.value.questions.getOrNull(_uiState.value.questionIndex)?.timeLimitSeconds ?: return
        _uiState.update { it.copy(remainingSeconds = limit) }
        timerJob = viewModelScope.launch {
            var left = limit
            while (left > 0) {
                delay(1000)
                left--
                _uiState.update { it.copy(remainingSeconds = left) }
            }
            answerCurrentQuestion("TIMEOUT")
        }
    }

    fun cancelTimer() {
        timerJob?.cancel()
        timerJob = null
    }

    fun answerCurrentQuestion(
        answer: String,
        onCompleted: () -> Unit = {},
        responseTimeMsOverride: Long? = null,
    ) {
        val st = _uiState.value
        if (st.isBusy) return
        val currentQ = st.questions.getOrNull(st.questionIndex) ?: return
        if (st.answers.any { it.questionId == currentQ.id }) return
        cancelTimer()
        val elapsedMs = responseTimeMsOverride ?: if (questionStartedAtMs > 0L) {
            (System.currentTimeMillis() - questionStartedAtMs).coerceAtLeast(0L)
        } else {
            null
        }
        val updatedAnswers = st.answers + SubmitAnswerDto(currentQ.id, answer, responseTimeMs = elapsedMs)

        if (st.questionIndex + 1 < st.questions.size) {
            _uiState.update {
                it.copy(
                    questionIndex = st.questionIndex + 1,
                    answers = updatedAnswers,
                    remainingSeconds = st.questions[st.questionIndex + 1].timeLimitSeconds,
                )
            }
            questionStartedAtMs = System.currentTimeMillis()
            startQuestionTimer()
        } else {
            _uiState.update { it.copy(answers = updatedAnswers) }
            submitCurrentSession(onCompleted)
        }
    }

    fun submitCurrentSession(onCompleted: () -> Unit = {}) {
        val st = _uiState.value
        val sid = st.sessionId ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(isBusy = true, errorMessage = null, canRetrySubmit = false) }
            when (val res = repository.submitLevelAnswers(sid, st.answers)) {
                is NetworkResult.Success -> {
                    _uiState.update { it.copy(isBusy = false, submitResult = res.data, canRetrySubmit = false) }
                    loadProgress()
                    onCompleted()
                }
                is NetworkResult.ApiError -> _uiState.update {
                    it.copy(isBusy = false, errorMessage = res.message, canRetrySubmit = true)
                }
                is NetworkResult.NetworkFailure -> _uiState.update {
                    it.copy(isBusy = false, errorMessage = "Koneksi terputus saat mengirim jawaban.", canRetrySubmit = true)
                }
            }
        }
    }

    fun submitProjectiveDrawing(
        imageDataUrl: String,
        strokeCount: Int,
        drawingMs: Long,
        onCompleted: () -> Unit = {},
    ) {
        val level = _uiState.value.selectedLevel
        viewModelScope.launch {
            _uiState.update { it.copy(isBusy = true, errorMessage = null) }
            when (val res = repository.uploadProjectiveDrawing(level, imageDataUrl, strokeCount, drawingMs)) {
                is NetworkResult.Success -> {
                    _uiState.update { it.copy(isBusy = false) }
                    answerCurrentQuestion("DRAWING_SUBMITTED", onCompleted, responseTimeMsOverride = drawingMs)
                }
                is NetworkResult.ApiError -> _uiState.update { it.copy(isBusy = false, errorMessage = res.message) }
                is NetworkResult.NetworkFailure -> _uiState.update { it.copy(isBusy = false, errorMessage = "Gagal mengunggah gambar.") }
            }
        }
    }

    fun loadHistory(limit: Int = 20) {
        viewModelScope.launch {
            _uiState.update { it.copy(isHistoryLoading = true, historyError = null) }
            when (val res = repository.getHistory(limit)) {
                is NetworkResult.Success -> _uiState.update {
                    it.copy(isHistoryLoading = false, history = res.data)
                }
                is NetworkResult.ApiError -> _uiState.update {
                    it.copy(isHistoryLoading = false, historyError = res.message)
                }
                is NetworkResult.NetworkFailure -> _uiState.update {
                    it.copy(isHistoryLoading = false, historyError = "Gagal memuat riwayat latihan.")
                }
            }
        }
    }

    fun loadSessionReview(sessionId: String, onLoaded: () -> Unit = {}) {
        viewModelScope.launch {
            _uiState.update { it.copy(isReviewLoading = true, reviewError = null, sessionReview = null) }
            when (val res = repository.getSessionReview(sessionId)) {
                is NetworkResult.Success -> {
                    _uiState.update { it.copy(isReviewLoading = false, sessionReview = res.data) }
                    onLoaded()
                }
                is NetworkResult.ApiError -> _uiState.update {
                    it.copy(isReviewLoading = false, reviewError = res.message)
                }
                is NetworkResult.NetworkFailure -> _uiState.update {
                    it.copy(isReviewLoading = false, reviewError = "Gagal memuat detail review sesi.")
                }
            }
        }
    }

    override fun onCleared() {
        super.onCleared()
        cancelTimer()
    }
}
