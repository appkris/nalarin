package com.appvkotest

import com.appvkotest.domain.IndonesianNumberWords
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test
import kotlin.random.Random

class IndonesianNumberWordsTest {
    @Test
    fun `converts special cases belas, puluh, and satuan accurately`() {
        assertEquals("satu", IndonesianNumberWords.toIndonesianWords(1))
        assertEquals("sebelas", IndonesianNumberWords.toIndonesianWords(11))
        assertEquals("tujuh belas", IndonesianNumberWords.toIndonesianWords(17))
        assertEquals("dua puluh", IndonesianNumberWords.toIndonesianWords(20))
        assertEquals("tiga puluh tujuh", IndonesianNumberWords.toIndonesianWords(37))
        assertEquals("sembilan puluh sembilan", IndonesianNumberWords.toIndonesianWords(99))
    }

    @Test
    fun `nextChallenge never repeats the same number twice in a row`() {
        val rng = Random(42)
        var prev: Int? = null
        repeat(50) {
            val (num, words) = IndonesianNumberWords.nextChallenge(prev, rng)
            assertNotEquals(prev, num)
            assertEquals(IndonesianNumberWords.toIndonesianWords(num), words)
            prev = num
        }
    }
}
