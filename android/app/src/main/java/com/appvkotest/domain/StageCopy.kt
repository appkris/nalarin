package com.appvkotest.domain

import com.appvkotest.ui.theme.Stage

enum class CelebrationLevel { BESAR, SEDANG, RINGAN }

data class StageCopy(
    val greeting: (String) -> String,
    val passMessage: String,
    val failMessage: String,
    val tierUpMessage: (String) -> String,
    val celebration: CelebrationLevel,
    val categoryDescriptions: Map<String, String>,
)

object StageCopyRegistry {
    private val neutralCopy = StageCopy(
        greeting = { name -> "Selamat datang, $name. Pilih modul latihan untuk memulai." },
        passMessage = "Level selesai. Level berikutnya telah terbuka.",
        failMessage = "Belum mencapai batas lulus (70%). Anda dapat mengulang kapan saja.",
        tierUpMessage = { tier -> "Peringkat profil meningkat: $tier." },
        celebration = CelebrationLevel.RINGAN,
        categoryDescriptions = mapOf(
            "COGNITIVE" to "Penalaran logis, pola bilangan, dan analisis",
            "ACCURACY" to "Ketelitian pengamatan dan konsistensi fokus",
            "PROJECTIVE" to "Ekspresi visual bebas non-evaluatif",
            "SITUATIONAL" to "Asesmen pengambilan keputusan dan perilaku",
        ),
    )

    fun forStage(@Suppress("UNUSED_PARAMETER") stage: Stage): StageCopy = neutralCopy
}
