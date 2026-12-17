package com.appvkotest

import android.content.Context
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.appvkotest.data.KeystoreTokenStore
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

@RunWith(AndroidJUnit4::class)
class KeystoreTokenStoreTest {

    @Test
    fun save_read_logout_and_no_plaintext_in_prefs_file() {
        val ctx = InstrumentationRegistry.getInstrumentation().targetContext
        val store = KeystoreTokenStore(ctx)
        val secretToken = "secret-bearer-token-value-123456"

        store.saveToken(secretToken)
        assertEquals(secretToken, store.getToken())

        val prefsFile = File(ctx.applicationInfo.dataDir, "shared_prefs/appvkotest_secure_prefs.xml")
        if (prefsFile.exists()) {
            val content = prefsFile.readText()
            assertFalse("Plaintext token must not appear in SharedPreferences XML", content.contains(secretToken))
        }

        store.logout()
        assertNull(store.getToken())
    }
}
