package com.appvkotest

import androidx.compose.ui.graphics.Color
import com.appvkotest.ui.theme.Stage
import com.appvkotest.ui.theme.StageTokenRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

class StageTokensTest {

    private fun linearize(c: Float): Double =
        if (c <= 0.03928f) c / 12.92 else ((c + 0.055) / 1.055).pow(2.4)

    private fun luminance(color: Color): Double =
        0.2126 * linearize(color.red) + 0.7152 * linearize(color.green) + 0.0722 * linearize(color.blue)

    private fun contrast(a: Color, b: Color): Double {
        val l1 = luminance(a)
        val l2 = luminance(b)
        return (max(l1, l2) + 0.05) / (min(l1, l2) + 0.05)
    }

    @Test
    fun `all stages use unified neutral theme tokens`() {
        val sdLight = StageTokenRegistry.tokensFor(Stage.SD, systemDark = false)
        val smaLight = StageTokenRegistry.tokensFor(Stage.SMA, systemDark = false)
        assertEquals(sdLight.bg, smaLight.bg)
        assertEquals(sdLight.accent, smaLight.accent)
    }

    @Test
    fun `all 5 stages in light and dark modes meet WCAG AA 4_5 contrast`() {
        for (stage in Stage.entries) {
            for (dark in listOf(false, true)) {
                val t = StageTokenRegistry.tokensFor(stage, systemDark = dark)
                val label = "${stage.name} (dark=$dark)"
                assertTrue("$label ink/bg", contrast(t.ink, t.bg) >= 4.5)
                assertTrue("$label ink/card", contrast(t.ink, t.card) >= 4.5)
                assertTrue("$label muted/bg", contrast(t.muted, t.bg) >= 4.5)
                assertTrue("$label muted/card", contrast(t.muted, t.card) >= 4.5)
                assertTrue("$label onAccent/accent", contrast(t.onAccent, t.accent) >= 4.5)
                assertTrue("$label accentInk/soft", contrast(t.accentInk, t.soft) >= 4.5)
                assertTrue("$label errorInk/errorBg", contrast(t.errorInk, t.errorBg) >= 4.5)
            }
        }
    }
}
