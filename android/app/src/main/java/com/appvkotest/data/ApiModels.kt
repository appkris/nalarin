package com.appvkotest.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject

@Serializable
data class ApiErrorDetail(
    val code: String,
    val message: String,
    val details: JsonObject? = null,
)

@Serializable
data class ApiErrorEnvelope(
    val error: ApiErrorDetail,
)

sealed interface NetworkResult<out T> {
    data class Success<T>(val data: T) : NetworkResult<T>
    data class ApiError(
        val statusCode: Int,
        val code: String,
        val message: String,
        val details: JsonObject? = null,
    ) : NetworkResult<Nothing>
    data class NetworkFailure(val cause: Throwable) : NetworkResult<Nothing>
}

@Serializable
data class AuthSessionResponse(
    val userId: String,
    val token: String,
    val expiresAt: String,
)

@Serializable
data class StageStateDto(
    val stage: String,
    val startLevel: Int,
    val placementScore: Int? = null,
)

@Serializable
data class ProfileDto(
    val id: String,
    val displayName: String? = null,
    val avatarId: String? = null,
    val birthYear: Int? = null,
    val stage: String,
    val grade: Int? = null,
    val stageChangedAt: String? = null,
    val onboardingStep: String,
    val onboardingCompletedAt: String? = null,
    val consentStatus: String,
    val stageStates: List<StageStateDto> = emptyList(),
)

@Serializable
data class OnboardingRequest(
    val step: String,
    val birthYear: Int? = null,
    val stage: String? = null,
    val grade: Int? = null,
    val displayName: String? = null,
    val avatarId: String? = null,
    val consentAccepted: Boolean? = null,
)

@Serializable
data class OnboardingResponse(
    val profile: ProfileDto,
    val nextStep: String,
    val suggestedStage: String? = null,
    val stageMismatchHint: String? = null,
    val recommendedStartLevel: Int? = null,
)

@Serializable
data class GradeUpdateRequest(val grade: Int)

@Serializable
data class GradeUpdateResponse(val profile: ProfileDto)

@Serializable
data class StageChangeRequest(
    val stage: String,
    val grade: Int? = null,
    val confirm: Boolean = true,
)

@Serializable
data class StageChangeResponse(
    val profile: ProfileDto,
    val startLevels: Map<String, Int>,
    val direction: String,
    val placementOffered: Boolean,
)

@Serializable
data class ProgressProfileDto(
    val totalExp: Int,
    val profileLevel: Int,
    val tierIndex: Int,
    val tier: String,
    val tierIcon: String? = null,
    val expInLevel: Int,
    val nextLevelExp: Int,
    val streakDays: Int = 0,
)

@Serializable
data class ProgressResponse(
    val userId: String,
    val stage: String,
    val levels: Map<String, Int>,
    val levelStars: Map<String, Map<String, Int>>,
    val profile: ProgressProfileDto,
)

@Serializable
data class CreateSessionRequest(
    val category: String = "COGNITIVE",
    val level: Int = 0,
    val count: Int = 5,
    val purpose: String = "LEVEL",
)

@Serializable
data class QuestionDto(
    val id: String,
    val stage: String,
    val category: String,
    val level: Int,
    val type: String,
    val promptText: String,
    val imageUrl: String? = null,
    val options: List<String>? = null,
    val timeLimitSeconds: Int? = null,
)

@Serializable
data class CreateSessionResponse(
    val sessionId: String,
    val stage: String,
    val purpose: String,
    val category: String,
    val level: Int,
    val questions: List<QuestionDto>,
)

@Serializable
data class SubmitAnswerDto(
    val questionId: String,
    val answer: String,
    val responseTimeMs: Long? = null,
)

@Serializable
data class SubmitRequest(
    val sessionId: String,
    val answers: List<SubmitAnswerDto>,
)

@Serializable
data class ReviewItemDto(
    val questionId: String,
    val promptText: String,
    val userAnswer: String,
    val correctAnswer: String? = null,
    val isCorrect: Boolean,
    val responseTimeMs: Long? = null,
    val explanation: String? = null,
)

@Serializable
data class SessionInsightDto(
    val title: String,
    val summary: String,
    val suggestion: String,
)

@Serializable
data class SubmitResponse(
    val category: String,
    val level: Int,
    val score: Double,
    val passed: Boolean,
    val unlockedLevel: Int,
    val stars: Int,
    val gainedExp: Int,
    val profileLevel: Int,
    val tierIndex: Int,
    val tier: String,
    val leveledUpProfile: Boolean,
    val tierChanged: Boolean,
    val previousTier: String,
    val feedback: String,
    val recommendedStartLevel: Int? = null,
    val reviewItems: List<ReviewItemDto> = emptyList(),
    val insight: SessionInsightDto? = null,
)

@Serializable
data class ProjectiveDrawingRequest(
    val level: Int,
    val imageDataUrl: String,
    val strokeCount: Int,
    val drawingMs: Long,
)

@Serializable
data class ProjectiveDrawingResponse(
    val saved: Boolean,
    val fileName: String,
)

@Serializable
data class CategorySummaryDto(
    val totalSessions: Int,
    val avgScore: Int,
    val passCount: Int,
)

@Serializable
data class HistorySessionDto(
    val sessionId: String,
    val stage: String,
    val category: String,
    val level: Int,
    val score: Double,
    val passed: Boolean,
    val stars: Int,
    val gainedExp: Int,
    val submittedAt: String,
)

@Serializable
data class HistoryResponse(
    val summaryByCategory: Map<String, CategorySummaryDto>,
    val sessions: List<HistorySessionDto>,
)

@Serializable
data class SessionReviewResponse(
    val sessionId: String,
    val stage: String,
    val category: String,
    val level: Int,
    val submittedAt: String? = null,
    val result: SubmitResponse? = null,
    val items: List<ReviewItemDto> = emptyList(),
)
