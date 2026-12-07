package com.upigateway.forwarder
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONObject
import java.security.MessageDigest
import java.time.Instant
import java.util.concurrent.Executors

class UpiNotificationListener:NotificationListenerService() {
 private val executor=Executors.newSingleThreadExecutor()
 override fun onNotificationPosted(sbn:StatusBarNotification) {
  val config=SecureConfig.load(this)
  val providers=config.optJSONArray("providers") ?: return
  val selected=(0 until providers.length()).map{providers.optString(it)}.toSet()
  if(sbn.packageName !in selected) return
  val postedAt=sbn.postTime
  val age=System.currentTimeMillis()-postedAt
  if(age<0 || age>5*60*1000L) return
  val extras=sbn.notification.extras
  val title=extras.getCharSequence("android.title")?.toString().orEmpty()
  val text=extras.getCharSequence("android.text")?.toString().orEmpty()
  val big=extras.getCharSequence("android.bigText")?.toString().orEmpty()
  val message=listOf(title,text,big).filter{it.isNotBlank()}.distinct().joinToString(" ")
  if(message.isBlank() || isOtp(message) || !isIncomingCredit(message)) return
  val endpoint=config.optString("endpoint")
  val deviceToken=config.optString("deviceToken")
  if(!endpoint.startsWith("https://") || deviceToken.length<40) return
  val provider=when(sbn.packageName) {
   "com.phonepe.app"->"PhonePe"
   "com.google.android.apps.nbu.paisa.user"->"Google Pay"
   "net.one97.paytm"->"Paytm"
   "in.org.npci.upiapp"->"BHIM"
   else->sbn.packageName
  }
  val digest=MessageDigest.getInstance("SHA-256").digest((sbn.packageName+"|"+postedAt+"|"+message).toByteArray())
   .joinToString(""){"%02x".format(it)}
  val prefs=getSharedPreferences("upi_forwarder_dedupe",MODE_PRIVATE)
  val seen=prefs.getStringSet("sent_hashes",emptySet())?.toMutableSet() ?: mutableSetOf()
  if(digest in seen) return
  seen.add(digest)
  prefs.edit().putStringSet("sent_hashes",seen.toList().takeLast(300).toSet()).apply()
  val payload=JSONObject()
   .put("source","google_pay")
   .put("app",provider)
   .put("sender",sbn.packageName)
   .put("title",title.take(180))
   .put("message",message.take(1200))
   .put("received_at",Instant.ofEpochMilli(postedAt).toString())
  executor.execute {
   val ok=GatewayForwarder.post(endpoint,deviceToken,payload)
   if(!ok) {
    val current=prefs.getStringSet("sent_hashes",emptySet())?.toMutableSet() ?: mutableSetOf()
    current.remove(digest); prefs.edit().putStringSet("sent_hashes",current).apply()
   }
   TelegramForwarder.send(config,provider,payload)
  }
 }
 private fun isOtp(s:String)=Regex("\\b(otp|one[- ]time password|verification code|security code|login code|passcode)\\b",RegexOption.IGNORE_CASE).containsMatchIn(s)
 private fun isIncomingCredit(s:String):Boolean {
  val incoming=Regex("\\b(received|credited|you got|money received|payment received|upi credit)\\b",RegexOption.IGNORE_CASE)
  val amount=Regex("(₹|rs\\.?|inr)\\s*[0-9,]+(?:\\.[0-9]{1,2})?",RegexOption.IGNORE_CASE)
  return incoming.containsMatchIn(s) && amount.containsMatchIn(s)
 }
 override fun onDestroy(){executor.shutdown();super.onDestroy()}
}