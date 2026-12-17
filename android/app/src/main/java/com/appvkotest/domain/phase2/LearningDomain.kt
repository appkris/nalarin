package com.appvkotest.domain.phase2

import com.appvkotest.domain.phase1.CognitiveCategory
import com.appvkotest.domain.phase1.DifficultyLevel
import kotlinx.serialization.Serializable
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Phase 2 domain murni (tanpa dependensi Android) untuk Core Cognitive Learning Engine.
 * Memakai ulang CognitiveCategory, DifficultyLevel, RuleBasedAdaptiveEngine dan
 * SequentialLevelProgression dari Phase 1; tidak ada algoritma adaptive/progression baru di sini.
 * Aturannya identik dengan backend `assessment-engine.ts`.
 */

enum class LevelUiStatus { LOCKED, AVAILABLE, IN_PROGRESS, COMPLETED }

enum class SessionStatus {
    CREATED, IN_PROGRESS, SUBMITTED, EVALUATED, COMPLETED, ABANDONED;

    val isActive: Boolean get() = this == CREATED || this == IN_PROGRESS

    fun canTransitionTo(next: SessionStatus): Boolean = when (this) {
        CREATED -> next == IN_PROGRESS || next == SUBMITTED || next == ABANDONED
        IN_PROGRESS -> next == IN_PROGRESS || next == SUBMITTED || next == ABANDONED
        SUBMITTED -> next == EVALUATED
        EVALUATED -> next == COMPLETED
        COMPLETED -> next == COMPLETED
        ABANDONED -> next == ABANDONED
    }
}

enum class AnswerStatus { VALID, INVALID, SKIPPED }

@Serializable
data class QuestionItem(
    val id: String,
    val category: String,
    val difficulty: DifficultyLevel,
    val type: String,
    val promptText: String,
    val options: List<String>,
    val version: String,
    val correctAnswer: String,
    val explanation: String,
    val estimatedSeconds: Int = 30,
)

@Serializable
data class EvaluatedAnswer(
    val questionId: String,
    val category: String,
    val difficulty: DifficultyLevel,
    val promptText: String,
    val selectedOption: String,
    val expectedAnswer: String,
    val status: AnswerStatus,
    val isCorrect: Boolean,
    val durationMs: Long,
    val explanation: String,
)

object AnswerValidator {
    const val MAX_DURATION_MS = 600_000L
    private const val MAX_ANSWER_LENGTH = 500

    /** Correctness selalu dihitung di sini, tidak pernah diterima dari UI/klien. */
    fun validate(
        question: QuestionItem,
        rawAnswer: String?,
        explicitStatus: AnswerStatus? = null,
        questionVersion: String? = null,
        rawDurationMs: Long? = null,
    ): EvaluatedAnswer {
        val duration = (rawDurationMs ?: 0L).coerceIn(0L, MAX_DURATION_MS)

        fun build(selected: String, status: AnswerStatus, correct: Boolean, dur: Long = duration) = EvaluatedAnswer(
            questionId = question.id,
            category = question.category,
            difficulty = question.difficulty,
            promptText = question.promptText,
            selectedOption = selected,
            expectedAnswer = question.correctAnswer,
            status = status,
            isCorrect = correct,
            durationMs = dur,
            explanation = question.explanation,
        )

        if (questionVersion != null && questionVersion != question.version) {
            return build(rawAnswer.orEmpty(), AnswerStatus.INVALID, false, 0L)
        }
        if (explicitStatus == AnswerStatus.SKIPPED || rawAnswer == null) {
            return build("", AnswerStatus.SKIPPED, false)
        }
        val trimmed = rawAnswer.trim()
        if (trimmed.isEmpty() || trimmed == "SKIPPED") return build("", AnswerStatus.SKIPPED, false)
        if (explicitStatus == AnswerStatus.INVALID || trimmed == "__INVALID__" || trimmed.length > MAX_ANSWER_LENGTH) {
            return build(trimmed.take(MAX_ANSWER_LENGTH), AnswerStatus.INVALID, false)
        }
        if (question.options.isNotEmpty() && trimmed !in question.options) {
            return build(trimmed, AnswerStatus.INVALID, false)
        }
        return build(trimmed, AnswerStatus.VALID, trimmed == question.correctAnswer)
    }
}

@Serializable
data class CategoryAssessment(
    val category: String,
    val totalQuestions: Int,
    val validAnswered: Int,
    val correctCount: Int,
    val wrongCount: Int,
    val skippedCount: Int,
    val invalidCount: Int,
    val accuracyPct: Int?,
    val historicalValidSamples: Int,
    val minRequiredSample: Int,
    val sampleSufficient: Boolean,
    val statusMessage: String,
)

@Serializable
data class AssessmentReport(
    val totalQuestions: Int,
    val validAnswers: Int,
    val correctAnswers: Int,
    val wrongAnswers: Int,
    val skippedAnswers: Int,
    val invalidAnswers: Int,
    val accuracyPct: Int,
    val totalDurationMs: Long,
    val averageDurationMs: Long,
    val categories: List<CategoryAssessment>,
    val feedbackSummary: String,
    val nextRecommendation: String,
)

object AssessmentCalculator {
    /**
     * accuracy = round(benar / valid * 100); 0 bila tidak ada jawaban valid.
     * SKIPPED dan INVALID tidak masuk denominator. Bahasa non-diagnostik.
     */
    fun build(
        items: List<EvaluatedAnswer>,
        historicalValidByCategory: Map<String, Int> = emptyMap(),
        minSample: Int = 10,
    ): AssessmentReport {
        val main = items.filter { CognitiveCategory.isMainPathCategory(it.category) }
        val valid = main.filter { it.status == AnswerStatus.VALID }
        val correct = valid.count { it.isCorrect }
        val skipped = main.count { it.status == AnswerStatus.SKIPPED }
        val invalid = main.count { it.status == AnswerStatus.INVALID }
        val accuracy = if (valid.isNotEmpty()) ((correct.toDouble() / valid.size) * 100.0).roundToInt() else 0
        val totalDur = main.sumOf { it.durationMs }
        val avgDur = if (valid.isNotEmpty()) (totalDur.toDouble() / valid.size).roundToInt().toLong() else 0L

        val categories = CognitiveCategory.entries.map { cat ->
            val ci = main.filter { it.category == cat.name }
            val cv = ci.filter { it.status == AnswerStatus.VALID }
            val cc = cv.count { it.isCorrect }
            val hist = historicalValidByCategory[cat.name] ?: cv.size
            val sufficient = hist >= minSample
            val acc = if (cv.isNotEmpty()) ((cc.toDouble() / cv.size) * 100.0).roundToInt() else null
            val msg = when {
                ci.isEmpty() && sufficient -> "Kategori ${cat.name} tidak diujikan pada sesi ini."
                !sufficient -> "Data latihan kategori ${cat.name} masih perlu ditambah ($hist/$minSample jawaban valid) sebelum menyimpulkan tren."
                else -> "Akurasi sesi pada kategori ${cat.name}: ${acc ?: 0}%."
            }
            CategoryAssessment(
                category = cat.name,
                totalQuestions = ci.size,
                validAnswered = cv.size,
                correctCount = cc,
                wrongCount = cv.size - cc,
                skippedCount = ci.count { it.status == AnswerStatus.SKIPPED },
                invalidCount = ci.count { it.status == AnswerStatus.INVALID },
                accuracyPct = acc,
                historicalValidSamples = hist,
                minRequiredSample = minSample,
                sampleSufficient = sufficient,
                statusMessage = msg,
            )
        }

        val feedback = if (valid.isEmpty()) {
            "Belum ada jawaban valid yang tercatat pada sesi latihan ini."
        } else {
            "Jawaban benar Anda mencapai $accuracy% ($correct dari ${valid.size} soal terjawab valid) pada sesi latihan ini."
        }
        val lowest = categories.filter { it.sampleSufficient && it.accuracyPct != null }.minByOrNull { it.accuracyPct ?: 100 }
        val insufficient = categories.filter { it.totalQuestions > 0 && !it.sampleSufficient }.map { it.category }
        val next = when {
            valid.isEmpty() -> "Ulangi sesi latihan ini dan jawab seluruh soal untuk melihat evaluasi latihan."
            lowest != null && (lowest.accuracyPct ?: 100) < 75 ->
                "Latihan berikutnya dapat difokuskan pada penguatan kategori ${lowest.category} sambil menyesuaikan tingkat kesulitan."
            insufficient.isNotEmpty() ->
                "Lanjutkan latihan berikutnya untuk menambah sampel data pada kategori ${insufficient.take(2).joinToString(" & ")}."
            else -> "Performa latihan konsisten. Lanjutkan ke sesi berikutnya; tingkat kesulitan soal akan menyesuaikan secara bertahap."
        }

        return AssessmentReport(
            totalQuestions = main.size,
            validAnswers = valid.size,
            correctAnswers = correct,
            wrongAnswers = valid.size - correct,
            skippedAnswers = skipped,
            invalidAnswers = invalid,
            accuracyPct = accuracy,
            totalDurationMs = totalDur,
            averageDurationMs = avgDur,
            categories = categories,
            feedbackSummary = feedback,
            nextRecommendation = next,
        )
    }
}

/**
 * Mengukur durasi aktif di foreground. Waktu saat aplikasi di background tidak dihitung.
 * Clock diinjeksi agar dapat diuji.
 */
class ActiveTimeTracker(private val clock: () -> Long) {
    private var accumulated = 0L
    private var runningSince: Long? = null

    fun start() { accumulated = 0L; runningSince = clock() }
    fun pause() {
        runningSince?.let { accumulated += max(0L, clock() - it) }
        runningSince = null
    }
    fun resume() { if (runningSince == null) runningSince = clock() }
    fun stop(): Long { pause(); return min(accumulated, AnswerValidator.MAX_DURATION_MS) }
    fun reset() { accumulated = 0L; runningSince = null }
}
