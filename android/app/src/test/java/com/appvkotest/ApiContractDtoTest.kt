package com.appvkotest

import com.appvkotest.data.CreateSessionRequest
import com.appvkotest.data.NetworkClientFactory
import com.appvkotest.data.NetworkResult
import com.appvkotest.data.SubmitAnswerDto
import com.appvkotest.data.SubmitRequest
import com.appvkotest.data.TokenStorage
import com.appvkotest.data.safeApiCall
import kotlinx.coroutines.test.runTest
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class ApiContractDtoTest {

    private lateinit var server: MockWebServer
    private lateinit var tokenStorage: InMemoryTokenStorage

    class InMemoryTokenStorage : TokenStorage {
        private var tok: String? = null
        override fun saveToken(token: String) { tok = token }
        override fun getToken(): String? = tok
        override fun clearToken() { tok = null }
    }

    @Before
    fun setup() {
        server = MockWebServer()
        server.start()
        tokenStorage = InMemoryTokenStorage()
    }

    @After
    fun teardown() {
        server.shutdown()
    }

    @Test
    fun `parses progress and auth session DTOs from 05-api-contract examples and injects Bearer header`() = runTest {
        tokenStorage.saveToken("test-bearer-token-64hex")
        val api = NetworkClientFactory.createApi(tokenStorage, server.url("/").toString())

        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody(
                    """
                    {
                      "userId": "8f2a1c90-1111",
                      "stage": "SD",
                      "levels": { "COGNITIVE": 1, "ACCURACY": 0, "PROJECTIVE": 0, "SITUATIONAL": 0 },
                      "levelStars": { "COGNITIVE": { "0": 3 }, "ACCURACY": {}, "PROJECTIVE": {}, "SITUATIONAL": {} },
                      "profile": {
                        "totalExp": 55,
                        "profileLevel": 1,
                        "tierIndex": 0,
                        "tier": "Pemula Ceria",
                        "tierIcon": "🌱",
                        "expInLevel": 55,
                        "nextLevelExp": 120
                      }
                    }
                    """.trimIndent(),
                ),
        )

        val result = safeApiCall { api.getProgress() }
        val recorded = server.takeRequest()
        assertEquals("Bearer test-bearer-token-64hex", recorded.getHeader("Authorization"))
        assertTrue(result is NetworkResult.Success)
        val data = (result as NetworkResult.Success).data
        assertEquals("SD", data.stage)
        assertEquals(3, data.levelStars["COGNITIVE"]?.get("0"))
        assertEquals("Pemula Ceria", data.profile.tier)
    }

    @Test
    fun `parses session, submit response, and standard 401 error envelope`() = runTest {
        tokenStorage.saveToken("tok-1")
        val api = NetworkClientFactory.createApi(tokenStorage, server.url("/").toString())

        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """
                {
                  "sessionId": "d1b0",
                  "stage": "SD",
                  "purpose": "LEVEL",
                  "category": "COGNITIVE",
                  "level": 0,
                  "questions": [
                    {
                      "id": "q0",
                      "stage": "SD",
                      "category": "COGNITIVE",
                      "level": 0,
                      "type": "MULTIPLE_CHOICE",
                      "promptText": "Lanjutkan pola angka berikut: 3, 5, 7, 9, ...",
                      "options": ["10", "11", "12", "13"]
                    }
                  ]
                }
                """.trimIndent(),
            ),
        )

        val sessRes = safeApiCall { api.createTestSession(CreateSessionRequest(category = "COGNITIVE", level = 0, count = 3)) }
        assertTrue(sessRes is NetworkResult.Success)
        assertEquals("d1b0", (sessRes as NetworkResult.Success).data.sessionId)

        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """
                {
                  "category": "COGNITIVE",
                  "level": 0,
                  "score": 100,
                  "passed": true,
                  "unlockedLevel": 1,
                  "stars": 3,
                  "gainedExp": 55,
                  "profileLevel": 1,
                  "tierIndex": 0,
                  "tier": "Pemula Ceria",
                  "leveledUpProfile": false,
                  "tierChanged": false,
                  "previousTier": "Pemula Ceria",
                  "feedback": "Hebat! Kamu berhasil menyelesaikan level ini!"
                }
                """.trimIndent(),
            ),
        )

        val subRes = safeApiCall { api.submitAnswers(SubmitRequest("d1b0", listOf(SubmitAnswerDto("q0", "11")))) }
        assertTrue(subRes is NetworkResult.Success)
        assertEquals(55, (subRes as NetworkResult.Success).data.gainedExp)

        server.enqueue(
            MockResponse().setResponseCode(401).setBody(
                """{ "error": { "code": "UNAUTHORIZED", "message": "Token autentikasi diperlukan.", "details": {} } }""",
            ),
        )

        val errRes = safeApiCall { api.getProfile() }
        assertTrue(errRes is NetworkResult.ApiError)
        val err = errRes as NetworkResult.ApiError
        assertEquals(401, err.statusCode)
        assertEquals("UNAUTHORIZED", err.code)
    }
}
