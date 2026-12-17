package com.appvkotest.data

import com.appvkotest.data.local.LearningLocalDatabase
import com.appvkotest.data.local.LocalAnswerRecord
import com.appvkotest.data.local.LocalSessionRecord
import com.appvkotest.data.local.OutboxEventRecord
import com.appvkotest.domain.phase1.AdaptiveConfig
import com.appvkotest.domain.phase1.CognitiveCategory
import com.appvkotest.domain.phase1.CurriculumCatalog
import com.appvkotest.domain.phase1.DifficultyLevel
import com.appvkotest.domain.phase1.RuleBasedAdaptiveEngine
import com.appvkotest.domain.phase1.SequentialLevelProgression
import com.appvkotest.domain.phase1.AnswerSample
import com.appvkotest.domain.phase1.AnswerValidity
import com.appvkotest.domain.phase2.AnswerStatus
import com.appvkotest.domain.phase2.AnswerValidator
import com.appvkotest.domain.phase2.AssessmentCalculator
import com.appvkotest.domain.phase2.QuestionItem
import com.appvkotest.domain.phase2.SessionStatus
import java.time.Instant
import java.util.UUID

sealed interface LearningLoadResult<out T> {
    data class Online<T>(val data: T) : LearningLoadResult<T>
    data class OfflineFallback<T>(val data: T, val reason: String) : LearningLoadResult<T>
    data class Error(val message: String) : LearningLoadResult<Nothing>
}

interface LearningRepository {
    suspend fun loadProgress(profileId: String = "local-profile"): LearningLoadResult<CurriculumProgressResponse>
    suspend fun loadRewards(profileId: String = "local-profile"): LearningLoadResult<RewardSummaryResponse>
    suspend fun getActiveLocalSession(profileId: String = "local-profile"): LocalSessionRecord?
    suspend fun startOrResumeLevelSession(profileId: String, levelId: Int, forceNew: Boolean = false): LearningLoadResult<LocalSessionRecord>
    suspend fun saveAnswer(
        profileId: String,
        sessionId: String,
        question: QuestionItem,
        rawAnswer: String?,
        explicitStatus: AnswerStatus? = null,
        durationMs: Long = 0L,
    ): SaveSingleAnswerResponse
    suspend fun submitSession(profileId: String, sessionId: String): LearningLoadResult<SubmitCurriculumResponse>
    suspend fun abandonSession(sessionId: String)
    suspend fun getResult(sessionId: String): SubmitCurriculumResponse?
    suspend fun cacheContentPackage(levelId: Int): Boolean
    suspend fun getPendingOutboxCount(profileId: String): Int
    suspend fun loadAnalytics(range: String = "all"): LearningLoadResult<CognitiveAnalyticsResponse> =
        LearningLoadResult.OfflineFallback(CognitiveAnalyticsResponse(range), "Mode offline")
    suspend fun loadLearningHistory(range: String = "30d"): LearningLoadResult<LearningHistoryResponse> =
        LearningLoadResult.OfflineFallback(LearningHistoryResponse(range), "Mode offline")
    suspend fun startRemedial(profileId: String, category: String? = null): LearningLoadResult<LocalSessionRecord> =
        LearningLoadResult.Error("Mode remedial membutuhkan koneksi atau paket soal.")
}

/**
 * Repository Local-First untuk Core Cognitive Learning Engine (Phase 2).
 *  - Ketika online: menyinkronkan ke backend REST `/api/v1/curriculum/*`, men-cache progres, dan
 *    mengunduh paket konten level aktif agar siap dikerjakan offline.
 *  - Ketika offline / server tidak terjangkau: menggunakan `LearningLocalDatabase` +
 *    `cached_question_packages`, menjalankan `AnswerValidator`, `AssessmentCalculator`,
 *    `RuleBasedAdaptiveEngine`, `SequentialLevelProgression`, dan mencatat `sync_outbox`.
 */
class OfflineFirstLearningRepository(
    private val api: PsychotestApi,
    private val localDb: LearningLocalDatabase,
    private val tokenStorage: TokenStorage,
) : LearningRepository {

    private suspend fun ensureSessionTokenIfPossible(): Boolean {
        if (!tokenStorage.getToken().isNullOrBlank()) return true
        return when (val r = safeApiCall { api.createAuthSession() }) {
            is NetworkResult.Success -> {
                tokenStorage.saveToken(r.data.token)
                true
            }
            else -> false
        }
    }

    override suspend fun loadProgress(profileId: String): LearningLoadResult<CurriculumProgressResponse> {
        if (ensureSessionTokenIfPossible()) {
            // Kuras sync_outbox otomatis saat koneksi online tersedia
            val pending = localDb.getPendingOutboxEvents(profileId)
            if (pending.isNotEmpty()) {
                val batch = pending.map {
                    OutboxSyncItemDto(it.eventId, it.eventType, it.aggregateId, it.payloadVersion, it.payloadJson)
                }
                when (val syncRes = safeApiCall { api.syncOutboxBatch(SyncBatchRequest(batch)) }) {
                    is NetworkResult.Success -> {
                        val syncedIds = syncRes.data.results
                            .filter { it.status == "SYNCED" || it.status == "DUPLICATE_IGNORED" }
                            .map { it.eventId }
                        if (syncedIds.isNotEmpty()) {
                            localDb.markOutboxEventsSynced(syncedIds)
                        }
                    }
                    else -> Unit
                }
            }
            when (val res = safeApiCall { api.getCurriculumProgress() }) {
                is NetworkResult.Success -> {
                    localDb.saveProgressCache(profileId, res.data, Instant.now().toString())
                    return LearningLoadResult.Online(res.data)
                }
                is NetworkResult.ApiError -> {
                    localDb.getProgressCache(profileId)?.let {
                        return LearningLoadResult.OfflineFallback(it, res.message)
                    }
                    return LearningLoadResult.Error(res.message)
                }
                is NetworkResult.NetworkFailure -> { /* fallback ke cache lokal */ }
            }
        }
        val cached = localDb.getProgressCache(profileId) ?: buildDefaultProgress(profileId)
        return LearningLoadResult.OfflineFallback(cached, "Mode offline aktif. Menampilkan progres tersimpan lokal.")
    }

    override suspend fun loadRewards(profileId: String): LearningLoadResult<RewardSummaryResponse> {
        if (ensureSessionTokenIfPossible()) {
            when (val res = safeApiCall { api.getCurriculumRewards() }) {
                is NetworkResult.Success -> {
                    localDb.saveRewardCache(profileId, res.data, Instant.now().toString())
                    return LearningLoadResult.Online(res.data)
                }
                is NetworkResult.ApiError -> {
                    localDb.getRewardCache(profileId)?.let {
                        return LearningLoadResult.OfflineFallback(it, res.message)
                    }
                }
                is NetworkResult.NetworkFailure -> { /* fallback */ }
            }
        }
        val cached = localDb.getRewardCache(profileId) ?: RewardSummaryResponse(0, 1, 0, 120, emptyList())
        return LearningLoadResult.OfflineFallback(cached, "Mode offline")
    }

    override suspend fun getActiveLocalSession(profileId: String): LocalSessionRecord? =
        localDb.getActiveSession(profileId)

    override suspend fun cacheContentPackage(levelId: Int): Boolean {
        if (!ensureSessionTokenIfPossible()) return false
        return when (val res = safeApiCall { api.getCurriculumContentPackage(levelId) }) {
            is NetworkResult.Success -> {
                localDb.saveContentPackage(res.data)
                true
            }
            else -> false
        }
    }

    override suspend fun startOrResumeLevelSession(
        profileId: String,
        levelId: Int,
        forceNew: Boolean,
    ): LearningLoadResult<LocalSessionRecord> {
        if (!forceNew) {
            localDb.getActiveSession(profileId)?.let { active ->
                if (active.levelId == levelId && active.status.isActive) {
                    return if (active.isOfflineSession) {
                        LearningLoadResult.OfflineFallback(active, "Melanjutkan sesi offline yang tersimpan.")
                    } else {
                        LearningLoadResult.Online(active)
                    }
                }
            }
        }

        if (ensureSessionTokenIfPossible()) {
            val req = CreateCurriculumSessionRequest(mode = "MAIN_LEVEL", levelId = levelId, forceNew = forceNew)
            when (val res = safeApiCall { api.createCurriculumSession(req) }) {
                is NetworkResult.Success -> {
                    val s = res.data
                    val questions = s.questions.map { q ->
                        QuestionItem(
                            id = q.id,
                            category = q.category,
                            difficulty = runCatching { DifficultyLevel.valueOf(q.difficulty) }.getOrDefault(DifficultyLevel.D1),
                            type = q.type,
                            promptText = q.promptText,
                            options = q.options,
                            version = q.questionVersion,
                            correctAnswer = "", // Tidak diekspos API sesi online
                            explanation = "",
                            estimatedSeconds = q.estimatedTimeSeconds,
                        )
                    }
                    val saved = s.savedAnswers.map { a ->
                        LocalAnswerRecord(
                            answerId = UUID.randomUUID().toString(),
                            sessionId = s.sessionId,
                            questionId = a.questionId,
                            questionVersion = "qgen-v1.0",
                            selectedOption = a.selectedOption,
                            status = runCatching { AnswerStatus.valueOf(a.answerStatus) }.getOrDefault(AnswerStatus.VALID),
                            durationMs = a.responseDurationMs,
                            answeredAt = a.answeredAt,
                        )
                    }
                    val rec = LocalSessionRecord(
                        sessionId = s.sessionId,
                        profileId = profileId,
                        mode = s.mode,
                        levelId = s.levelId,
                        category = s.category,
                        status = runCatching { SessionStatus.valueOf(s.status) }.getOrDefault(SessionStatus.CREATED),
                        configVersion = s.configVersion,
                        startedAt = s.startedAt,
                        updatedAt = Instant.now().toString(),
                        isOfflineSession = false,
                        questions = questions,
                        answers = saved,
                    )
                    localDb.upsertSessionWithQuestions(rec)
                    return LearningLoadResult.Online(localDb.getSession(s.sessionId) ?: rec)
                }
                is NetworkResult.ApiError -> return LearningLoadResult.Error(res.message)
                is NetworkResult.NetworkFailure -> { /* jatuh ke mode offline */ }
            }
        }

        // Mode Offline: hanya konten yang sudah tersimpan lokal yang dapat dijalankan
        val pkg = localDb.getContentPackage(levelId)
            ?: return LearningLoadResult.Error(
                "Konten Level $levelId belum tersedia untuk mode offline. Hubungkan ke internet untuk mengunduh paket latihan.",
            )
        val now = Instant.now().toString()
        val sessionId = UUID.randomUUID().toString()
        val questions = pkg.questions.map { q ->
            QuestionItem(
                id = q.id,
                category = q.category,
                difficulty = runCatching { DifficultyLevel.valueOf(q.difficulty) }.getOrDefault(DifficultyLevel.D1),
                type = q.type,
                promptText = q.promptText,
                options = q.options,
                version = q.questionVersion,
                correctAnswer = q.evaluation.correctAnswer,
                explanation = q.evaluation.explanation,
                estimatedSeconds = q.estimatedTimeSeconds,
            )
        }
        val rec = LocalSessionRecord(
            sessionId = sessionId,
            profileId = profileId,
            mode = "MAIN_LEVEL",
            levelId = levelId,
            category = null,
            status = SessionStatus.CREATED,
            configVersion = pkg.levelConfigVersion,
            startedAt = now,
            updatedAt = now,
            isOfflineSession = true,
            questions = questions,
            answers = emptyList(),
        )
        localDb.upsertSessionWithQuestions(
            rec,
            OutboxEventRecord(
                eventId = UUID.randomUUID().toString(),
                profileId = profileId,
                eventType = "SESSION_STARTED",
                aggregateId = sessionId,
                payloadVersion = "v1",
                payloadJson = "{\"levelId\":$levelId,\"packageId\":\"${pkg.packageId}\"}",
                createdAt = now,
                processingStatus = "PENDING",
            ),
        )
        return LearningLoadResult.OfflineFallback(rec, "Sesi dimulai dalam mode offline menggunakan paket ter-cache.")
    }

    override suspend fun saveAnswer(
        profileId: String,
        sessionId: String,
        question: QuestionItem,
        rawAnswer: String?,
        explicitStatus: AnswerStatus?,
        durationMs: Long,
    ): SaveSingleAnswerResponse {
        val session = localDb.getSession(sessionId)
            ?: return SaveSingleAnswerResponse(saved = false, questionId = question.id)

        // Idempotent: jangan menimpa jawaban yang sudah tersimpan pada soal ini
        session.answers.firstOrNull { it.questionId == question.id }?.let { existing ->
            return SaveSingleAnswerResponse(
                saved = false,
                alreadySaved = true,
                questionId = question.id,
                answerStatus = existing.status.name,
                answeredCount = session.answers.size,
            )
        }

        val now = Instant.now().toString()
        val validated = AnswerValidator.validate(
            question = question,
            rawAnswer = rawAnswer,
            explicitStatus = explicitStatus,
            questionVersion = question.version,
            rawDurationMs = durationMs,
        )
        val localAns = LocalAnswerRecord(
            answerId = UUID.randomUUID().toString(),
            sessionId = sessionId,
            questionId = question.id,
            questionVersion = question.version,
            selectedOption = validated.selectedOption,
            status = validated.status,
            durationMs = validated.durationMs,
            answeredAt = now,
        )

        var syncedRemotely = false
        if (!session.isOfflineSession && ensureSessionTokenIfPossible()) {
            val req = SaveSingleAnswerRequest(
                questionId = question.id,
                questionVersion = question.version,
                answer = validated.selectedOption,
                status = validated.status.name,
                responseDurationMs = validated.durationMs,
            )
            if (safeApiCall { api.saveCurriculumAnswer(sessionId, req) } is NetworkResult.Success) {
                syncedRemotely = true
            }
        }

        val outbox = if (!syncedRemotely) {
            OutboxEventRecord(
                eventId = UUID.randomUUID().toString(),
                profileId = profileId,
                eventType = "ANSWER_SUBMITTED",
                aggregateId = sessionId,
                payloadVersion = "v1",
                payloadJson = "{\"questionId\":\"${question.id}\",\"status\":\"${validated.status.name}\"}",
                createdAt = now,
                processingStatus = "PENDING",
            )
        } else null

        localDb.saveAnswerAndTransitionInProgress(localAns, now, outbox)
        val updatedCount = (localDb.getSession(sessionId)?.answers?.size) ?: (session.answers.size + 1)
        return SaveSingleAnswerResponse(
            saved = true,
            alreadySaved = false,
            questionId = question.id,
            answerStatus = validated.status.name,
            answeredCount = updatedCount,
        )
    }

    override suspend fun submitSession(profileId: String, sessionId: String): LearningLoadResult<SubmitCurriculumResponse> {
        localDb.getAssessmentResult(sessionId)?.let { cached ->
            return LearningLoadResult.Online(cached)
        }
        val session = localDb.getSession(sessionId)
            ?: return LearningLoadResult.Error("Sesi tidak ditemukan di penyimpanan lokal.")

        val now = Instant.now().toString()
        if (!session.isOfflineSession && ensureSessionTokenIfPossible()) {
            val payload = session.answers.map {
                SubmitAnswerDto(
                    questionId = it.questionId,
                    answer = if (it.status == AnswerStatus.SKIPPED) "SKIPPED" else it.selectedOption,
                    responseTimeMs = it.durationMs,
                )
            }
            when (val res = safeApiCall { api.submitCurriculumSession(SubmitCurriculumRequest(sessionId, payload)) }) {
                is NetworkResult.Success -> {
                    localDb.markSessionCompleted(sessionId, session.levelId, res.data, now)
                    return LearningLoadResult.Online(res.data)
                }
                is NetworkResult.ApiError -> return LearningLoadResult.Error(res.message)
                is NetworkResult.NetworkFailure -> { /* offline fallback di bawah */ }
            }
        }

        // Evaluasi Lokal Offline (memakai Phase 1 Adaptive Engine + Sequential Progression + Phase 2 AssessmentCalculator)
        val ansMap = session.answers.associateBy { it.questionId }
        val evaluated = session.questions.map { q ->
            val a = ansMap[q.id]
            AnswerValidator.validate(
                question = q,
                rawAnswer = a?.selectedOption,
                explicitStatus = a?.status ?: AnswerStatus.SKIPPED,
                questionVersion = q.version,
                rawDurationMs = a?.durationMs ?: 0L,
            )
        }

        val currentProg = localDb.getProgressCache(profileId) ?: buildDefaultProgress(profileId)
        val report = AssessmentCalculator.build(evaluated)
        val lvId = session.levelId ?: 1
        val lvCfg = CurriculumCatalog.levels.firstOrNull { it.levelId == lvId } ?: CurriculumCatalog.levels.first()
        val samples = evaluated.map {
            AnswerSample(
                questionId = it.questionId,
                category = it.category,
                difficulty = it.difficulty,
                isCorrect = it.isCorrect,
                validity = when (it.status) {
                    AnswerStatus.VALID -> AnswerValidity.VALID
                    AnswerStatus.SKIPPED -> AnswerValidity.SKIPPED
                    AnswerStatus.INVALID -> AnswerValidity.INVALID
                },
                responseTimeMs = it.durationMs,
            )
        }
        val progDecision = SequentialLevelProgression.evaluate(
            levelConfig = lvCfg,
            currentHighestUnlockedLevel = currentProg.progress.highestUnlockedLevel,
            answers = samples,
        )

        val adaptiveResults = evaluated.map { it.category }.distinct().map { cat ->
            val prevDiff = currentProg.skillStats[cat]?.currentDifficulty
                ?.let { runCatching { DifficultyLevel.valueOf(it) }.getOrNull() }
                ?: DifficultyLevel.D1
            val out = RuleBasedAdaptiveEngine.evaluate(
                userId = profileId,
                category = cat,
                currentDifficulty = prevDiff,
                answerHistory = samples,
                levelId = lvId,
                config = AdaptiveConfig(),
            )
            AdaptiveEvaluationDto(
                userId = profileId,
                levelId = lvId,
                category = cat,
                previousDifficulty = out.previousDifficulty.name,
                newDifficulty = out.newDifficulty.name,
                totalValidAnswers = out.totalValidAnswers,
                correctAnswers = out.correctAnswers,
                accuracyPct = out.accuracyPct,
                configVersion = out.configVersion,
                decisionCode = out.decisionCode.name,
                remedialRecommended = out.remedialRecommended,
                reason = "Evaluasi offline lokal (${out.decisionCode.name}).",
            )
        }

        val resultDto = SubmitCurriculumResponse(
            sessionId = sessionId,
            mode = session.mode,
            sessionStatus = "COMPLETED",
            levelProgression = LevelProgressionDto(
                levelId = lvId,
                tierId = lvCfg.tierId,
                passed = progDecision.passed,
                accuracyPct = progDecision.accuracyPct,
                stars = progDecision.stars,
                previousHighestUnlockedLevel = currentProg.progress.highestUnlockedLevel,
                newHighestUnlockedLevel = progDecision.newHighestUnlockedLevel,
                nextSequentialLevel = progDecision.newHighestUnlockedLevel,
                reasonCode = if (progDecision.passed) "LEVEL_PASSED_UNLOCKED_NEXT" else "BELOW_PASS_ACCURACY",
                reason = if (progDecision.passed) "Level $lvId lulus secara offline." else "Belum mencapai syarat kelulusan Level $lvId.",
            ),
            adaptiveEvaluations = adaptiveResults,
            // Reward offline ditandai 0 tervalidasi lokal + event REWARD_PENDING agar tidak memalsukan EXP server
            reward = CurriculumRewardDto(0, progDecision.stars, 0, 1, false),
            assessment = AssessmentReportDto(
                totalQuestions = report.totalQuestions,
                answeredQuestions = report.validAnswers,
                validAnswers = report.validAnswers,
                correctAnswers = report.correctAnswers,
                wrongAnswers = report.wrongAnswers,
                skippedAnswers = report.skippedAnswers,
                invalidAnswers = report.invalidAnswers,
                accuracyPct = report.accuracyPct,
                totalDurationMs = report.totalDurationMs,
                averageDurationMs = report.averageDurationMs,
                categoryResults = report.categories.map { c ->
                    CategoryAssessmentDto(
                        category = c.category,
                        totalQuestions = c.totalQuestions,
                        validAnswered = c.validAnswered,
                        correctCount = c.correctCount,
                        wrongCount = c.wrongCount,
                        skippedCount = c.skippedCount,
                        invalidCount = c.invalidCount,
                        accuracyPct = c.accuracyPct,
                        historicalValidSampleCount = c.historicalValidSamples,
                        minRequiredSample = c.minRequiredSample,
                        sampleSufficient = c.sampleSufficient,
                        statusMessage = c.statusMessage,
                    )
                },
                feedbackSummary = report.feedbackSummary,
                nextRecommendation = report.nextRecommendation,
            ),
            reviewItems = evaluated.map {
                CurriculumReviewItemDto(
                    questionId = it.questionId,
                    category = it.category,
                    difficulty = it.difficulty.name,
                    promptText = it.promptText,
                    userAnswer = it.selectedOption,
                    correctAnswer = it.expectedAnswer,
                    validity = it.status.name,
                    isCorrect = it.isCorrect,
                    responseTimeMs = it.durationMs,
                    explanation = it.explanation,
                )
            },
        )

        val sessionPayload = """{"sessionId":"$sessionId","levelId":$lvId,"answeredCount":${evaluated.size},"submittedAt":"$now"}"""
        val evalPayload = """{"sessionId":"$sessionId","levelId":$lvId,"accuracyPct":${report.accuracyPct},"passed":${completion.passed},"evaluatedAt":"$now"}"""
        val rewardPayload = """{"sessionId":"$sessionId","levelId":$lvId,"expDelta":${if (completion.passed) 20 else 5},"idempotencyKey":"offline-$sessionId"}"""
        val outbox = listOf(
            OutboxEventRecord(UUID.randomUUID().toString(), profileId, "SESSION_SUBMITTED", sessionId, "v1", sessionPayload, now, "PENDING"),
            OutboxEventRecord(UUID.randomUUID().toString(), profileId, "ASSESSMENT_EVALUATED", sessionId, "v1", evalPayload, now, "PENDING"),
            OutboxEventRecord(UUID.randomUUID().toString(), profileId, "REWARD_PENDING", sessionId, "v1", rewardPayload, now, "PENDING"),
        )
        localDb.markSessionCompleted(sessionId, lvId, resultDto, now, outbox)
        return LearningLoadResult.OfflineFallback(
            resultDto,
            "Dievaluasi secara lokal (offline). Reward EXP dicatat sebagai pending hingga sinkronisasi.",
        )
    }

    override suspend fun abandonSession(sessionId: String) {
        val now = Instant.now().toString()
        localDb.markSessionAbandoned(sessionId, now)
        if (ensureSessionTokenIfPossible()) {
            safeApiCall { api.abandonCurriculumSession(sessionId) }
        }
    }

    override suspend fun getResult(sessionId: String): SubmitCurriculumResponse? {
        localDb.getAssessmentResult(sessionId)?.let { return it }
        if (ensureSessionTokenIfPossible()) {
            val r = safeApiCall { api.getCurriculumSessionResult(sessionId) }
            if (r is NetworkResult.Success) {
                localDb.markSessionCompleted(sessionId, r.data.levelProgression?.levelId, r.data, Instant.now().toString())
                return r.data
            }
        }
        return null
    }

    override suspend fun getPendingOutboxCount(profileId: String): Int =
        localDb.getPendingOutboxEvents(profileId).size

    override suspend fun loadAnalytics(range: String): LearningLoadResult<CognitiveAnalyticsResponse> {
        if (ensureSessionTokenIfPossible()) {
            when (val res = safeApiCall { api.getCurriculumAnalytics(range) }) {
                is NetworkResult.Success -> return LearningLoadResult.Online(res.data)
                is NetworkResult.ApiError -> return LearningLoadResult.Error(res.message)
                is NetworkResult.NetworkFailure -> { /* fallback */ }
            }
        }
        return LearningLoadResult.OfflineFallback(CognitiveAnalyticsResponse(range), "Mode offline aktif.")
    }

    override suspend fun loadLearningHistory(range: String): LearningLoadResult<LearningHistoryResponse> {
        if (ensureSessionTokenIfPossible()) {
            when (val res = safeApiCall { api.getCurriculumHistory(range) }) {
                is NetworkResult.Success -> return LearningLoadResult.Online(res.data)
                is NetworkResult.ApiError -> return LearningLoadResult.Error(res.message)
                is NetworkResult.NetworkFailure -> { /* fallback */ }
            }
        }
        return LearningLoadResult.OfflineFallback(LearningHistoryResponse(range), "Mode offline aktif.")
    }

    override suspend fun startRemedial(profileId: String, category: String?): LearningLoadResult<LocalSessionRecord> {
        if (ensureSessionTokenIfPossible()) {
            when (val res = safeApiCall { api.startRemedialSession(StartRemedialRequest(category)) }) {
                is NetworkResult.Success -> {
                    val s = res.data
                    val questions = s.questions.map { q ->
                        QuestionItem(
                            id = q.id,
                            category = q.category,
                            difficulty = runCatching { DifficultyLevel.valueOf(q.difficulty) }.getOrDefault(DifficultyLevel.D1),
                            type = q.type,
                            promptText = q.promptText,
                            options = q.options,
                            version = q.questionVersion,
                            correctAnswer = "",
                            explanation = "",
                            estimatedSeconds = q.estimatedTimeSeconds,
                        )
                    }
                    val rec = LocalSessionRecord(
                        sessionId = s.sessionId,
                        profileId = profileId,
                        mode = "REMEDIAL",
                        levelId = null,
                        category = s.category,
                        status = SessionStatus.CREATED,
                        configVersion = s.configVersion,
                        startedAt = Instant.now().toString(),
                        updatedAt = Instant.now().toString(),
                        isOfflineSession = false,
                        questions = questions,
                        answers = emptyList(),
                    )
                    localDb.upsertSessionWithQuestions(rec)
                    return LearningLoadResult.Online(rec)
                }
                is NetworkResult.ApiError -> return LearningLoadResult.Error(res.message)
                is NetworkResult.NetworkFailure -> { /* offline */ }
            }
        }
        return LearningLoadResult.Error("Sesi remedial membutuhkan koneksi internet.")
    }

    private fun buildDefaultProgress(profileId: String): CurriculumProgressResponse {
        val statuses = CurriculumCatalog.levels.map { lv ->
            LevelStatusDto(
                levelId = lv.levelId,
                tierId = lv.tierId,
                title = lv.title,
                status = if (lv.levelId == 1) "AVAILABLE" else "LOCKED",
                stars = 0,
                isBossLevel = lv.isBossLevel,
            )
        }
        val stats = CognitiveCategory.entries.associate { c ->
            c.name to SkillStatDto(profileId, c.name, DifficultyLevel.D1.name)
        }
        return CurriculumProgressResponse(
            progress = MainPathProgressDto(profileId, 1, 1, emptyList(), 1),
            skillStats = stats,
            levelStatuses = statuses,
            overallProgressPct = 0,
        )
    }
}
