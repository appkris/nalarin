package com.appvkotest.domain

import kotlin.random.Random

object IndonesianNumberWords {
    private val units = listOf("", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan")

    fun toIndonesianWords(number: Int): String {
        require(number in 0..99) { "Number must be in 0..99" }
        return when {
            number == 0 -> "nol"
            number < 10 -> units[number]
            number == 10 -> "sepuluh"
            number == 11 -> "sebelas"
            number < 20 -> "${units[number - 10]} belas"
            else -> {
                val tens = number / 10
                val rem = number % 10
                if (rem == 0) "${units[tens]} puluh" else "${units[tens]} puluh ${units[rem]}"
            }
        }
    }

    fun nextChallenge(previousNumber: Int?, random: Random = Random.Default): Pair<Int, String> {
        var candidate: Int
        do {
            candidate = random.nextInt(21, 100)
        } while (candidate == previousNumber)
        return candidate to toIndonesianWords(candidate)
    }
}
