package com.upigateway.forwarder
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

object SecureConfig {
 const val SERVER_BASE_URL = "https://upi-gateway.fancy-sunset-3893.workers.dev"
 private const val PREFS="upi_forwarder_secure"
 private const val CIPHER_TEXT="config_ciphertext"
 private const val KEY_ALIAS="upi_gateway_forwarder_aes_v1"
 private fun key(): SecretKey {
  val store=KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
  (store.getKey(KEY_ALIAS,null) as? SecretKey)?.let { return it }
  val gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore")
  gen.init(KeyGenParameterSpec.Builder(KEY_ALIAS,KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
   .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
   .setRandomizedEncryptionRequired(true).build())
  return gen.generateKey()
 }
 fun save(context:Context, config:JSONObject) {
  val cipher=Cipher.getInstance("AES/GCM/NoPadding"); cipher.init(Cipher.ENCRYPT_MODE,key())
  val bytes=cipher.iv+cipher.doFinal(config.toString().toByteArray(Charsets.UTF_8))
  context.getSharedPreferences(PREFS,Context.MODE_PRIVATE).edit().putString(CIPHER_TEXT,Base64.encodeToString(bytes,Base64.NO_WRAP)).apply()
 }
 fun load(context:Context):JSONObject {
  val encoded=context.getSharedPreferences(PREFS,Context.MODE_PRIVATE).getString(CIPHER_TEXT,null) ?: return defaults()
  return try {
   val bytes=Base64.decode(encoded,Base64.NO_WRAP); require(bytes.size>12)
   val cipher=Cipher.getInstance("AES/GCM/NoPadding")
   cipher.init(Cipher.DECRYPT_MODE,key(),GCMParameterSpec(128,bytes.copyOfRange(0,12)))
   JSONObject(String(cipher.doFinal(bytes.copyOfRange(12,bytes.size)),Charsets.UTF_8))
  } catch (_:Exception) { defaults() }
 }
 fun defaults()=JSONObject().put("endpoint",SERVER_BASE_URL + "/api/macrodroid/notification")
  .put("deviceToken","")
  .put("providers",JSONArray(listOf("com.phonepe.app","com.google.android.apps.nbu.paisa.user","net.one97.paytm","in.org.npci.upiapp")))
}