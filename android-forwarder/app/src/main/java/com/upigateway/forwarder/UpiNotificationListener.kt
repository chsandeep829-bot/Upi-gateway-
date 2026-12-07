package com.upigateway.forwarder
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.security.MessageDigest
import java.time.Instant
import java.util.concurrent.Executors
import org.json.JSONObject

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
  if(message.isBlank() || isOtp(message)) return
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
  val payload=JSONObject()
   .put("source","google_pay")
   .put("app",provider)
   .put("sender",sbn.packageName)
   .put("title",title.take(180))
   .put("message",message.take(1200))
   .put("received_at",Instant.ofEpochMilli(postedAt).toString())
  val digest=MessageDigest.getInstance("SHA-256").digest((sbn.packageName+"|"+postedAt+"|"+message).toByteArray()).joinToString(""){"%02x".format(it)}
  val prefs=getSharedPreferences("upi_forwarder_dedupe",MODE_PRIVATE)
  val seen=prefs.getStringSet("sent_hashes",emptySet())?.toMutableSet() ?: mutableSetOf()
  if(digest in seen) return
  seen.add(digest); prefs.edit().putStringSet("sent_hashes",seen.toList().takeLast(300).toSet()).apply()
  val incoming=Regex("\\b(received|credited|you got|money received|payment received|upi credit)\\b",RegexOption.IGNORE_CASE).containsMatchIn(message)
  val target=if(incoming) endpoint else endpoint.replace("/api/macrodroid/notification","/api/macrodroid/events")
  if(incoming) postReviewAlert(provider,sbn.packageName)
  executor.execute {
   val ok=GatewayForwarder.post(target,deviceToken,payload)
   if(!ok) {
    val current=prefs.getStringSet("sent_hashes",emptySet())?.toMutableSet() ?: mutableSetOf()
    current.remove(digest); prefs.edit().putStringSet("sent_hashes",current).apply()
   }
   TelegramForwarder.send(config,provider,payload)
  }
 }

 private fun postReviewAlert(provider:String,pkg:String) {
  if(Build.VERSION.SDK_INT>=33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED) return
  val manager=getSystemService(NOTIFICATION_SERVICE) as NotificationManager
  val channel="upi_transaction_review"
  if(Build.VERSION.SDK_INT>=26) manager.createNotificationChannel(NotificationChannel(channel,"UPI transaction review",NotificationManager.IMPORTANCE_HIGH))
  val launch=packageManager.getLaunchIntentForPackage(pkg) ?: return
  val pending=PendingIntent.getActivity(this,pkg.hashCode(),launch,PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  val notification=if(Build.VERSION.SDK_INT>=26) Notification.Builder(this,channel) else Notification.Builder(this)
  notification.setSmallIcon(android.R.drawable.ic_dialog_info)
   .setContentTitle("$provider payment message detected")
   .setContentText("Tap to open $provider and review the transaction. Do not approve or pay again.")
   .setContentIntent(pending)
   .setAutoCancel(true)
  manager.notify(pkg.hashCode(),notification.build())
 }
 private fun isOtp(s:String)=Regex("\\b(otp|one[- ]time password|verification code|security code|login code|passcode)\\b",RegexOption.IGNORE_CASE).containsMatchIn(s)
 override fun onDestroy(){executor.shutdown();super.onDestroy()}
}