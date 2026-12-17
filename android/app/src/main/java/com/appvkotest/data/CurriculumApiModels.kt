package com.appvkotest.data

import kotlinx.serialization.Serializable

@Serializable
data class CurriculumCategoryDto(
    val code: String,
    val name: String,
    val description: String,
    val isMainPath: Boolean = true,
    val displayOrder: Int = 0,
)

@Serializable
data class CurriculumCategoriesResponse(
    val categories: List<CurriculumCategoryDto>,
)

@Serializable
data class CurriculumTierDto(
    val tierId: Int,
    val code: String,
    val name: String,
    val startLevel: Int,
    val endLevel: Int,
    val defaultDifficulty: String,
    val description: String = "",
)

@Serializable
data class CurriculumTiersResponse(
    val tiers: List<CurriculumTierDto>,
)

@Serializable
data class CurriculumCategoryWeightDto(
    val category: String,
    val weight: Int,
)

@Serializable
data class CurriculumLevelDto(
    val levelId: Int,
    val tierId: Int,
    val title: String,
    val questionCount: Int,
    val categoryWeights: List<CurriculumCategoryWeightDto>,
    val minPassAccuracyPct: Int,
    val minValidAnswers: Int,
    val minDifficulty: String,
    val maxDifficulty: String,
    val isBossLevel: Boolean = false,
    val timeLimitSeconds: Int? = null,
    val configVersion: String = "tier-cfg-v1.0",
)

@Serializable
data class CurriculumLevelsResponse(
    val levels: List<CurriculumLevelDto>,
)

@Serializable
data class LevelStatusDto(
    val levelId: Int,
    val tierId: Int,
    val title: String,
    val status: String, // LOCKED, AVAILABLE, IN_PROGRESS, COMPLETED
    val stars: Int = 0,
    val isBossLevel: Boolean = false,
)

@Serializable
data class MainPathProgressDto(
    val userId: String,
    val currentLevel: Int,
    val highestUnlockedLevel: Int,
    val completedLevels: List<Int> = emptyList(),
    val currentTierId: Int,
    val updatedAt: String = "",
    val levelStars: Map<String, Int> = emptyMap(),
)

@Serializable
data class SkillStatDto(
    val userId: String,
    val category: String,
    val currentDifficulty: String,
    val totalValidAnswers: Int = 0,
    val totalCorrectAnswers: Int = 0,
    val answersSinceLastChange: Int = 0,
    val lastEvaluatedAt: String? = null,
    val lastConfigVersion: String? = null,
)

@Serializable
data class LastSessionSummaryDto(
    val sessionId: String,
    val mode: String,
    val levelId: Int? = null,
    val submittedAt: String? = null,
    val accuracyPct: Int? = null,
)

@Serializable
data class CurriculumProgressResponse(
    val progress: MainPathProgressDto,
    val skillStats: Map<String, SkillStatDto> = emptyMap(),
    val levelStatuses: List<LevelStatusDto> = emptyList(),
    val overallProgressPct: Int = 0,
    val lastSession: LastSessionSummaryDto? = null,
    val adaptiveConfigVersion: String = "adaptive-v1.0",
)

@Serializable
data class CreateCurriculumSessionRequest(
    val mode: String = "MAIN_LEVEL",
    val levelId: Int? = null,
    val category: String? = null,
    val questionCount: Int? = null,
    val forceNew: Boolean = false,
)

@Serializable
data class CurriculumQuestionDto(
    val id: String,
    val category: String,
    val difficulty: String,
    val levelId: Int? = null,
    val type: String,
    val promptText: String,
    val options: List<String> = emptyList(),
    val estimatedTimeSeconds: Int = 30,
    val contentVersion: String = "qgen-v1.0",
    val questionVersion: String = "qgen-v1.0",
)

@Serializable
data class SavedCurriculumAnswerDto(
    val questionId: String,
    val selectedOption: String,
    val answerStatus: String,
    val responseDurationMs: Long = 0L,
    val answeredAt: String = "",
)

@Serializable
data class CurriculumSessionResponse(
    val sessionId: String,
    val mode: String,
    val status: String,
    val resumed: Boolean = false,
    val levelId: Int? = null,
    val tierId: Int? = null,
    val tierName: String? = null,
    val category: String? = null,
    val isBossLevel: Boolean = false,
    val minPassAccuracyPct: Int? = null,
    val timeLimitSeconds: Int? = null,
    val configVersion: String = "tier-cfg-v1.0",
    val questionCount: Int = 0,
    val answeredCount: Int = 0,
    val startedAt: String = "",
    val difficultySnapshot: Map<String, String> = emptyMap(),
    val questions: List<CurriculumQuestionDto> = emptyList(),
    val savedAnswers: List<SavedCurriculumAnswerDto> = emptyList(),
)

@Serializable
data class ActiveCurriculumSessionResponse(
    val session: CurriculumSessionResponse? = null,
)

@Serializable
data class SaveSingleAnswerRequest(
    val questionId: String,
    val questionVersion: String? = null,
    val answer: String? = null,
    val status: String? = null,
    val responseDurationMs: Long = 0L,
)

@Serializable
data class SaveSingleAnswerResponse(
    val saved: Boolean,
    val alreadySaved: Boolean = false,
    val questionId: String,
    val answerStatus: String? = null,
    val answeredCount: Int = 0,
)

@Serializable
data class SubmitCurriculumRequest(
    val sessionId: String,
    val answers: List<SubmitAnswerDto> = emptyList(),
)

@Serializable
data class LevelProgressionDto(
    val levelId: Int,
    val tierId: Int,
    val passed: Boolean,
    val accuracyPct: Int,
    val stars: Int,
    val previousHighestUnlockedLevel: Int,
    val newHighestUnlockedLevel: Int,
    val nextSequentialLevel: Int,
    val reasonCode: String,
    val reason: String,
)

@Serializable
data class AdaptiveEvaluationDto(
    val userId: String,
    val levelId: Int? = null,
    val category: String,
    val previousDifficulty: String,
    val newDifficulty: String,
    val totalValidAnswers: Int,
    val correctAnswers: Int,
    val accuracyPct: Double,
    val configVersion: String,
    val decisionCode: String,
    val remedialRecommended: Boolean = false,
    val reason: String = "",
)

@Serializable
data class CurriculumRewardDto(
    val gainedExp: Int,
    val stars: Int,
    val totalExp: Int,
    val profileLevel: Int,
    val leveledUpProfile: Boolean = false,
)

@Serializable
data class CategoryAssessmentDto(
    val category: String,
    val totalQuestions: Int,
    val validAnswered: Int,
    val correctCount: Int,
    val wrongCount: Int,
    val skippedCount: Int,
    val invalidCount: Int,
    val accuracyPct: Int? = null,
    val historicalValidSampleCount: Int = 0,
    val minRequiredSample: Int = 10,
    val sampleSufficient: Boolean = false,
    val statusMessage: String = "",
)

@Serializable
data class AssessmentReportDto(
    val totalQuestions: Int,
    val answeredQuestions: Int,
    val validAnswers: Int,
    val correctAnswers: Int,
    val wrongAnswers: Int,
    val skippedAnswers: Int,
    val invalidAnswers: Int,
    val accuracyPct: Int,
    val totalDurationMs: Long = 0L,
    val averageDurationMs: Long = 0L,
    val categoryResults: List<CategoryAssessmentDto> = emptyList(),
    val feedbackSummary: String = "",
    val nextRecommendation: String = "",
)

@Serializable
data class CurriculumReviewItemDto(
    val questionId: String,
    val category: String,
    val difficulty: String,
    val promptText: String,
    val userAnswer: String,
    val correctAnswer: String,
    val validity: String,
    val isCorrect: Boolean,
    val responseTimeMs: Long? = null,
    val explanation: String = "",
)

@Serializable
data class SubmitCurriculumResponse(
    val sessionId: String,
    val mode: String,
    val sessionStatus: String = "COMPLETED",
    val levelProgression: LevelProgressionDto? = null,
    val adaptiveEvaluations: List<AdaptiveEvaluationDto> = emptyList(),
    val reward: CurriculumRewardDto,
    val assessment: AssessmentReportDto,
    val reviewItems: List<CurriculumReviewItemDto> = emptyList(),
)

@Serializable
data class ContentPackageQuestionEvaluationDto(
    val correctAnswer: String,
    val explanation: String = "",
)

@Serializable
data class ContentPackageQuestionDto(
    val id: String,
    val category: String,
    val difficulty: String,
    val levelId: Int? = null,
    val type: String,
    val promptText: String,
    val options: List<String> = emptyList(),
    val estimatedTimeSeconds: Int = 30,
    val contentVersion: String = "qgen-v1.0",
    val questionVersion: String = "qgen-v1.0",
    val evaluation: ContentPackageQuestionEvaluationDto,
)

@Serializable
data class ContentPackageResponse(
    val packageId: String,
    val packageVersion: String,
    val levelId: Int,
    val tierId: Int,
    val levelConfigVersion: String,
    val difficultySnapshot: Map<String, String> = emptyMap(),
    val generatedAt: String,
    val questions: List<ContentPackageQuestionDto>,
)

@Serializable
data class RewardEventDto(
    val source: String,
    val amount: Int,
    val sessionId: String,
    val createdAt: String,
)

@Serializable
data class RewardSummaryResponse(
    val totalExp: Int,
    val profileLevel: Int,
    val expInLevel: Int,
    val nextLevelExp: Int,
    val history: List<RewardEventDto> = emptyList(),
)

// Phase 3 DTOs — Cognitive Analytics, Recommendations, Remedial & History
@Serializable
data class CategoryAnalyticsDto(
    val category: String,
    val totalValidAnswers: Int = 0,
    val correctAnswers: Int = 0,
    val accuracyPct: Int? = null,
    val avgResponseTimeMs: Long = 0L,
    val currentDifficulty: String = "D1",
    val sampleSufficient: Boolean = false,
    val minRequiredSample: Int = 10,
    val trendLabel: String = "Data Belum Cukup",
    val consistencyPct: Int? = null,
)

@Serializable
data class PersonalizedRecommendationDto(
    val id: String,
    val category: String,
    val priority: String,
    val targetMode: String,
    val recommendedDifficulty: String,
    val title: String,
    val reason: String,
)

@Serializable
data class RemedialPlanDto(
    val needed: Boolean = false,
    val category: String? = null,
    val difficulty: String? = null,
    val questionCount: Int = 6,
    val reason: String = "",
)

@Serializable
data class CognitiveAnalyticsResponse(
    val range: String = "all",
    val minRequiredSample: Int = 10,
    val categories: List<CategoryAnalyticsDto> = emptyList(),
    val recommendations: List<PersonalizedRecommendationDto> = emptyList(),
    val remedialPlan: RemedialPlanDto? = null,
)

@Serializable
data class LearningHistoryItemDto(
    val sessionId: String,
    val mode: String,
    val levelId: Int? = null,
    val category: String? = null,
    val status: String,
    val startedAt: String = "",
    val submittedAt: String? = null,
    val accuracyPct: Int? = null,
    val validAnswers: Int = 0,
    val correctAnswers: Int = 0,
    val averageDurationMs: Long = 0L,
)

@Serializable
data class LearningHistoryResponse(
    val range: String = "30d",
    val sessions: List<LearningHistoryItemDto> = emptyList(),
)

@Serializable
data class StartRemedialRequest(
    val category: String? = null,
)

// Phase 4 DTOs — Hybrid Cloud Sync, Account Linking & Deletion
@Serializable
data class OutboxSyncItemDto(
    val eventId: String,
    val eventType: String,
    val aggregateId: String,
    val payloadVersion: String = "v1",
    val payloadJson: String = "{}",
)

@Serializable
data class SyncBatchRequest(
    val events: List<OutboxSyncItemDto>,
)

@Serializable
data class SyncBatchResponse(
    val syncedCount: Int = 0,
    val duplicateCount: Int = 0,
    val serverTime: String = "",
)

@Serializable
data class CloudAuthRequest(
    val email: String,
    val password: String,
    val existingUserId: String? = null,
)

@Serializable
data class CloudAuthResponse(
    val accountId: String,
    val email: String,
    val userId: String,
    val token: String,
    val expiresAt: String,
)

@Serializable
data class DeletionResponse(
    val requestId: String,
    val status: String,
    val completedAt: String? = null,
)

// Phase 5 DTOs — Achievements
@Serializable
data class AchievementDto(
    val code: String,
    val title: String,
    val description: String,
    val unlocked: Boolean = false,
    val unlockedAt: String? = null,
)

@Serializable
data class AchievementsResponse(
    val achievements: List<AchievementDto> = emptyList(),
)
