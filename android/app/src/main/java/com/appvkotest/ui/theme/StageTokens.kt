package com.appvkotest.ui.theme

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

enum class Stage {
    SD, SMP, SMA, KULIAH, KERJA
}

data class StageTokens(
    val stage: Stage,
    val isDark: Boolean,
    val bg: Color,
    val card: Color,
    val ink: Color,
    val muted: Color,
    val line: Color,
    val accent: Color,
    val onAccent: Color,
    val soft: Color,
    val accentInk: Color,
    val expBar: Color,
    val catCognitive: Color,
    val catAccuracy: Color,
    val catProjective: Color,
    val catSituational: Color,
    val errorBg: Color,
    val errorInk: Color,
    val cardRadius: Dp,
    val buttonRadius: Dp,
    val titleWeight: Int,
    val questionTextSp: Int,
    val optionTextSp: Int,
)

/**
 * Neutral, clean, and professional design system applied uniformly across all stages.
 */
object StageTokenRegistry {
    fun tokensFor(stage: Stage, systemDark: Boolean): StageTokens {
        if (systemDark) {
            return StageTokens(
                stage = stage,
                isDark = true,
                bg = Color(0xFF0B1120),
                card = Color(0xFF111827),
                ink = Color(0xFFF1F5F9),
                muted = Color(0xFF94A3B8),
                line = Color(0xFF1F2937),
                accent = Color(0xFF60A5FA),
                onAccent = Color(0xFF0B1120),
                soft = Color(0xFF1E293B),
                accentInk = Color(0xFFBFDBFE),
                expBar = Color(0xFF60A5FA),
                catCognitive = Color(0xFF60A5FA),
                catAccuracy = Color(0xFF34D399),
                catProjective = Color(0xFF94A3B8),
                catSituational = Color(0xFFCBD5E1),
                errorBg = Color(0xFF450A0A),
                errorInk = Color(0xFFFECACA),
                cardRadius = 12.dp,
                buttonRadius = 8.dp,
                titleWeight = 600,
                questionTextSp = 18,
                optionTextSp = 16,
            )
        }

        return StageTokens(
            stage = stage,
            isDark = false,
            bg = Color(0xFFF8FAFC),
            card = Color(0xFFFFFFFF),
            ink = Color(0xFF0F172A),
            muted = Color(0xFF475569),
            line = Color(0xFFE2E8F0),
            accent = Color(0xFF1E40AF),
            onAccent = Color(0xFFFFFFFF),
            soft = Color(0xFFEFF6FF),
            accentInk = Color(0xFF1E3A8A),
            expBar = Color(0xFF2563EB),
            catCognitive = Color(0xFF1E40AF),
            catAccuracy = Color(0xFF0F766E),
            catProjective = Color(0xFF475569),
            catSituational = Color(0xFF334155),
            errorBg = Color(0xFFFEE2E2),
            errorInk = Color(0xFF991B1B),
            cardRadius = 12.dp,
            buttonRadius = 8.dp,
            titleWeight = 600,
            questionTextSp = 18,
            optionTextSp = 16,
        )
    }
}
