package com.appvkotest.data

import com.appvkotest.BuildConfig
import kotlinx.serialization.json.Json
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Response
import retrofit2.HttpException
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query
import java.util.concurrent.TimeUnit

class AuthInterceptor(private val tokenStorage: TokenStorage) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val reqBuilder = chain.request().newBuilder()
        val token = tokenStorage.getToken()
        if (!token.isNullOrBlank()) {
            reqBuilder.addHeader("Authorization", "Bearer $token")
        }
        return chain.proceed(reqBuilder.build())
    }
}

interface PsychotestApi {
    @POST("api/v1/auth/session")
    suspend fun createAuthSession(): AuthSessionResponse

    @GET("api/v1/profile")
    suspend fun getProfile(): ProfileDto

    @POST("api/v1/profile/onboarding")
    suspend fun submitOnboarding(@Body body: OnboardingRequest): OnboardingResponse

    @PATCH("api/v1/profile/grade")
    suspend fun updateGrade(@Body body: GradeUpdateRequest): GradeUpdateResponse

    @POST("api/v1/profile/stage")
    suspend fun changeStage(@Body body: StageChangeRequest): StageChangeResponse

    @GET("api/v1/progress")
    suspend fun getProgress(): ProgressResponse

    @POST("api/v1/tests/sessions")
    suspend fun createTestSession(@Body body: CreateSessionRequest): CreateSessionResponse

    @POST("api/v1/tests/submit")
    suspend fun submitAnswers(@Body body: SubmitRequest): SubmitResponse

    @POST("api/v1/tests/projective-drawing")
    suspend fun uploadProjectiveDrawing(@Body body: ProjectiveDrawingRequest): ProjectiveDrawingResponse

    @GET("api/v1/history")
    suspend fun getHistory(@Query("limit") limit: Int = 20): HistoryResponse

    @GET("api/v1/tests/sessions/{sessionId}/review")
    suspend fun getSessionReview(@Path("sessionId") sessionId: String): SessionReviewResponse

    // Phase 1 & Phase 2 Curriculum Endpoints
    @GET("api/v1/curriculum/tiers")
    suspend fun getCurriculumTiers(): CurriculumTiersResponse

    @GET("api/v1/curriculum/levels")
    suspend fun getCurriculumLevels(@Query("tierId") tierId: Int? = null): CurriculumLevelsResponse

    @GET("api/v1/curriculum/progress")
    suspend fun getCurriculumProgress(): CurriculumProgressResponse

    @GET("api/v1/curriculum/rewards")
    suspend fun getCurriculumRewards(@Query("limit") limit: Int = 30): RewardSummaryResponse

    @GET("api/v1/curriculum/content-package")
    suspend fun getCurriculumContentPackage(@Query("levelId") levelId: Int): ContentPackageResponse

    @GET("api/v1/curriculum/sessions/active")
    suspend fun getActiveCurriculumSession(): ActiveCurriculumSessionResponse

    @POST("api/v1/curriculum/sessions")
    suspend fun createCurriculumSession(@Body body: CreateCurriculumSessionRequest): CurriculumSessionResponse

    @POST("api/v1/curriculum/sessions/{sessionId}/answers")
    suspend fun saveCurriculumAnswer(
        @Path("sessionId") sessionId: String,
        @Body body: SaveSingleAnswerRequest,
    ): SaveSingleAnswerResponse

    @POST("api/v1/curriculum/sessions/{sessionId}/abandon")
    suspend fun abandonCurriculumSession(@Path("sessionId") sessionId: String)

    @POST("api/v1/curriculum/submit")
    suspend fun submitCurriculumSession(@Body body: SubmitCurriculumRequest): SubmitCurriculumResponse

    @GET("api/v1/curriculum/sessions/{sessionId}/result")
    suspend fun getCurriculumSessionResult(@Path("sessionId") sessionId: String): SubmitCurriculumResponse

    // Phase 3 Endpoints — Analytics, Recommendations, Remedial & History
    @GET("api/v1/curriculum/analytics")
    suspend fun getCurriculumAnalytics(@Query("range") range: String = "all"): CognitiveAnalyticsResponse

    @GET("api/v1/curriculum/history")
    suspend fun getCurriculumHistory(@Query("range") range: String = "30d"): LearningHistoryResponse

    @POST("api/v1/curriculum/remedial/sessions")
    suspend fun startRemedialSession(@Body body: StartRemedialRequest): CurriculumSessionResponse

    // Phase 4 Endpoints — Hybrid Sync, Cloud Account & Deletion
    @POST("api/v1/sync")
    suspend fun syncOutboxBatch(@Body body: SyncBatchRequest): SyncBatchResponse

    @POST("api/v1/auth/register")
    suspend fun registerCloudAccount(@Body body: CloudAuthRequest): CloudAuthResponse

    @POST("api/v1/auth/login")
    suspend fun loginCloudAccount(@Body body: CloudAuthRequest): CloudAuthResponse

    @POST("api/v1/account/link-device")
    suspend fun linkDeviceToCloud(@Body body: CloudAuthRequest): CloudAuthResponse

    @POST("api/v1/account/deletion-request")
    suspend fun requestAccountDeletion(): DeletionResponse

    @GET("api/v1/curriculum/achievements")
    suspend fun getCurriculumAchievements(): AchievementsResponse
}

object NetworkClientFactory {
    val json: Json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
    }

    fun createApi(
        tokenStorage: TokenStorage,
        baseUrl: String = BuildConfig.BASE_URL,
    ): PsychotestApi {
        val client = OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(15, TimeUnit.SECONDS)
            .writeTimeout(15, TimeUnit.SECONDS)
            .addInterceptor(AuthInterceptor(tokenStorage))
            .build()

        return Retrofit.Builder()
            .baseUrl(baseUrl)
            .client(client)
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(PsychotestApi::class.java)
    }
}

suspend fun <T> safeApiCall(block: suspend () -> T): NetworkResult<T> {
    return try {
        NetworkResult.Success(block())
    } catch (e: HttpException) {
        val raw = e.response()?.errorBody()?.string()
        val parsed = raw?.let {
            runCatching { NetworkClientFactory.json.decodeFromString<ApiErrorEnvelope>(it) }.getOrNull()
        }
        if (parsed != null) {
            NetworkResult.ApiError(
                statusCode = e.code(),
                code = parsed.error.code,
                message = parsed.error.message,
                details = parsed.error.details,
            )
        } else {
            NetworkResult.ApiError(
                statusCode = e.code(),
                code = "HTTP_${e.code()}",
                message = e.message(),
            )
        }
    } catch (t: Throwable) {
        NetworkResult.NetworkFailure(t)
    }
}
