package com.appvkotest.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.first
import kotlinx.serialization.encodeToString

internal val Context.appDataStore by preferencesDataStore(name = "appvkotest_profile_cache")

interface ProfileCache {
    suspend fun getCachedProfile(): ProfileDto?
    suspend fun saveProfile(profile: ProfileDto)
    suspend fun getJulyDismissedYear(): Int?
    suspend fun dismissJulyReminder(year: Int)
    suspend fun clear()
}

class DataStoreProfileCache(private val context: Context) : ProfileCache {
    private val json = NetworkClientFactory.json

    override suspend fun getCachedProfile(): ProfileDto? {
        val prefs = context.appDataStore.data.first()
        val raw = prefs[KEY_PROFILE_JSON] ?: return null
        return runCatching { json.decodeFromString<ProfileDto>(raw) }.getOrNull()
    }

    override suspend fun saveProfile(profile: ProfileDto) {
        val raw = json.encodeToString(profile)
        context.appDataStore.edit { it[KEY_PROFILE_JSON] = raw }
    }

    override suspend fun getJulyDismissedYear(): Int? =
        context.appDataStore.data.first()[KEY_JULY_DISMISSED_YEAR]

    override suspend fun dismissJulyReminder(year: Int) {
        context.appDataStore.edit { it[KEY_JULY_DISMISSED_YEAR] = year }
    }

    override suspend fun clear() {
        context.appDataStore.edit { it.clear() }
    }

    companion object {
        private val KEY_PROFILE_JSON = stringPreferencesKey("cached_profile_json")
        private val KEY_JULY_DISMISSED_YEAR = intPreferencesKey("july_dismissed_year")
    }
}
