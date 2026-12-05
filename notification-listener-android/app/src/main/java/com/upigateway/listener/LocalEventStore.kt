package com.upigateway.listener

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Device-local encrypted event storage. AES-256-GCM key is generated and held
 * by Android Keystore; notification preview text is never written as plaintext.
 */
object LocalEventStore {
    private const val PREFS = "listener_secure_store"
    private const val VALUE = "encrypted_events"
    private const val KEY_ALIAS = "upi_listener_events_v1"
    private const val MAX_EVENTS = 100
    private val lock = Any()

    fun read(context: Context): JSONArray = synchronized(lock) {
        val encoded = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(VALUE, null) ?: return@synchronized JSONArray()
        try {
            val bytes = Base64.decode(encoded, Base64.NO_WRAP)
            val iv = bytes.copyOfRange(0, 12)
            val ciphertext = bytes.copyOfRange(12, bytes.size)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, getKey(), GCMParameterSpec(128, iv))
            val events = JSONArray(String(cipher.doFinal(ciphertext), Charsets.UTF_8))

            // One-time safety migration: redact previews saved by older versions.
            var changed = false
            for (i in 0 until events.length()) {
                val item = events.optJSONObject(i) ?: continue
                val safeTitle = PrivacyRedactor.redact(item.optString("title"))
                val safePreview = PrivacyRedactor.redact(item.optString("preview"))
                if (safeTitle != item.optString("title") || safePreview != item.optString("preview")) {
                    item.put("title", safeTitle)
                    item.put("preview", safePreview)
                    changed = true
                }
            }
            if (changed) write(context, events)
            events
        } catch (_: Exception) {
            JSONArray()
        }
    }

    fun append(context: Context, record: JSONObject) = synchronized(lock) {
        val old = read(context)
        val next = JSONArray()
        next.put(record)
        for (i in maxOf(0, old.length() - (MAX_EVENTS - 1)) until old.length()) {
            next.put(old.getJSONObject(i))
        }
        write(context, next)
    }

    fun clear(context: Context) = synchronized(lock) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(VALUE).apply()
    }

    private fun write(context: Context, events: JSONArray) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, getKey())
        val encrypted = cipher.iv + cipher.doFinal(events.toString().toByteArray(Charsets.UTF_8))
        val encoded = Base64.encodeToString(encrypted, Base64.NO_WRAP)
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(VALUE, encoded).apply()
    }

    private fun getKey(): SecretKey {
        val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (keyStore.getKey(KEY_ALIAS, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(
            KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            ).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        )
        return generator.generateKey()
    }
}
