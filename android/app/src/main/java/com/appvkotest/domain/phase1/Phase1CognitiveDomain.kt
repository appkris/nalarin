package com.appvkotest.domain.phase1

import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Phase 1 Domain Model, 5-Tier (55 Level) Configuration & Rule-Based Adaptive Engine (Android Mirror)
 *
 * Selaras 1:1 dengan spesifikasi backend `src/domain/model.ts`, `tier-config.ts`, dan `adaptive-engine.ts`.
 * Memisahkan secara ketat:
 *  A. Level Progression (1..55 berurutan)
 *  B. Adaptive Difficulty (D1..D4 per kategori)
 *  C. Reward System (EXP Ledger)
 */

enum class CognitiveCategory(val titleId: String) {
    NUMERICAL("Penalaran Numerik"),
    LOGICAL("Penalaran Logis"),
    VERBAL("Penalaran Verbal"),
    ABSTRACT("Penalaran Abstrak"),
    SPATIAL("Penalaran Spasial"),
    CONCENTRATION("Konsentrasi & Ketelitian"),
    PROBLEM_SOLVING("Pemecahan Masalah");

    companion object {
        fun fromCodeOrNull(code: String): CognitiveCategory? =
            entries.firstOrNull { it.name.equals(code.trim(), ignoreCase = true) }

        fun isMainPathCategory(code: String): Boolean = fromCodeOrNull(code) != null
    }
}

enum class DifficultyLevel(val rank: Int, val label: String) {
    D1(1, "Easy"),
    D2(2, "Medium"),
    D3(3, "Hard"),
    D4(4, "Advanced");

    fun step(delta: Int): DifficultyLevel {
        val entries = DifficultyLevel.entries
        val idx = (ordinal + delta).coerceIn(0, entries.lastIndex)
        return entries[idx]
    }

    companion object {
        fun clamp(
            target: DifficultyLevel,
            minBound: DifficultyLevel = D1,
            maxBound: DifficultyLevel = D4,
        ): DifficultyLevel {
            val lo = min(minBound.ordinal, maxBound.ordinal)
            val hi = max(minBound.ordinal, maxBound.ordinal)
            return entries[target.ordinal.coerceIn(lo, hi)]
        }
    }
}

data class TierDefinition(
    val tierId: Int,
    val code: String,
    val name: String,
    val startLevel: Int,
    val endLevel: Int,
    val defaultDifficulty: DifficultyLevel,
)

data class CategoryWeight(
    val category: String,
    val weight: Int,
)

data class LevelConfiguration(
    val levelId: Int,
    val tierId: Int,
    val title: String,
    val questionCount: Int,
    val categoryWeights: List<CategoryWeight>,
    val minPassAccuracyPct: Int = 70,
    val minValidAnswers: Int = questionCount,
    val minDifficulty: DifficultyLevel = DifficultyLevel.D1,
    val maxDifficulty: DifficultyLevel = DifficultyLevel.D4,
    val isBossLevel: Boolean = false,
    val timeLimitSeconds: Int? = null,
    val configVersion: String = CurriculumCatalog.CONFIG_VERSION,
)

object CurriculumCatalog {
    const val CONFIG_VERSION = "tier-cfg-v1.0"
    const val TOTAL_LEVELS = 55

    val tiers: List<TierDefinition> = listOf(
        TierDefinition(1, "FOUNDATION", "Foundation", 1, 10, DifficultyLevel.D1),
        TierDefinition(2, "EXPLORATION", "Exploration", 11, 20, DifficultyLevel.D1),
        TierDefinition(3, "ANALYTICAL", "Analytical", 21, 30, DifficultyLevel.D2),
        TierDefinition(4, "STRATEGIC", "Strategic", 31, 42, DifficultyLevel.D3),
        TierDefinition(5, "PROFESSIONAL", "Professional", 43, 55, DifficultyLevel.D3),
    )

    fun tierForLevel(levelId: Int): TierDefinition =
        tiers.firstOrNull { levelId in it.startLevel..it.endLevel }
            ?: throw IllegalArgumentException("Level $levelId di luar rentang 1..$TOTAL_LEVELS")

    val levels: List<LevelConfiguration> by lazy {
        val presets = listOf(
            listOf(CategoryWeight("NUMERICAL", 3), CategoryWeight("CONCENTRATION", 2)),
            listOf(CategoryWeight("VERBAL", 3), CategoryWeight("LOGICAL", 2)),
            listOf(CategoryWeight("ABSTRACT", 3), CategoryWeight("SPATIAL", 2)),
            listOf(CategoryWeight("PROBLEM_SOLVING", 3), CategoryWeight("NUMERICAL", 2)),
            listOf(CategoryWeight("LOGICAL", 2), CategoryWeight("ABSTRACT", 2), CategoryWeight("CONCENTRATION", 1)),
            listOf(CategoryWeight("VERBAL", 2), CategoryWeight("PROBLEM_SOLVING", 2), CategoryWeight("SPATIAL", 1)),
            listOf(CategoryWeight("NUMERICAL", 2), CategoryWeight("LOGICAL", 2), CategoryWeight("VERBAL", 2)),
        )

        (1..TOTAL_LEVELS).map { lv ->
            val tier = tierForLevel(lv)
            val isBoss = lv == tier.endLevel
            val qCount = when {
                isBoss -> 14
                tier.tierId <= 2 -> 8
                tier.tierId <= 4 -> 10
                else -> 12
            }
            val (minD, maxD) = when (tier.tierId) {
                1 -> DifficultyLevel.D1 to DifficultyLevel.D2
                2 -> DifficultyLevel.D1 to DifficultyLevel.D3
                3 -> DifficultyLevel.D2 to DifficultyLevel.D3
                4 -> DifficultyLevel.D2 to DifficultyLevel.D4
                else -> DifficultyLevel.D3 to DifficultyLevel.D4
            }
            val weights = if (isBoss) {
                CognitiveCategory.entries.map { CategoryWeight(it.name, 1) }
            } else {
                presets[(lv - tier.startLevel) % presets.size]
            }
            LevelConfiguration(
                levelId = lv,
                tierId = tier.tierId,
                title = if (isBoss) "${tier.name} — Evaluasi Akhir Tier ${tier.tierId}" else "${tier.name} · Level $lv",
                questionCount = qCount,
                categoryWeights = weights,
                minPassAccuracyPct = if (isBoss) 75 else 70,
                minValidAnswers = qCount,
                minDifficulty = minD,
                maxDifficulty = maxD,
                isBossLevel = isBoss,
                timeLimitSeconds = if (isBoss) qCount * 35 else null,
            )
        }
    }
}

enum class AnswerValidity {
    VALID, SKIPPED, TIMEOUT, INVALID
}

data class AnswerSample(
    val questionId: String,
    val category: String,
    val difficulty: DifficultyLevel,
    val isCorrect: Boolean,
    val validity: AnswerValidity = AnswerValidity.VALID,
    val responseTimeMs: Long? = null,
)

data class AdaptiveConfig(
    val configVersion: String = "adaptive-v1.0",
    val minValidAnswers: Int = 10,
    val windowSize: Int = 10,
    val promoteThresholdPct: Double = 90.0,
    val remedialThresholdPct: Double = 70.0,
    val cooldownAnswersAfterChange: Int = 5,
    val enableRemedialAction: Boolean = true,
) {
    init {
        require(minValidAnswers >= 1) { "minValidAnswers harus >= 1" }
        require(remedialThresholdPct >= 0.0 && promoteThresholdPct <= 100.0 && remedialThresholdPct < promoteThresholdPct) {
            "Threshold tidak valid"
        }
    }
}

enum class AdaptiveDecisionCode {
    INSUFFICIENT_SAMPLE,
    COOLDOWN_ACTIVE,
    PROMOTE_DIFFICULTY,
    AT_MAX_DIFFICULTY,
    RETAIN_DIFFICULTY,
    DEMOTE_FOR_REMEDIAL,
    AT_MIN_DIFFICULTY_REMEDIAL,
    NON_MAIN_CATEGORY_IGNORED,
}

data class AdaptiveEvaluationResult(
    val userId: String,
    val levelId: Int?,
    val category: String,
    val previousDifficulty: DifficultyLevel,
    val newDifficulty: DifficultyLevel,
    val totalValidAnswers: Int,
    val correctAnswers: Int,
    val accuracyPct: Double,
    val configVersion: String,
    val decisionCode: AdaptiveDecisionCode,
    val remedialRecommended: Boolean,
    val changed: Boolean,
    val nextAnswersSinceLastChange: Int,
)

object RuleBasedAdaptiveEngine {
    fun evaluate(
        userId: String,
        category: String,
        currentDifficulty: DifficultyLevel,
        answerHistory: List<AnswerSample>,
        levelId: Int? = null,
        answersSinceLastChange: Int? = null,
        lastEvaluatedSampleCount: Int? = null,
        minAllowedDifficulty: DifficultyLevel = DifficultyLevel.D1,
        maxAllowedDifficulty: DifficultyLevel = DifficultyLevel.D4,
        config: AdaptiveConfig = AdaptiveConfig(),
    ): AdaptiveEvaluationResult {
        val safeCurrent = DifficultyLevel.clamp(currentDifficulty, minAllowedDifficulty, maxAllowedDifficulty)

        if (category.equals("PROJECTIVE", ignoreCase = true) || !CognitiveCategory.isMainPathCategory(category)) {
            return AdaptiveEvaluationResult(
                userId = userId,
                levelId = levelId,
                category = category,
                previousDifficulty = safeCurrent,
                newDifficulty = safeCurrent,
                totalValidAnswers = 0,
                correctAnswers = 0,
                accuracyPct = 0.0,
                configVersion = config.configVersion,
                decisionCode = AdaptiveDecisionCode.NON_MAIN_CATEGORY_IGNORED,
                remedialRecommended = false,
                changed = false,
                nextAnswersSinceLastChange = 0,
            )
        }

        val validCategorySamples = answerHistory.filter {
            it.category.equals(category, ignoreCase = true) && it.validity == AnswerValidity.VALID
        }
        val totalValidAllTime = validCategorySamples.size
        val effWindow = max(config.windowSize, config.minValidAnswers)
        val windowSamples = validCategorySamples.takeLast(effWindow)
        val windowValid = windowSamples.size
        val windowCorrect = windowSamples.count { it.isCorrect }
        val accuracyPct = if (windowValid > 0) ((windowCorrect.toDouble() / windowValid) * 10000.0).roundToInt() / 100.0 else 0.0
        val sinceChange = answersSinceLastChange ?: totalValidAllTime

        if (windowValid < config.minValidAnswers) {
            return AdaptiveEvaluationResult(
                userId = userId,
                levelId = levelId,
                category = category,
                previousDifficulty = safeCurrent,
                newDifficulty = safeCurrent,
                totalValidAnswers = windowValid,
                correctAnswers = windowCorrect,
                accuracyPct = accuracyPct,
                configVersion = config.configVersion,
                decisionCode = AdaptiveDecisionCode.INSUFFICIENT_SAMPLE,
                remedialRecommended = false,
                changed = false,
                nextAnswersSinceLastChange = sinceChange,
            )
        }

        val isDuplicate = lastEvaluatedSampleCount != null && lastEvaluatedSampleCount == totalValidAllTime
        val isCooldown = answersSinceLastChange != null && answersSinceLastChange < config.cooldownAnswersAfterChange
        if (isDuplicate || isCooldown) {
            return AdaptiveEvaluationResult(
                userId = userId,
                levelId = levelId,
                category = category,
                previousDifficulty = safeCurrent,
                newDifficulty = safeCurrent,
                totalValidAnswers = windowValid,
                correctAnswers = windowCorrect,
                accuracyPct = accuracyPct,
                configVersion = config.configVersion,
                decisionCode = AdaptiveDecisionCode.COOLDOWN_ACTIVE,
                remedialRecommended = false,
                changed = false,
                nextAnswersSinceLastChange = sinceChange,
            )
        }

        var newDiff = safeCurrent
        var code = AdaptiveDecisionCode.RETAIN_DIFFICULTY
        var remedial = false

        if (accuracyPct >= config.promoteThresholdPct) {
            val stepped = DifficultyLevel.clamp(safeCurrent.step(1), minAllowedDifficulty, maxAllowedDifficulty)
            if (stepped != safeCurrent) {
                newDiff = stepped
                code = AdaptiveDecisionCode.PROMOTE_DIFFICULTY
            } else {
                code = AdaptiveDecisionCode.AT_MAX_DIFFICULTY
            }
        } else if (accuracyPct < config.remedialThresholdPct) {
            remedial = config.enableRemedialAction
            val stepped = DifficultyLevel.clamp(safeCurrent.step(-1), minAllowedDifficulty, maxAllowedDifficulty)
            if (stepped != safeCurrent) {
                newDiff = stepped
                code = AdaptiveDecisionCode.DEMOTE_FOR_REMEDIAL
            } else {
                code = AdaptiveDecisionCode.AT_MIN_DIFFICULTY_REMEDIAL
            }
        }

        val changed = newDiff != safeCurrent
        return AdaptiveEvaluationResult(
            userId = userId,
            levelId = levelId,
            category = category,
            previousDifficulty = safeCurrent,
            newDifficulty = newDiff,
            totalValidAnswers = windowValid,
            correctAnswers = windowCorrect,
            accuracyPct = accuracyPct,
            configVersion = config.configVersion,
            decisionCode = code,
            remedialRecommended = remedial,
            changed = changed,
            nextAnswersSinceLastChange = if (changed) 0 else sinceChange,
        )
    }
}

data class LevelProgressionResult(
    val levelId: Int,
    val passed: Boolean,
    val accuracyPct: Int,
    val stars: Int,
    val newHighestUnlockedLevel: Int,
)

object SequentialLevelProgression {
    fun evaluate(
        levelConfig: LevelConfiguration,
        currentHighestUnlockedLevel: Int,
        answers: List<AnswerSample>,
    ): LevelProgressionResult {
        val safeHighest = currentHighestUnlockedLevel.coerceIn(1, CurriculumCatalog.TOTAL_LEVELS)
        if (levelConfig.levelId > safeHighest) {
            return LevelProgressionResult(levelConfig.levelId, false, 0, 0, safeHighest)
        }
        val mainAnswers = answers.filter { CognitiveCategory.isMainPathCategory(it.category) }
        if (answers.isNotEmpty() && mainAnswers.isEmpty()) {
            return LevelProgressionResult(levelConfig.levelId, false, 0, 0, safeHighest)
        }
        val validSubmitted = mainAnswers.filter { it.validity == AnswerValidity.VALID }
        val denominator = max(levelConfig.minValidAnswers, mainAnswers.count { it.validity != AnswerValidity.INVALID })
        if (validSubmitted.size < levelConfig.minValidAnswers || denominator <= 0) {
            return LevelProgressionResult(levelConfig.levelId, false, 0, 0, safeHighest)
        }
        val correct = validSubmitted.count { it.isCorrect }
        val acc = ((correct.toDouble() / denominator) * 100.0).roundToInt()
        if (acc < levelConfig.minPassAccuracyPct) {
            return LevelProgressionResult(levelConfig.levelId, false, acc, 0, safeHighest)
        }
        val stars = when {
            acc >= 95 -> 3
            acc >= 85 -> 2
            else -> 1
        }
        val nextHighest = if (levelConfig.levelId == safeHighest && safeHighest < CurriculumCatalog.TOTAL_LEVELS) {
            safeHighest + 1
        } else {
            safeHighest
        }
        return LevelProgressionResult(levelConfig.levelId, true, acc, stars, nextHighest)
    }
}
