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
  root.addView(TextView(this).apply { text="UPI Gateway Companion"; textSize=25f })
  root.addView(TextView(this).apply { text="Connect this Android companion to your UPI Gateway merchant account. It securely forwards recent notifications from the UPI apps you select; the gateway handles matching and stores events in its own database."; textSize=14f; setPadding(0,10,0,16) })
  root.addView(TextView(this).apply { text="Select UPI apps to monitor"; textSize=18f })
  providers.forEach { (pkg,label) ->
   val cb=CheckBox(this).apply { text="$label ($pkg)"; isChecked=(0 until selected.length()).any { selected.optString(it)==pkg } }
   checks[pkg]=cb; root.addView(cb)
  }
  root.addView(TextView(this).apply { text="\nGateway HTTPS endpoint"; textSize=17f })
  endpoint=EditText(this).apply { setText(config.optString("endpoint")); hint="https://your-gateway.example/api/macrodroid/notification" }
  root.addView(endpoint,ViewGroup.LayoutParams(-1,ViewGroup.LayoutParams.WRAP_CONTENT))
  root.addView(TextView(this).apply { text="\nAuthorised device connection token"; textSize=17f })
  root.addView(TextView(this).apply { text="Paste the device token generated in UPI Gateway → Connect Merchant. Do not paste your Live API secret, Turso token, Backblaze key, UPI PIN or bank password here. The gateway device token is the least-privilege credential for this Android connection."; textSize=12f })
  token=EditText(this).apply { setText(config.optString("deviceToken")); hint="Gateway device token"; inputType=android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD }
  root.addView(token,ViewGroup.LayoutParams(-1,ViewGroup.LayoutParams.WRAP_CONTENT))
  root.addView(TextView(this).apply { text="\nTelegram destinations (optional)"; textSize=17f })
  root.addView(TextView(this).apply { text="One per line: BOT_TOKEN|CHAT_ID"; textSize=12f })
  val old=config.optJSONArray("telegramDestinations") ?: JSONArray()
  telegram=EditText(this).apply { setText((0 until old.length()).joinToString("\n"){old.optString(it)}); minLines=2; maxLines=5; gravity=android.view.Gravity.TOP }
  root.addView(telegram,ViewGroup.LayoutParams(-1,ViewGroup.LayoutParams.WRAP_CONTENT))
  root.addView(button("Save encrypted connection") {
   val url=endpoint.text.toString().trim(); val deviceToken=token.text.toString().trim()
   if(!url.startsWith("https://")) { toast("Gateway endpoint must use HTTPS"); return@button }
   if(deviceToken.length<40) { toast("Enter the device token from UPI Gateway → Connect Merchant"); return@button }
   val lines=telegram.text.lines().map{it.trim()}.filter{it.isNotEmpty()}
   if(lines.any{it.split("|").size!=2}) { toast("Telegram lines must be BOT_TOKEN|CHAT_ID"); return@button }
   val chosen=checks.filterValues{it.isChecked}.keys
   if(chosen.isEmpty()) { toast("Select at least one UPI app"); return@button }
   val pa=JSONArray(); chosen.forEach{pa.put(it)}
   val ta=JSONArray(); lines.forEach{ta.put(it)}
   SecureConfig.save(this,JSONObject().put("endpoint",url).put("deviceToken",deviceToken).put("providers",pa).put("telegramDestinations",ta))
   toast("Gateway connection saved securely")
  })
  root.addView(button("Authorise UPI app access"){ startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) })
  root.addView(TextView(this).apply { text="\nEvents and five-minute window\nThe companion forwards all non-empty, non-OTP notifications from the selected UPI apps when Android posted them within the last five minutes. This includes received, sent, debited, credited, refund and other app alerts. The notification's posted-time is not a bank-confirmed transaction timestamp."; textSize=13f })
  root.addView(TextView(this).apply { text="\nTransaction review\nAndroid does not provide a supported API for reading another UPI app's private transaction history. The gateway can match a notification against an exact pending order reference and amount. That result is notification-based matching, not independent bank settlement verification."; textSize=13f })
  status=TextView(this).apply{textSize=14f;setPadding(0,18,0,0)}; root.addView(status)
  root.addView(TextView(this).apply { text="\nSecurity and storage\nYou must authorise notification access. The device token and Telegram destinations are encrypted with Android Keystore AES-GCM. Turso and Backblaze B2 credentials remain server-side in UPI Gateway and are never placed in this APK."; textSize=13f })
  setContentView(scroll); refreshStatus()
 }
 override fun onResume(){ super.onResume(); if(::status.isInitialized) refreshStatus() }
 private fun refreshStatus(){ val on=Settings.Secure.getString(contentResolver,"enabled_notification_listeners")?.contains(packageName)==true; status.text="Gateway app access: "+if(on)"Authorised" else "Not authorised yet" }
 private fun button(label:String,action:()->Unit)=Button(this).apply{text=label;setOnClickListener{action()}}
 private fun toast(s:String)=Toast.makeText(this,s,Toast.LENGTH_LONG).show()
}