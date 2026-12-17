package com.appvkotest.data.local

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import com.appvkotest.data.ContentPackageResponse
import com.appvkotest.data.CurriculumProgressResponse
import com.appvkotest.data.CurriculumSessionResponse
import com.appvkotest.data.NetworkClientFactory
import com.appvkotest.data.RewardSummaryResponse
import com.appvkotest.data.SubmitCurriculumResponse
import com.appvkotest.domain.phase1.AdaptiveConfig
import com.appvkotest.domain.phase1.CurriculumCatalog
import com.appvkotest.domain.phase1.DifficultyLevel
import com.appvkotest.domain.phase2.AnswerStatus
import com.appvkotest.domain.phase2.QuestionItem
import com.appvkotest.domain.phase2.SessionStatus
import kotlinx.serialization.encodeToString

data class LocalSessionRecord(
    val sessionId: String,
    val profileId: String,
    val mode: String,
    val levelId: Int?,
    val category: String?,
    val status: SessionStatus,
    val configVersion: String,
    val startedAt: String,
    val updatedAt: String,
    val isOfflineSession: Boolean,
    val questions: List<QuestionItem>,
    val answers: List<LocalAnswerRecord>,
)

data class LocalAnswerRecord(
    val answerId: String,
    val sessionId: String,
    val questionId: String,
    val questionVersion: String,
    val selectedOption: String,
    val status: AnswerStatus,
    val durationMs: Long,
    val answeredAt: String,
)

data class OutboxEventRecord(
    val eventId: String,
    val profileId: String,
    val eventType: String,
    val aggregateId: String,
    val payloadVersion: String,
    val payloadJson: String,
    val createdAt: String,
    val processingStatus: String, // PENDING, SYNCED, FAILED
)

/**
 * Local-First SQLite Database berbasis Android SDK standar (`SQLiteOpenHelper` + transaksi ACID).
 * Mendukung `inMemory = true` untuk Robolectric unit/integration tests.
 */
class LearningLocalDatabase(
    context: Context,
    inMemory: Boolean = false,
) : SQLiteOpenHelper(context, if (inMemory) null else DB_NAME, null, DB_VERSION) {

    private val json = NetworkClientFactory.json

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE cached_question_packages (
              level_id INTEGER PRIMARY KEY,
              package_id TEXT NOT NULL,
              package_version TEXT NOT NULL,
              payload_json TEXT NOT NULL,
              cached_at TEXT NOT NULL
            )
            """.trimIndent(),
        )
        db.execSQL(
            """
            CREATE TABLE local_sessions (
              session_id TEXT PRIMARY KEY,
              profile_id TEXT NOT NULL,
              mode TEXT NOT NULL,
              level_id INTEGER,
              category TEXT,
              status TEXT NOT NULL,
              config_version TEXT NOT NULL,
              is_offline INTEGER NOT NULL DEFAULT 0,
              started_at TEXT NOT NULL,
              updated_at TEXT NOT NULL
            )
            """.trimIndent(),
        )
        db.execSQL(
            """
            CREATE TABLE local_session_questions (
              session_id TEXT NOT NULL,
              position INTEGER NOT NULL,
              question_id TEXT NOT NULL,
              payload_json TEXT NOT NULL,
              PRIMARY KEY (session_id, question_id)
            )
            """.trimIndent(),
        )
        db.execSQL(
            """
            CREATE TABLE local_answers (
              answer_id TEXT NOT NULL,
              session_id TEXT NOT NULL,
              question_id TEXT NOT NULL,
              question_version TEXT NOT NULL,
              selected_option TEXT NOT NULL,
              status TEXT NOT NULL,
              duration_ms INTEGER NOT NULL DEFAULT 0,
              answered_at TEXT NOT NULL,
              PRIMARY KEY (session_id, question_id)
            )
            """.trimIndent(),
        )
        db.execSQL(
            """
            CREATE TABLE local_assessment_results (
              session_id TEXT PRIMARY KEY,
              level_id INTEGER,
              payload_json TEXT NOT NULL,
              saved_at TEXT NOT NULL
            )
            """.trimIndent(),
        )
        db.execSQL(
            """
            CREATE TABLE local_progress_cache (
              profile_id TEXT PRIMARY KEY,
              payload_json TEXT NOT NULL,
              updated_at TEXT NOT NULL
            )
            """.trimIndent(),
        )
        db.execSQL(
            """
            CREATE TABLE local_reward_cache (
              profile_id TEXT PRIMARY KEY,
              payload_json TEXT NOT NULL,
              updated_at TEXT NOT NULL
            )
            """.trimIndent(),
        )
        db.execSQL(
            """
            CREATE TABLE sync_outbox (
              event_id TEXT PRIMARY KEY,
              profile_id TEXT NOT NULL,
              event_type TEXT NOT NULL,
              aggregate_id TEXT NOT NULL,
              payload_version TEXT NOT NULL,
              payload_json TEXT NOT NULL,
              created_at TEXT NOT NULL,
              processing_status TEXT NOT NULL DEFAULT 'PENDING'
            )
            """.trimIndent(),
        )
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        // Incremental non-destructive migration hook untuk versi mendatang
    }

    fun saveContentPackage(pkg: ContentPackageResponse) {
        val db = writableDatabase
        val cv = ContentValues().apply {
            put("level_id", pkg.levelId)
            put("package_id", pkg.packageId)
            put("package_version", pkg.packageVersion)
            put("payload_json", json.encodeToString(pkg))
            put("cached_at", pkg.generatedAt)
        }
        db.insertWithOnConflict("cached_question_packages", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun getContentPackage(levelId: Int): ContentPackageResponse? {
        readableDatabase.rawQuery(
            "SELECT payload_json FROM cached_question_packages WHERE level_id = ? LIMIT 1",
            arrayOf(levelId.toString()),
        ).use { c ->
            if (!c.moveToFirst()) return null
            return runCatching { json.decodeFromString<ContentPackageResponse>(c.getString(0)) }.getOrNull()
        }
    }

    fun saveProgressCache(profileId: String, progress: CurriculumProgressResponse, updatedAt: String) {
        val cv = ContentValues().apply {
            put("profile_id", profileId)
            put("payload_json", json.encodeToString(progress))
            put("updated_at", updatedAt)
        }
        writableDatabase.insertWithOnConflict("local_progress_cache", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun getProgressCache(profileId: String): CurriculumProgressResponse? {
        readableDatabase.rawQuery(
            "SELECT payload_json FROM local_progress_cache WHERE profile_id = ? LIMIT 1",
            arrayOf(profileId),
        ).use { c ->
            if (!c.moveToFirst()) return null
            return runCatching { json.decodeFromString<CurriculumProgressResponse>(c.getString(0)) }.getOrNull()
        }
    }

    fun saveRewardCache(profileId: String, reward: RewardSummaryResponse, updatedAt: String) {
        val cv = ContentValues().apply {
            put("profile_id", profileId)
            put("payload_json", json.encodeToString(reward))
            put("updated_at", updatedAt)
        }
        writableDatabase.insertWithOnConflict("local_reward_cache", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun getRewardCache(profileId: String): RewardSummaryResponse? {
        readableDatabase.rawQuery(
            "SELECT payload_json FROM local_reward_cache WHERE profile_id = ? LIMIT 1",
            arrayOf(profileId),
        ).use { c ->
            if (!c.moveToFirst()) return null
            return runCatching { json.decodeFromString<RewardSummaryResponse>(c.getString(0)) }.getOrNull()
        }
    }

    fun upsertSessionWithQuestions(
        session: LocalSessionRecord,
        outboxEvent: OutboxEventRecord? = null,
    ) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            val scv = ContentValues().apply {
                put("session_id", session.sessionId)
                put("profile_id", session.profileId)
                put("mode", session.mode)
                if (session.levelId != null) put("level_id", session.levelId) else putNull("level_id")
                if (session.category != null) put("category", session.category) else putNull("category")
                put("status", session.status.name)
                put("config_version", session.configVersion)
                put("is_offline", if (session.isOfflineSession) 1 else 0)
                put("started_at", session.startedAt)
                put("updated_at", session.updatedAt)
            }
            db.insertWithOnConflict("local_sessions", null, scv, SQLiteDatabase.CONFLICT_REPLACE)

            session.questions.forEachIndexed { idx, q ->
                val qcv = ContentValues().apply {
                    put("session_id", session.sessionId)
                    put("position", idx)
                    put("question_id", q.id)
                    put("payload_json", json.encodeToString(q))
                }
                db.insertWithOnConflict("local_session_questions", null, qcv, SQLiteDatabase.CONFLICT_IGNORE)
            }

            session.answers.forEach { a ->
                val acv = ContentValues().apply {
                    put("answer_id", a.answerId)
                    put("session_id", a.sessionId)
                    put("question_id", a.questionId)
                    put("question_version", a.questionVersion)
                    put("selected_option", a.selectedOption)
                    put("status", a.status.name)
                    put("duration_ms", a.durationMs)
                    put("answered_at", a.answeredAt)
                }
                db.insertWithOnConflict("local_answers", null, acv, SQLiteDatabase.CONFLICT_REPLACE)
            }

            if (outboxEvent != null) {
                insertOutboxInternal(db, outboxEvent)
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    fun saveAnswerAndTransitionInProgress(
        answer: LocalAnswerRecord,
        updatedAt: String,
        outboxEvent: OutboxEventRecord? = null,
    ) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            val acv = ContentValues().apply {
                put("answer_id", answer.answerId)
                put("session_id", answer.sessionId)
                put("question_id", answer.questionId)
                put("question_version", answer.questionVersion)
                put("selected_option", answer.selectedOption)
                put("status", answer.status.name)
                put("duration_ms", answer.durationMs)
                put("answered_at", answer.answeredAt)
            }
            db.insertWithOnConflict("local_answers", null, acv, SQLiteDatabase.CONFLICT_REPLACE)

            val ucv = ContentValues().apply {
                put("status", SessionStatus.IN_PROGRESS.name)
                put("updated_at", updatedAt)
            }
            db.update(
                "local_sessions",
                ucv,
                "session_id = ? AND status IN ('CREATED','IN_PROGRESS')",
                arrayOf(answer.sessionId),
            )
            if (outboxEvent != null) {
                insertOutboxInternal(db, outboxEvent)
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    fun getActiveSession(profileId: String): LocalSessionRecord? {
        readableDatabase.rawQuery(
            """
            SELECT session_id FROM local_sessions
            WHERE profile_id = ? AND status IN ('CREATED','IN_PROGRESS')
            ORDER BY updated_at DESC LIMIT 1
            """.trimIndent(),
            arrayOf(profileId),
        ).use { c ->
            if (!c.moveToFirst()) return null
            return getSession(c.getString(0))
        }
    }

    fun getSession(sessionId: String): LocalSessionRecord? {
        val db = readableDatabase
        db.rawQuery("SELECT * FROM local_sessions WHERE session_id = ? LIMIT 1", arrayOf(sessionId)).use { c ->
            if (!c.moveToFirst()) return null
            val profileId = c.getString(c.getColumnIndexOrThrow("profile_id"))
            val mode = c.getString(c.getColumnIndexOrThrow("mode"))
            val levelIdx = c.getColumnIndexOrThrow("level_id")
            val levelId = if (c.isNull(levelIdx)) null else c.getInt(levelIdx)
            val catIdx = c.getColumnIndexOrThrow("category")
            val category = if (c.isNull(catIdx)) null else c.getString(catIdx)
            val status = SessionStatus.valueOf(c.getString(c.getColumnIndexOrThrow("status")))
            val cfgVer = c.getString(c.getColumnIndexOrThrow("config_version"))
            val isOffline = c.getInt(c.getColumnIndexOrThrow("is_offline")) == 1
            val startedAt = c.getString(c.getColumnIndexOrThrow("started_at"))
            val updatedAt = c.getString(c.getColumnIndexOrThrow("updated_at"))

            val questions = mutableListOf<QuestionItem>()
            db.rawQuery(
                "SELECT payload_json FROM local_session_questions WHERE session_id = ? ORDER BY position ASC",
                arrayOf(sessionId),
            ).use { qc ->
                while (qc.moveToNext()) {
                    runCatching { json.decodeFromString<QuestionItem>(qc.getString(0)) }.getOrNull()?.let {
                        questions.add(it)
                    }
                }
            }

            val answers = mutableListOf<LocalAnswerRecord>()
            db.rawQuery(
                "SELECT * FROM local_answers WHERE session_id = ? ORDER BY answered_at ASC",
                arrayOf(sessionId),
            ).use { ac ->
                while (ac.moveToNext()) {
                    answers.add(
                        LocalAnswerRecord(
                            answerId = ac.getString(ac.getColumnIndexOrThrow("answer_id")),
                            sessionId = ac.getString(ac.getColumnIndexOrThrow("session_id")),
                            questionId = ac.getString(ac.getColumnIndexOrThrow("question_id")),
                            questionVersion = ac.getString(ac.getColumnIndexOrThrow("question_version")),
                            selectedOption = ac.getString(ac.getColumnIndexOrThrow("selected_option")),
                            status = AnswerStatus.valueOf(ac.getString(ac.getColumnIndexOrThrow("status"))),
                            durationMs = ac.getLong(ac.getColumnIndexOrThrow("duration_ms")),
                            answeredAt = ac.getString(ac.getColumnIndexOrThrow("answered_at")),
                        ),
                    )
                }
            }

            return LocalSessionRecord(
                sessionId = sessionId,
                profileId = profileId,
                mode = mode,
                levelId = levelId,
                category = category,
                status = status,
                configVersion = cfgVer,
                startedAt = startedAt,
                updatedAt = updatedAt,
                isOfflineSession = isOffline,
                questions = questions,
                answers = answers,
            )
        }
    }

    fun markSessionCompleted(
        sessionId: String,
        levelId: Int?,
        result: SubmitCurriculumResponse,
        updatedAt: String,
        outboxEvents: List<OutboxEventRecord> = emptyList(),
    ) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            val ucv = ContentValues().apply {
                put("status", SessionStatus.COMPLETED.name)
                put("updated_at", updatedAt)
            }
            db.update("local_sessions", ucv, "session_id = ?", arrayOf(sessionId))

            val rcv = ContentValues().apply {
                put("session_id", sessionId)
                if (levelId != null) put("level_id", levelId) else putNull("level_id")
                put("payload_json", json.encodeToString(result))
                put("saved_at", updatedAt)
            }
            db.insertWithOnConflict("local_assessment_results", null, rcv, SQLiteDatabase.CONFLICT_REPLACE)

            outboxEvents.forEach { insertOutboxInternal(db, it) }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    fun markSessionAbandoned(sessionId: String, updatedAt: String) {
        val cv = ContentValues().apply {
            put("status", SessionStatus.ABANDONED.name)
            put("updated_at", updatedAt)
        }
        writableDatabase.update("local_sessions", cv, "session_id = ?", arrayOf(sessionId))
    }

    fun getAssessmentResult(sessionId: String): SubmitCurriculumResponse? {
        readableDatabase.rawQuery(
            "SELECT payload_json FROM local_assessment_results WHERE session_id = ? LIMIT 1",
            arrayOf(sessionId),
        ).use { c ->
            if (!c.moveToFirst()) return null
            return runCatching { json.decodeFromString<SubmitCurriculumResponse>(c.getString(0)) }.getOrNull()
        }
    }

    fun getPendingOutboxEvents(profileId: String): List<OutboxEventRecord> {
        val list = mutableListOf<OutboxEventRecord>()
        readableDatabase.rawQuery(
            "SELECT * FROM sync_outbox WHERE profile_id = ? AND processing_status = 'PENDING' ORDER BY created_at ASC",
            arrayOf(profileId),
        ).use { c ->
            while (c.moveToNext()) {
                list.add(
                    OutboxEventRecord(
                        eventId = c.getString(c.getColumnIndexOrThrow("event_id")),
                        profileId = c.getString(c.getColumnIndexOrThrow("profile_id")),
                        eventType = c.getString(c.getColumnIndexOrThrow("event_type")),
                        aggregateId = c.getString(c.getColumnIndexOrThrow("aggregate_id")),
                        payloadVersion = c.getString(c.getColumnIndexOrThrow("payload_version")),
                        payloadJson = c.getString(c.getColumnIndexOrThrow("payload_json")),
                        createdAt = c.getString(c.getColumnIndexOrThrow("created_at")),
                        processingStatus = c.getString(c.getColumnIndexOrThrow("processing_status")),
                    ),
                )
            }
        }
        return list
    }

    fun markOutboxEventsSynced(eventIds: List<String>) {
        if (eventIds.isEmpty()) return
        val db = writableDatabase
        db.beginTransaction()
        try {
            val cv = ContentValues().apply { put("processing_status", "SYNCED") }
            eventIds.forEach { id ->
                db.update("sync_outbox", cv, "event_id = ?", arrayOf(id))
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    private fun insertOutboxInternal(db: SQLiteDatabase, ev: OutboxEventRecord) {
        val cv = ContentValues().apply {
            put("event_id", ev.eventId)
            put("profile_id", ev.profileId)
            put("event_type", ev.eventType)
            put("aggregate_id", ev.aggregateId)
            put("payload_version", ev.payloadVersion)
            put("payload_json", ev.payloadJson)
            put("created_at", ev.createdAt)
            put("processing_status", ev.processingStatus)
        }
        db.insertWithOnConflict("sync_outbox", null, cv, SQLiteDatabase.CONFLICT_IGNORE)
    }

    companion object {
        private const val DB_NAME = "appvkotest_learning_v2.db"
        private const val DB_VERSION = 1
    }
}
