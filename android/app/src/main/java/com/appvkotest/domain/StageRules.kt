package com.appvkotest.domain

import com.appvkotest.ui.theme.Stage

object StageRules {
    fun validateBirthYear(birthYear: Int, currentYear: Int): String? {
        val age = currentYear - birthYear
        return if (age < 6 || age > 100) "Aplikasi ini untuk usia 6 tahun ke atas." else null
    }

    fun requiresParentalConsent(birthYear: Int, currentYear: Int): Boolean =
        (currentYear - birthYear) < 19

    fun suggestStageByAge(age: Int): Stage = when {
        age <= 12 -> Stage.SD
        age <= 15 -> Stage.SMP
        age <= 18 -> Stage.SMA
        age <= 23 -> Stage.KULIAH
        else -> Stage.KERJA
    }

    fun gradesForStage(stage: Stage): List<Int> = when (stage) {
        Stage.SD -> (1..6).toList()
        Stage.SMP -> (7..9).toList()
        Stage.SMA -> (10..12).toList()
        Stage.KULIAH, Stage.KERJA -> emptyList()
    }

    fun stageLabel(stage: Stage): String = when (stage) {
        Stage.SD -> "SD (Kelas 1–6)"
        Stage.SMP -> "SMP (Kelas 7–9)"
        Stage.SMA -> "SMA (Kelas 10–12)"
        Stage.KULIAH -> "Kuliah"
        Stage.KERJA -> "Kerja"
    }

    fun isJulyReminderActive(month1Based: Int, stage: Stage, dismissedYear: Int?, currentYear: Int): Boolean {
        val isSchoolStage = stage == Stage.SD || stage == Stage.SMP || stage == Stage.SMA
        return month1Based == 7 && isSchoolStage && dismissedYear != currentYear
    }
}
