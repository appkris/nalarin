package com.appvkotest.ui.components

import android.content.Context
import android.speech.tts.TextToSpeech
import android.speech.tts.Voice
import androidx.compose.runtime.*
import com.appvkotest.ui.theme.Stage
import java.util.Locale

class TtsController(context: Context) {
    private var tts: TextToSpeech? = null
    var isReady by mutableStateOf(false)
        private set
    var indonesianAvailable by mutableStateOf(true)
        private set
    var isMuted by mutableStateOf(false)
        private set

    init {
        tts = TextToSpeech(context.applicationContext) { status ->
            if (status == TextToSpeech.SUCCESS) {
                val loc = Locale("id", "ID")
                val avail = tts?.isLanguageAvailable(loc) ?: TextToSpeech.LANG_NOT_SUPPORTED
                if (avail >= TextToSpeech.LANG_AVAILABLE) {
                    tts?.language = loc
                    selectBestIndonesianVoice(tts)
                    tts?.setSpeechRate(0.95f)
                    tts?.setPitch(1.0f)
                    indonesianAvailable = true
                } else {
                    indonesianAvailable = false
                }
                isReady = true
            }
        }
    }

    private fun selectBestIndonesianVoice(engine: TextToSpeech?) {
        val voices = runCatching { engine?.voices }.getOrNull() ?: return
        val idVoices = voices.filter { v ->
            val lang = v.locale?.language?.lowercase(Locale.ROOT)
            (lang == "id" || lang == "in") && !v.isNetworkConnectionRequired
        }
        val best = idVoices
            .sortedWith(
                compareByDescending<Voice> { scoreVoice(it) }
                    .thenByDescending { it.quality }
                    .thenBy { it.latency },
            )
            .firstOrNull()
        if (best != null) {
            runCatching { engine?.voice = best }
        }
    }

    private fun scoreVoice(v: Voice): Int {
        val name = v.name.lowercase(Locale.ROOT)
        var score = 0
        // Prioritaskan suara perempuan Indonesia (Google TTS idc/ide/idf/idg, Gadis, female)
        if (name.contains("female") || name.contains("gadis") || name.contains("damayanti")) score += 100
        if (name.contains("-idc-") || name.contains("-ide-") || name.contains("-idf-") || name.contains("-idg-")) score += 80
        if (name.contains("neural") || name.contains("wavenet")) score += 40
        // Hindari suara laki-laki
        if (name.contains("male") || name.contains("ardi") || name.contains("andika") || name.contains("-dfz-")) score -= 80
        return score
    }

    private fun normalizeForSpeech(raw: String): String =
        raw.replace("...", ", ")
            .replace("…", ", ")
            .replace("·", ", ")
            .replace(Regex("\\s+"), " ")
            .trim()

    private fun splitClauses(text: String): List<String> =
        text.split(Regex("(?<=[.?!:;])\\s+"))
            .map { it.trim() }
            .filter { it.isNotEmpty() }

    fun speak(text: String, stage: Stage = Stage.SD) {
        val engine = tts ?: return
        if (!isReady || isMuted || text.isBlank()) return

        val cleaned = normalizeForSpeech(text)
        if (cleaned.isEmpty()) return

        val baseRate = if (stage == Stage.SD) 0.94f else 0.98f
        val basePitch = if (stage == Stage.SD) 1.08f else 1.05f
        val clauses = splitClauses(cleaned)

        engine.stop()
        clauses.forEachIndexed { idx, clause ->
            val (pitch, rate, pauseMs) = when {
                clause.endsWith("?") -> Triple(basePitch + 0.05f, baseRate * 0.96f, 260L)
                clause.endsWith("!") -> Triple(basePitch + 0.04f, baseRate * 1.02f, 240L)
                clause.endsWith(":") || clause.endsWith(";") -> Triple(basePitch, baseRate * 0.98f, 180L)
                else -> Triple(basePitch, baseRate, 220L)
            }
            engine.setPitch(pitch.coerceIn(0.85f, 1.2f))
            engine.setSpeechRate(rate.coerceIn(0.8f, 1.15f))
            val mode = if (idx == 0) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD
            engine.speak(clause, mode, null, "q-${cleaned.hashCode()}-$idx")
            if (idx < clauses.lastIndex) {
                engine.playSilentUtterance(pauseMs, TextToSpeech.QUEUE_ADD, "pause-$idx")
            }
        }
    }

    fun stop() {
        tts?.stop()
    }

    fun toggleMute() {
        isMuted = !isMuted
        if (isMuted) stop()
    }

    fun shutdown() {
        tts?.stop()
        tts?.shutdown()
        tts = null
    }

    companion object {
        fun isAutoSpeakDefault(stage: Stage, grade: Int?): Boolean =
            stage == Stage.SD && (grade == 1 || grade == 2)
    }
}
