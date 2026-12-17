package com.appvkotest.data

interface AppRepository {
    suspend fun getCachedProfile(): ProfileDto?
    suspend fun ensureAuthAndFetchProfile(): NetworkResult<ProfileDto>
    suspend fun submitOnboarding(request: OnboardingRequest): NetworkResult<OnboardingResponse>
    suspend fun updateGrade(grade: Int): NetworkResult<ProfileDto>
    suspend fun changeStage(stage: String, grade: Int?): NetworkResult<StageChangeResponse>
    suspend fun startPlacementSession(): NetworkResult<CreateSessionResponse>
    suspend fun submitPlacementAnswers(sessionId: String, answers: List<SubmitAnswerDto>): NetworkResult<SubmitResponse>
    suspend fun getProgress(): NetworkResult<ProgressResponse>
    suspend fun startLevelSession(category: String, level: Int, count: Int = 3): NetworkResult<CreateSessionResponse>
    suspend fun submitLevelAnswers(sessionId: String, answers: List<SubmitAnswerDto>): NetworkResult<SubmitResponse>
    suspend fun uploadProjectiveDrawing(level: Int, imageDataUrl: String, strokeCount: Int, drawingMs: Long): NetworkResult<ProjectiveDrawingResponse>
    suspend fun getHistory(limit: Int = 20): NetworkResult<HistoryResponse> =
        NetworkResult.Success(HistoryResponse(emptyMap(), emptyList()))
    suspend fun getSessionReview(sessionId: String): NetworkResult<SessionReviewResponse> =
        NetworkResult.ApiError(501, "NOT_IMPLEMENTED", "Not implemented")
    suspend fun getJulyDismissedYear(): Int?
    suspend fun dismissJulyReminder(year: Int)
}

class NetworkPsychotestRepository(
    private val api: PsychotestApi,
    private val tokenStorage: TokenStorage,
    private val profileCache: ProfileCache,
) : AppRepository {

    override suspend fun getCachedProfile(): ProfileDto? = profileCache.getCachedProfile()

    override suspend fun ensureAuthAndFetchProfile(): NetworkResult<ProfileDto> {
        if (tokenStorage.getToken().isNullOrBlank()) {
            when (val authRes = safeApiCall { api.createAuthSession() }) {
                is NetworkResult.Success -> tokenStorage.saveToken(authRes.data.token)
                is NetworkResult.ApiError -> return authRes
                is NetworkResult.NetworkFailure -> return authRes
            }
        }
        val profileRes = safeApiCall { api.getProfile() }
        if (profileRes is NetworkResult.Success) {
            profileCache.saveProfile(profileRes.data)
        } else if (profileRes is NetworkResult.ApiError && profileRes.statusCode == 401) {
            tokenStorage.clearToken()
        }
        return profileRes
    }

    override suspend fun submitOnboarding(request: OnboardingRequest): NetworkResult<OnboardingResponse> {
        if (tokenStorage.getToken().isNullOrBlank()) {
            when (val authRes = safeApiCall { api.createAuthSession() }) {
                is NetworkResult.Success -> tokenStorage.saveToken(authRes.data.token)
                is NetworkResult.ApiError -> return authRes
                is NetworkResult.NetworkFailure -> return authRes
            }
        }
        var res = safeApiCall { api.submitOnboarding(request) }
        if (res is NetworkResult.ApiError && res.statusCode == 401) {
            tokenStorage.clearToken()
            when (val authRes = safeApiCall { api.createAuthSession() }) {
                is NetworkResult.Success -> {
                    tokenStorage.saveToken(authRes.data.token)
                    res = safeApiCall { api.submitOnboarding(request) }
                }
                is NetworkResult.ApiError -> return authRes
                is NetworkResult.NetworkFailure -> return authRes
            }
        }
        if (res is NetworkResult.Success) {
            profileCache.saveProfile(res.data.profile)
        }
        return res
    }

    override suspend fun updateGrade(grade: Int): NetworkResult<ProfileDto> {
        val res = safeApiCall { api.updateGrade(GradeUpdateRequest(grade)) }
        return when (res) {
            is NetworkResult.Success -> {
                profileCache.saveProfile(res.data.profile)
                NetworkResult.Success(res.data.profile)
            }
            is NetworkResult.ApiError -> res
            is NetworkResult.NetworkFailure -> res
        }
    }

    override suspend fun changeStage(stage: String, grade: Int?): NetworkResult<StageChangeResponse> {
        val res = safeApiCall { api.changeStage(StageChangeRequest(stage = stage, grade = grade, confirm = true)) }
        if (res is NetworkResult.Success) {
            profileCache.saveProfile(res.data.profile)
        }
        return res
    }

    override suspend fun startPlacementSession(): NetworkResult<CreateSessionResponse> =
        safeApiCall { api.createTestSession(CreateSessionRequest(category = "COGNITIVE", level = 0, count = 6, purpose = "PLACEMENT")) }

    override suspend fun submitPlacementAnswers(sessionId: String, answers: List<SubmitAnswerDto>): NetworkResult<SubmitResponse> =
        safeApiCall { api.submitAnswers(SubmitRequest(sessionId = sessionId, answers = answers)) }

    override suspend fun getProgress(): NetworkResult<ProgressResponse> =
        safeApiCall { api.getProgress() }

    override suspend fun startLevelSession(category: String, level: Int, count: Int): NetworkResult<CreateSessionResponse> =
        safeApiCall { api.createTestSession(CreateSessionRequest(category = category, level = level, count = count, purpose = "LEVEL")) }

    override suspend fun submitLevelAnswers(sessionId: String, answers: List<SubmitAnswerDto>): NetworkResult<SubmitResponse> =
        safeApiCall { api.submitAnswers(SubmitRequest(sessionId = sessionId, answers = answers)) }

    override suspend fun uploadProjectiveDrawing(level: Int, imageDataUrl: String, strokeCount: Int, drawingMs: Long): NetworkResult<ProjectiveDrawingResponse> =
        safeApiCall { api.uploadProjectiveDrawing(ProjectiveDrawingRequest(level, imageDataUrl, strokeCount, drawingMs)) }

    override suspend fun getHistory(limit: Int): NetworkResult<HistoryResponse> =
        safeApiCall { api.getHistory(limit) }

    override suspend fun getSessionReview(sessionId: String): NetworkResult<SessionReviewResponse> =
        safeApiCall { api.getSessionReview(sessionId) }

    override suspend fun getJulyDismissedYear(): Int? = profileCache.getJulyDismissedYear()

    override suspend fun dismissJulyReminder(year: Int) = profileCache.dismissJulyReminder(year)
}
