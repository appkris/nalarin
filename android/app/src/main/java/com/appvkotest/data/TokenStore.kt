package com.appvkotest.data

import android.content.Context
import android.util.Base64
import androidx.datastore.preferences.core.edit
import com.google.crypto.tink.Aead
import com.google.crypto.tink.KeyTemplates
import com.google.crypto.tink.aead.AeadConfig
import com.google.crypto.tink.integration.android.AndroidKeysetManager
import kotlinx.coroutines.runBlocking

interface TokenStorage {
    fun saveToken(token: String)
    fun getToken(): String?
    fun clearToken()
}

/**
 * Stores Bearer token encrypted via Tink AEAD backed by Android Keystore.
 * Never stores plaintext tokens in SharedPreferences or DataStore.
 */
class KeystoreTokenStore(private val context: Context) : TokenStorage {
    private val prefs = context.getSharedPreferences("appvkotest_secure_prefs", Context.MODE_PRIVATE)

    private val aead: Aead by lazy {
        AeadConfig.register()
        AndroidKeysetManager.Builder()
            .withSharedPref(context, "appvkotest_keyset", "appvkotest_keyset_prefs")
            .withKeyTemplate(KeyTemplates.get("AES256_GCM"))
            .withMasterKeyUri("android-keystore://appvkotest_master_key")
            .build()
            .keysetHandle
            .getPrimitive(Aead::class.java)
    }

    override fun saveToken(token: String) {
        val cipherBytes = aead.encrypt(token.toByteArray(Charsets.UTF_8), ASSOCIATED_DATA)
        val encoded = Base64.encodeToString(cipherBytes, Base64.NO_WRAP)
        prefs.edit().putString(KEY_ENC_TOKEN, encoded).apply()
    }

    override fun getToken(): String? {
        val encoded = prefs.getString(KEY_ENC_TOKEN, null) ?: return null
        return runCatching {
            val cipherBytes = Base64.decode(encoded, Base64.NO_WRAP)
            String(aead.decrypt(cipherBytes, ASSOCIATED_DATA), Charsets.UTF_8)
        }.getOrNull()
    }

    override fun clearToken() {
        prefs.edit().remove(KEY_ENC_TOKEN).apply()
    }

    suspend fun logout() {
        clearToken()
        kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
            context.appDataStore.edit { it.clear() }
        }
    }

    companion object {
        private const val KEY_ENC_TOKEN = "enc_bearer_token"
        private val ASSOCIATED_DATA = "appvkotest-auth".toByteArray(Charsets.UTF_8)
    }
}
