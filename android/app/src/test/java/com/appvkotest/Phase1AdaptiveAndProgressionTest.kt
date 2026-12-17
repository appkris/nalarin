package com.appvkotest

import com.appvkotest.domain.phase1.AdaptiveConfig
import com.appvkotest.domain.phase1.AdaptiveDecisionCode
import com.appvkotest.domain.phase1.AnswerSample
import com.appvkotest.domain.phase1.AnswerValidity
import com.appvkotest.domain.phase1.CognitiveCategory
import com.appvkotest.domain.phase1.CurriculumCatalog
import com.appvkotest.domain.phase1.DifficultyLevel
import com.appvkotest.domain.phase1.RuleBasedAdaptiveEngine
import com.appvkotest.domain.phase1.SequentialLevelProgression
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class Phase1AdaptiveAndProgressionTest {

    private fun samples(category: String, total: Int, correct: Int, diff: DifficultyLevel = DifficultyLevel.D2) =
        (0 until total).map { idx ->
            AnswerSample(
                questionId = "q-$category-$idx",
                category = category,
                difficulty = diff,
                isCorrect = idx < correct,
                validity = AnswerValidity.VALID,
            )
        }

    @Test
    fun `5 tiers and 55 levels match Phase 1 structure`() {
        assertEquals(7, CognitiveCategory.entries.size)
        assertEquals(5, CurriculumCatalog.tiers.size)
        assertEquals(55, CurriculumCatalog.levels.size)
        assertEquals(1..10, CurriculumCatalog.tiers[0].startLevel..CurriculumCatalog.tiers[0].endLevel)
        assertEquals(43..55, CurriculumCatalog.tiers[4].startLevel..CurriculumCatalog.tiers[4].endLevel)
    }

    @Test
    fun `adaptive engine enforces min sample, bounds D1-D4, step 1, cooldown, and PROJECTIVE exclusion`() {
        val underSample = RuleBasedAdaptiveEngine.evaluate(
            userId = "u1",
            category = "NUMERICAL",
            currentDifficulty = DifficultyLevel.D2,
            answerHistory = samples("NUMERICAL", 9, 9),
        )
        assertFalse(underSample.changed)
        assertEquals(AdaptiveDecisionCode.INSUFFICIENT_SAMPLE, underSample.decisionCode)

        val promote = RuleBasedAdaptiveEngine.evaluate(
            userId = "u1",
            category = "NUMERICAL",
            currentDifficulty = DifficultyLevel.D1,
            answerHistory = samples("NUMERICAL", 15, 15),
        )
        assertTrue(promote.changed)
        assertEquals(DifficultyLevel.D2, promote.newDifficulty) // max 1 step

        val d4Cap = RuleBasedAdaptiveEngine.evaluate(
            userId = "u1",
            category = "NUMERICAL",
            currentDifficulty = DifficultyLevel.D4,
            answerHistory = samples("NUMERICAL", 10, 10),
        )
        assertEquals(DifficultyLevel.D4, d4Cap.newDifficulty)

        val d1Floor = RuleBasedAdaptiveEngine.evaluate(
            userId = "u1",
            category = "LOGICAL",
            currentDifficulty = DifficultyLevel.D1,
            answerHistory = samples("LOGICAL", 10, 2),
        )
        assertEquals(DifficultyLevel.D1, d1Floor.newDifficulty)
        assertTrue(d1Floor.remedialRecommended)

        val cooldown = RuleBasedAdaptiveEngine.evaluate(
            userId = "u1",
            category = "VERBAL",
            currentDifficulty = DifficultyLevel.D2,
            answerHistory = samples("VERBAL", 12, 12),
            answersSinceLastChange = 2,
            config = AdaptiveConfig(cooldownAnswersAfterChange = 5),
        )
        assertFalse(cooldown.changed)
        assertEquals(AdaptiveDecisionCode.COOLDOWN_ACTIVE, cooldown.decisionCode)

        val projectiveIgnored = RuleBasedAdaptiveEngine.evaluate(
            userId = "u1",
            category = "PROJECTIVE",
            currentDifficulty = DifficultyLevel.D2,
            answerHistory = samples("PROJECTIVE", 12, 12),
        )
        assertFalse(projectiveIgnored.changed)
        assertEquals(AdaptiveDecisionCode.NON_MAIN_CATEGORY_IGNORED, projectiveIgnored.decisionCode)
    }

    @Test
    fun `sequential progression prevents skipping levels and ignores PROJECTIVE`() {
        val lv1 = CurriculumCatalog.levels[0]
        val lv2 = CurriculumCatalog.levels[1]

        val jumpAttempt = SequentialLevelProgression.evaluate(
            levelConfig = lv2,
            currentHighestUnlockedLevel = 1,
            answers = samples("NUMERICAL", lv2.questionCount, lv2.questionCount),
        )
        assertFalse(jumpAttempt.passed)
        assertEquals(1, jumpAttempt.newHighestUnlockedLevel)

        val projAttempt = SequentialLevelProgression.evaluate(
            levelConfig = lv1,
            currentHighestUnlockedLevel = 1,
            answers = samples("PROJECTIVE", lv1.questionCount, lv1.questionCount),
        )
        assertFalse(projAttempt.passed)

        val passLv1 = SequentialLevelProgression.evaluate(
            levelConfig = lv1,
            currentHighestUnlockedLevel = 1,
            answers = samples("NUMERICAL", lv1.questionCount, lv1.questionCount),
        )
        assertTrue(passLv1.passed)
        assertEquals(2, passLv1.newHighestUnlockedLevel)
    }
}
