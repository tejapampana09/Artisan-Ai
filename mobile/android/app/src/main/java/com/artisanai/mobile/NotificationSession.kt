package com.artisanai.mobile

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.net.URI
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Background work runs without JS. Bind its encrypted token to the API and role. */
internal object NotificationSession {
    private const val ALIAS = "artisan.notifications.v1"
    private const val KEY = "session_v1"
    private const val LEGACY_TOKEN = "bg_token"
    private const val TRANSFORM = "AES/GCM/NoPadding"
    private const val STORE = "AndroidKeyStore"

    data class Session(val token: String, val baseUrl: String, val stamp: String)

    private fun prefs(context: Context) =
        context.getSharedPreferences(ArtisanAlarmReceiver.PREFS_NAME, Context.MODE_PRIVATE)

    private fun secret(create: Boolean): SecretKey {
        val store = KeyStore.getInstance(STORE).apply { load(null) }
        (store.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        check(create)
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE)
        generator.init(KeyGenParameterSpec.Builder(
            ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        ).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256).build())
        return generator.generateKey()
    }

    @Synchronized fun discardLegacy(context: Context) {
        // The signed-in app supplies a fresh copy from SecureStore on startup.
        val p = prefs(context)
        if (p.contains(LEGACY_TOKEN)) p.edit().remove(LEGACY_TOKEN).apply()
    }

    @Synchronized fun save(context: Context, token: String, domain: String, baseUrl: String? = null) {
        val p = prefs(context)
        val url = (baseUrl ?: p.getString(ArtisanAlarmReceiver.KEY_BASE_URL, null))
            ?.trimEnd('/') ?: error("Missing API origin")
        val uri = URI(url)
        require(uri.scheme == "https" && uri.host != null && uri.userInfo == null &&
            uri.fragment == null && uri.query == null)
        require(domain == "STUDIO" || domain == "MARKETPLACE")
        require(token.isNotBlank() && token != "guest_buyer_token")
        val previous = read(context)
        if (previous != null && previous.token == token && previous.baseUrl == url &&
            p.getString(ArtisanAlarmReceiver.KEY_DOMAIN, null) == domain) return
        val cipher = Cipher.getInstance(TRANSFORM)
        cipher.init(Cipher.ENCRYPT_MODE, secret(true))
        cipher.updateAAD("$domain|$url".toByteArray())
        val iv = Base64.encodeToString(cipher.iv, Base64.NO_WRAP)
        val sealed = Base64.encodeToString(cipher.doFinal(token.toByteArray()), Base64.NO_WRAP)
        val edit = p.edit()
        if (previous?.token != token) edit.clear()
        edit.remove(LEGACY_TOKEN).putString(KEY, "$iv.$sealed")
            .putString(ArtisanAlarmReceiver.KEY_DOMAIN, domain)
            .putString(ArtisanAlarmReceiver.KEY_BASE_URL, url).apply()
    }

    @Synchronized fun read(context: Context): Session? {
        val p = prefs(context)
        val stamp = p.getString(KEY, null) ?: return null
        return try {
            val domain = checkNotNull(p.getString(ArtisanAlarmReceiver.KEY_DOMAIN, null))
            val url = checkNotNull(p.getString(ArtisanAlarmReceiver.KEY_BASE_URL, null))
            val (iv, encrypted) = stamp.split('.', limit = 2)
            val cipher = Cipher.getInstance(TRANSFORM)
            cipher.init(Cipher.DECRYPT_MODE, secret(false),
                GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)))
            cipher.updateAAD("$domain|$url".toByteArray())
            val token = String(cipher.doFinal(Base64.decode(encrypted, Base64.NO_WRAP)), Charsets.UTF_8)
            Session(token, url, stamp)
        } catch (_: Exception) {
            clear(context)
            null
        }
    }

    @Synchronized fun active(context: Context): Boolean = prefs(context).contains(KEY)

    @Synchronized fun ifCurrent(context: Context, session: Session, block: () -> Unit) {
        if (prefs(context).getString(KEY, null) == session.stamp) block()
    }

    @Synchronized fun clear(context: Context) {
        prefs(context).edit().clear().apply()
        ArtisanAlarmReceiver.cancelSchedule(context)
    }
}
