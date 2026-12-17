package com.appvkotest.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.appvkotest.R

val LocalStageTokens = staticCompositionLocalOf<StageTokens> {
    StageTokenRegistry.tokensFor(Stage.SD, systemDark = false)
}

@OptIn(ExperimentalTextApi::class)
private fun variableFont(resId: Int, weight: FontWeight): Font = Font(
    resId = resId,
    weight = weight,
    variationSettings = FontVariation.Settings(FontVariation.weight(weight.weight)),
)

fun fontFamilyForStage(stage: Stage): FontFamily = when (stage) {
    Stage.SD -> FontFamily(
        variableFont(R.font.nunito, FontWeight.SemiBold),
        variableFont(R.font.nunito, FontWeight.ExtraBold),
    )
    Stage.SMP, Stage.SMA -> FontFamily(
        variableFont(R.font.space_grotesk, FontWeight.Medium),
        variableFont(R.font.space_grotesk, FontWeight.Bold),
    )
    Stage.KULIAH, Stage.KERJA -> FontFamily(
        variableFont(R.font.ibm_plex_sans, FontWeight.Normal),
        variableFont(R.font.ibm_plex_sans, FontWeight.Medium),
        variableFont(R.font.ibm_plex_sans, FontWeight.SemiBold),
    )
}

@Composable
fun StageThemeProvider(
    stage: Stage,
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    val tokens = StageTokenRegistry.tokensFor(stage, systemDark = darkTheme)
    val family = fontFamilyForStage(stage)

    val colorScheme = if (tokens.isDark) {
        darkColorScheme(
            primary = tokens.accent,
            onPrimary = tokens.onAccent,
            primaryContainer = tokens.soft,
            onPrimaryContainer = tokens.accentInk,
            background = tokens.bg,
            onBackground = tokens.ink,
            surface = tokens.card,
            onSurface = tokens.ink,
            surfaceVariant = tokens.soft,
            onSurfaceVariant = tokens.muted,
            outline = tokens.line,
            error = tokens.errorInk,
            errorContainer = tokens.errorBg,
            onErrorContainer = tokens.errorInk,
        )
    } else {
        lightColorScheme(
            primary = tokens.accent,
            onPrimary = tokens.onAccent,
            primaryContainer = tokens.soft,
            onPrimaryContainer = tokens.accentInk,
            background = tokens.bg,
            onBackground = tokens.ink,
            surface = tokens.card,
            onSurface = tokens.ink,
            surfaceVariant = tokens.soft,
            onSurfaceVariant = tokens.muted,
            outline = tokens.line,
            error = tokens.errorInk,
            errorContainer = tokens.errorBg,
            onErrorContainer = tokens.errorInk,
        )
    }

    val typography = Typography(
        headlineMedium = TextStyle(
            fontFamily = family,
            fontWeight = FontWeight(tokens.titleWeight),
            fontSize = 24.sp,
        ),
        titleLarge = TextStyle(
            fontFamily = family,
            fontWeight = FontWeight(tokens.titleWeight),
            fontSize = tokens.questionTextSp.sp,
        ),
        bodyLarge = TextStyle(
            fontFamily = family,
            fontWeight = FontWeight.Medium,
            fontSize = tokens.optionTextSp.sp,
        ),
        bodyMedium = TextStyle(
            fontFamily = family,
            fontWeight = FontWeight.Normal,
            fontSize = 14.sp,
        ),
    )

    CompositionLocalProvider(LocalStageTokens provides tokens) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = typography,
            content = content,
        )
    }
}
