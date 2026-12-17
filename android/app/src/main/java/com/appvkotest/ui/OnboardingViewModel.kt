package com.appvkotest.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.appvkotest.data.AppRepository
import com.appvkotest.data.NetworkResult
import com.appvkotest.data.OnboardingRequest
import com.appvkotest.data.ProfileDto
import com.appvkotest.data.QuestionDto
import com.appvkotest.data.SubmitAnswerDto
import com.appvkotest.domain.IndonesianNumberWords
import com.appvkotest.domain.StageRules
import com.appvkotest.ui.theme.Stage
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.jsonPrimitive
import java.time.Year
import java.util.Calendar

enum class AppRoute {
    LOADING, LEARNING_ENGINE, O1, O2, O3, O4, O5, O6, O7, PLACEMENT_TEST, O8, HOME_STUB, LEVEL_MAP, TEST_PLAY, RESULT, HISTORY, SESSION_REVIEW, SETTINGS, STAGE_CONFIRM, STAGE_DONE
}

data class OnboardingUiState(
    val route: AppRoute = AppRoute.LOADING,
    val isBusy: Boolean = false,
    val profile: ProfileDto? = null,
    val selectedStage: Stage = Stage.SD,
    val suggestedStage: Stage = Stage.SD,
    val birthYear: Int = Year.now().value - 8,
    val displayName: String = "",
    val avatarId: String = "av_0",
    val errorMessage: String? = null,
    val stageMismatchHint: String? = null,
    val gateHoldPassed: Boolean = false,
    val gateNumber: Int = 37,
    val gateWords: String = "tiga puluh tujuh",
    val placementSessionId: String? = null,
    val placementQuestions: List<QuestionDto> = emptyList(),
    val placementIndex: Int = 0,
    val placementAnswers: List<SubmitAnswerDto> = emptyList(),
    val recommendedStartLevel: Int? = null,
    val pendingTargetStage: Stage? = null,
    val pendingTargetGrade: Int? = null,
    val stageChangeDirection: String? = null,
    val showJulyBanner: Boolean = false,
)

class OnboardingViewModel(
    private val repository: AppRepository,
    private val currentYearProvider: () -> Int = { Year.now().value },
    private val currentMonthProvider: () -> Int = { Calendar.getInstance().get(Calendar.MONTH) + 1 },
) : ViewModel() {

    private val _uiState = MutableStateFlow(OnboardingUiState())
    val uiState: StateFlow<OnboardingUiState> = _uiState.asStateFlow()

    init {
        boot()
    }

    fun boot() {
        viewModelScope.launch {
            // 1. Show cached profile immediately if available
            repository.getCachedProfile()?.let { cached ->
                applyProfileToState(cached)
            }
            // 2. Refresh from backend (source of truth)
            _uiState.update { it.copy(isBusy = true, errorMessage = null) }
            when (val res = repository.ensureAuthAndFetchProfile()) {
                is NetworkResult.Success -> applyProfileToState(res.data)
                is NetworkResult.ApiError -> _uiState.update {
                    it.copy(isBusy = false, route = if (it.profile == null) AppRoute.O1 else it.route, errorMessage = res.message)
                }
                is NetworkResult.NetworkFailure -> _uiState.update {
                    it.copy(isBusy = false, route = if (it.profile == null) AppRoute.O1 else it.route, errorMessage = "Gagal terhubung ke server.")
                }
            }
        }
    }

    private suspend fun applyProfileToState(profile: ProfileDto) {
        val stage = runCatching { Stage.valueOf(profile.stage) }.getOrDefault(Stage.SD)
        val year = currentYearProvider()
        val month = currentMonthProvider()
        val dismissedYear = repository.getJulyDismissedYear()
        val route = routeForOnboardingStep(profile.onboardingStep, profile.birthYear)
        val suggested = profile.birthYear?.let { StageRules.suggestStageByAge(year - it) } ?: stage

        _uiState.update {
            it.copy(
                isBusy = false,
                profile = profile,
                selectedStage = stage,
                suggestedStage = suggested,
                birthYear = profile.birthYear ?: it.birthYear,
                displayName = profile.displayName.orEmpty(),
                avatarId = profile.avatarId ?: it.avatarId,
                route = route,
                showJulyBanner = route == AppRoute.HOME_STUB && StageRules.isJulyReminderActive(month, stage, dismissedYear, year),
            )
        }
    }

    fun routeForOnboardingStep(step: String, birthYear: Int?): AppRoute = when (step) {
        "AGE" -> if (birthYear == null) AppRoute.O1 else AppRoute.O2
        "CONSENT" -> AppRoute.O3
        "STAGE" -> AppRoute.O4
        "GRADE" -> AppRoute.O5
        "PROFILE" -> AppRoute.O6
        "PLACEMENT" -> AppRoute.O7
        "DONE" -> AppRoute.HOME_STUB
        else -> AppRoute.O1
    }

    fun goTo(route: AppRoute) {
        _uiState.update { it.copy(route = route, errorMessage = null) }
    }

    /** Universal onboarding: langsung masuk ke Learning Engine tanpa pertanyaan usia/jenjang sekolah */
    fun startUniversalLearning() {
        _uiState.update { it.copy(route = AppRoute.LEARNING_ENGINE, errorMessage = null) }
    }

    fun resetGate() {
        val (num, words) = IndonesianNumberWords.nextChallenge(_uiState.value.gateNumber)
        _uiState.update { it.copy(gateHoldPassed = false, gateNumber = num, gateWords = words, errorMessage = null) }
    }

    fun markGateHoldPassed() {
        _uiState.update { it.copy(gateHoldPassed = true, errorMessage = null) }
    }

    fun verifyGateAnswer(input: String): Boolean {
        val expected = _uiState.value.gateNumber.toString()
        return if (input.trim() == expected) {
            _uiState.update { it.copy(errorMessage = null) }
            true
        } else {
            val (num, words) = IndonesianNumberWords.nextChallenge(_uiState.value.gateNumber)
            _uiState.update { it.copy(gateNumber = num, gateWords = words, errorMessage = "Angka belum sesuai. Coba pasangan baru.") }
            false
        }
    }

    fun submitAge(birthYear: Int) {
        val year = currentYearProvider()
        val validationError = StageRules.validateBirthYear(birthYear, year)
        if (validationError != null) {
            _uiState.update { it.copy(errorMessage = validationError) }
            return
        }
        val age = year - birthYear
        val suggested = StageRules.suggestStageByAge(age)
        viewModelScope.launch {
            _uiState.update { it.copy(isBusy = true, errorMessage = null, birthYear = birthYear, suggestedStage = suggested) }
            when (val res = repository.submitOnboarding(OnboardingRequest(step = "AGE", birthYear = birthYear))) {
                is NetworkResult.Success -> {
                    if (res.data.nextStep == "CONSENT") resetGate()
                    applyProfileToState(res.data.profile)
                }
                is NetworkResult.ApiError -> _uiState.update { it.copy(isBusy = false, errorMessage = res.message) }
                is NetworkResult.NetworkFailure -> _uiState.update { it.copy(isBusy = false, errorMessage = "Gagal mengirim data usia.") }
            }
        }
    }

    fun submitConsent(accepted: Boolean) {
        if (!accepted) {
            _uiState.update { it.copy(errorMessage = "Centang persetujuan orang tua/wali terlebih dahulu.") }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isBusy = true, errorMessage = null) }
            when (val res = repository.submitOnboarding(OnboardingRequest(step = "CONSENT", consentAccepted = true))) {
                is NetworkResult.Success -> applyProfileToState(res.data.profile)
                is NetworkResult.ApiError -> _uiState.update { it.copy(isBusy = false, errorMessage = res.message) }
                is NetworkResult.NetworkFailure -> _uiState.update { it.copy(isBusy = false, errorMessage = "Gagal menyimpan persetujuan.") }
            }
        }
    }

    fun highlightStage(stage: Stage) {
        val hint = if (stage != _uiState.value.suggestedStage) {
            "Info: Biasanya usia ini sesuai untuk tahap ${_uiState.value.suggestedStage.name}. Tetap lanjut?"
        } else null
        _uiState.update { it.copy(selectedStage = stage, stageMismatchHint = hint, errorMessage = null) }
    }

    fun submitStage() {
        val stage = _uiState.value.selectedStage
        viewModelScope.launch {
            _uiState.update { it.copy(isBusy = true, errorMessage = null) }
            when (val res = repository.submitOnboarding(OnboardingRequest(step = "STAGE", stage = stage.name))) {
                is NetworkResult.Success -> applyProfileToState(res.data.profile)
                is NetworkResult.ApiError -> _uiState.update { it.copy(isBusy = false, errorMessage = res.message) }
                is NetworkResult.NetworkFailure -> _uiState.update { it.copy(isBusy = false, errorMessage = "Gagal menyimpan tahap.") }
            }
        }
    }

    fun submitGrade(grade: Int) {
        viewModelScope.launch {
            _uiState.update { it.copy(isBusy = true, errorMessage = null) }
            when (val res = repository.submitOnboarding(OnboardingRequest(step = "GRADE", grade = grade))) {
                is NetworkResult.Success -> applyProfileToState(res.data.profile)
                is NetworkResult.ApiError -> _uiState.update { it.copy(isBusy = false, errorMessage = res.message) }
                is NetworkResult.NetworkFailure -> _uiState.update { it.copy(isBusy = false, errorMessage = "Gagal menyimpan kelas.") }
            }
        }
    }

    fun submitProfileInfo(name: String, avatarId: String) {
        val trimmed = name.trim()
        if (trimmed.length !in 2..20) {
            _uiState.update { it.copy(errorMessage = "Nama panggilan harus 2–20 karakter.") }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isBusy = true, errorMessage = null, displayName = trimmed, avatarId = avatarId) }
            when (val res = repository.submitOnboarding(OnboardingRequest(step = "PROFILE", displayName = trimmed, avatarId = avatarId))) {
                is NetworkResult.Success -> applyProfileToState(res.data.profile)
                is NetworkResult.ApiError -> _uiState.update { it.copy(isBusy = false, errorMessage = res.message) }
                is NetworkResult.NetworkFailure -> _uiState.update { it.copy(isBusy = false, errorMessage = "Gagal menyimpan profil.") }
            }
        }
    }

    fun startPlacement() {
        viewModelScope.launch {
            _uiState.update { it.copy(isBusy = true, errorMessage = null) }
            when (val res = repository.startPlacementSession()) {
                is NetworkResult.Success -> _uiState.update {
                    it.copy(
                        isBusy = false,
                        placementSessionId = res.data.sessionId,
                        placementQuestions = res.data.questions,
                        placementIndex = 0,
                        placementAnswers = emptyList(),
                        route = AppRoute.PLACEMENT_TEST,
                    )
                }
                is NetworkResult.ApiError -> _uiState.update { it.copy(isBusy = false, errorMessage = res.message) }
                is NetworkResult.NetworkFailure -> _uiState.update { it.copy(isBusy = false, errorMessage = "Gagal memulai penempatan.") }
            }
        }
    }

    fun answerPlacement(option: String) {
        val st = _uiState.value
        val currentQ = st.placementQuestions.getOrNull(st.placementIndex) ?: return
        val updatedAnswers = st.placementAnswers + SubmitAnswerDto(currentQ.id, option)
        if (st.placementIndex + 1 < st.placementQuestions.size) {
            _uiState.update { it.copy(placementIndex = st.placementIndex + 1, placementAnswers = updatedAnswers) }
        } else {
            val sid = st.placementSessionId ?: return
            viewModelScope.launch {
                _uiState.update { it.copy(isBusy = true, errorMessage = null) }
                when (val res = repository.submitPlacementAnswers(sid, updatedAnswers)) {
                    is NetworkResult.Success -> _uiState.update {
                        it.copy(
                            isBusy = false,
                            recommendedStartLevel = res.data.recommendedStartLevel ?: res.data.level,
                            route = AppRoute.O8,
                        )
                    }
                    is NetworkResult.ApiError -> _uiState.update { it.copy(isBusy = false, errorMessage = res.message) }
                    is NetworkResult.NetworkFailure -> _uiState.update { it.copy(isBusy = false, errorMessage = "Gagal mengirim jawaban.") }
                }
            }
        }
    }

    fun skipPlacement() {
        _uiState.update { it.copy(recommendedStartLevel = null, route = AppRoute.O8, errorMessage = null) }
    }

    fun completeOnboarding() {
        viewModelScope.launch {
            _uiState.update { it.copy(isBusy = true, errorMessage = null) }
            when (val res = repository.submitOnboarding(OnboardingRequest(step = "COMPLETE"))) {
                is NetworkResult.Success -> applyProfileToState(res.data.profile)
                is NetworkResult.ApiError -> _uiState.update { it.copy(isBusy = false, errorMessage = res.message) }
                is NetworkResult.NetworkFailure -> _uiState.update { it.copy(isBusy = false, errorMessage = "Gagal menyelesaikan onboarding.") }
            }
        }
    }

    fun updateGradeOnly(grade: Int) {
        viewModelScope.launch {
            _uiState.update { it.copy(isBusy = true, errorMessage = null) }
            when (val res = repository.updateGrade(grade)) {
                is NetworkResult.Success -> applyProfileToState(res.data)
                is NetworkResult.ApiError -> _uiState.update { it.copy(isBusy = false, errorMessage = res.message) }
                is NetworkResult.NetworkFailure -> _uiState.update { it.copy(isBusy = false, errorMessage = "Gagal memperbarui kelas.") }
            }
        }
    }

    fun prepareStageChange(targetStage: Stage) {
        val defaultGrade = StageRules.gradesForStage(targetStage).firstOrNull()
        _uiState.update {
            it.copy(pendingTargetStage = targetStage, pendingTargetGrade = defaultGrade, route = AppRoute.STAGE_CONFIRM, errorMessage = null)
        }
    }

    fun confirmStageChange() {
        val target = _uiState.value.pendingTargetStage ?: return
        val grade = _uiState.value.pendingTargetGrade
        viewModelScope.launch {
            _uiState.update { it.copy(isBusy = true, errorMessage = null) }
            when (val res = repository.changeStage(target.name, grade)) {
                is NetworkResult.Success -> {
                    val dir = res.data.direction
                    applyProfileToState(res.data.profile)
                    _uiState.update { it.copy(stageChangeDirection = dir, route = AppRoute.STAGE_DONE) }
                }
                is NetworkResult.ApiError -> {
                    val nextAt = res.details?.get("nextAllowedAt")?.jsonPrimitive?.content
                    val msg = if (res.code == "STAGE_CHANGE_COOLDOWN" && nextAt != null) {
                        "${res.message} Dapat diubah lagi pada: ${nextAt.take(10)}"
                    } else {
                        res.message
                    }
                    _uiState.update { it.copy(isBusy = false, errorMessage = msg) }
                }
                is NetworkResult.NetworkFailure -> _uiState.update { it.copy(isBusy = false, errorMessage = "Gagal mengubah tahap.") }
            }
        }
    }

    fun dismissJulyBanner() {
        val year = currentYearProvider()
        viewModelScope.launch {
            repository.dismissJulyReminder(year)
            _uiState.update { it.copy(showJulyBanner = false) }
        }
    }
}
