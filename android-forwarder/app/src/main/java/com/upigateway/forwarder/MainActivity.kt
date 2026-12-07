package com.upigateway.forwarder
import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import android.view.ViewGroup
import android.widget.*
import org.json.JSONArray
import org.json.JSONObject

class MainActivity:Activity() {
 private val providers=linkedMapOf("com.phonepe.app" to "PhonePe","com.google.android.apps.nbu.paisa.user" to "Google Pay","net.one97.paytm" to "Paytm","in.org.npci.upiapp" to "BHIM")
 private val checks=mutableMapOf<String,CheckBox>()
 private lateinit var endpoint:EditText
 private lateinit var token:EditText
 private lateinit var telegram:EditText
 private lateinit var status:TextView
 override fun onCreate(savedInstanceState:Bundle?) {
  super.onCreate(savedInstanceState)
  val config=SecureConfig.load(this); val selected=config.optJSONArray("providers") ?: JSONArray()
  val scroll=ScrollView(this)
  val root=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL; setPadding(32,28,32,28) }; scroll.addView(root)
  root.addView(TextView(this).apply { text="UPI Gateway Forwarder"; textSize=25f })
  root.addView(TextView(this).apply { text="Forward recent incoming payment notifications from selected UPI apps. This app does not scrape private transaction-history screens."; textSize=14f; setPadding(0,10,0,16) })
  root.addView(TextView(this).apply { text="Select UPI apps"; textSize=18f })
  providers.forEach { (pkg,label) ->
   val cb=CheckBox(this).apply { text="$label ($pkg)"; isChecked=(0 until selected.length()).any { selected.optString(it)==pkg } }
   checks[pkg]=cb; root.addView(cb)
  }
  root.addView(TextView(this).apply { text="\nGateway HTTPS endpoint"; textSize=17f })
  endpoint=EditText(this).apply { setText(config.optString("endpoint")); hint="https://your-gateway.example/api/macrodroid/notification" }
  root.addView(endpoint,ViewGroup.LayoutParams(-1,ViewGroup.LayoutParams.WRAP_CONTENT))
  root.addView(TextView(this).apply { text="\nDevice token from Connect Merchant"; textSize=17f })
  token=EditText(this).apply { setText(config.optString("deviceToken")); hint="Paste device token"; inputType=android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD }
  root.addView(token,ViewGroup.LayoutParams(-1,ViewGroup.LayoutParams.WRAP_CONTENT))
  root.addView(TextView(this).apply { text="\nTelegram destinations (optional)"; textSize=17f })
  root.addView(TextView(this).apply { text="One per line: BOT_TOKEN|CHAT_ID"; textSize=12f })
  val old=config.optJSONArray("telegramDestinations") ?: JSONArray()
  telegram=EditText(this).apply { setText((0 until old.length()).joinToString("\n"){old.optString(it)}); minLines=2; maxLines=5; gravity=android.view.Gravity.TOP }
  root.addView(telegram,ViewGroup.LayoutParams(-1,ViewGroup.LayoutParams.WRAP_CONTENT))
  root.addView(button("Save encrypted settings") {
   val url=endpoint.text.toString().trim(); val deviceToken=token.text.toString().trim()
   if(!url.startsWith("https://")) { toast("Gateway endpoint must use HTTPS"); return@button }
   if(deviceToken.length<40) { toast("Enter the device token from Connect Merchant"); return@button }
   val lines=telegram.text.lines().map{it.trim()}.filter{it.isNotEmpty()}
   if(lines.any{it.split("|").size!=2}) { toast("Telegram lines must be BOT_TOKEN|CHAT_ID"); return@button }
   val chosen=checks.filterValues{it.isChecked}.keys
   if(chosen.isEmpty()) { toast("Select at least one UPI app"); return@button }
   val pa=JSONArray(); chosen.forEach{pa.put(it)}
   val ta=JSONArray(); lines.forEach{ta.put(it)}
   SecureConfig.save(this,JSONObject().put("endpoint",url).put("deviceToken",deviceToken).put("providers",pa).put("telegramDestinations",ta))
   toast("Settings encrypted and saved")
  })
  root.addView(button("Enable Notification Access"){ startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) })
  root.addView(TextView(this).apply { text="\nFive-minute filter\nOnly notifications posted by Android within the last five minutes are considered. This is the notification posted-time, not a bank-confirmed transaction timestamp."; textSize=13f })
  root.addView(TextView(this).apply { text="\nHistory-page limitation\nAndroid has no supported API for a third-party app to open another UPI app's private history page and read its entries. This app therefore forwards eligible notifications instead of scraping screens."; textSize=13f })
  status=TextView(this).apply{textSize=14f;setPadding(0,18,0,0)}; root.addView(status)
  root.addView(TextView(this).apply { text="\nSecurity\nNotification Access must be enabled by you. Device token and Telegram destinations are encrypted with Android Keystore AES-GCM. OTP-like notifications are excluded. Notification matching is not independent bank settlement verification."; textSize=13f })
  setContentView(scroll); refreshStatus()
 }
 override fun onResume(){ super.onResume(); if(::status.isInitialized) refreshStatus() }
 private fun refreshStatus(){ val on=Settings.Secure.getString(contentResolver,"enabled_notification_listeners")?.contains(packageName)==true; status.text="Notification Access: "+if(on)"Enabled" else "Not enabled" }
 private fun button(label:String,action:()->Unit)=Button(this).apply{text=label;setOnClickListener{action()}}
 private fun toast(s:String)=Toast.makeText(this,s,Toast.LENGTH_LONG).show()
}