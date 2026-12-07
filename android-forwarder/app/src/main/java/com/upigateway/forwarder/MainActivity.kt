package com.upigateway.forwarder
import android.app.Activity
import android.app.AlertDialog
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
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
  root.addView(TextView(this).apply { text="Connect this Android companion to your UPI Gateway merchant account. It monitors selected UPI notifications and, only after you enable Accessibility, reads transaction-related text visible inside those selected apps."; textSize=14f; setPadding(0,10,0,16) })
  root.addView(TextView(this).apply { text="Select UPI apps to monitor"; textSize=18f })
  providers.forEach { (pkg,label) ->
   val cb=CheckBox(this).apply { text="$label ($pkg)"; isChecked=(0 until selected.length()).any { selected.optString(it)==pkg } }
   checks[pkg]=cb; root.addView(cb)
  }
  root.addView(TextView(this).apply { text="\nGateway HTTPS endpoint"; textSize=17f })
  endpoint=EditText(this).apply { setText(config.optString("endpoint")); hint="https://your-gateway.example/api/macrodroid/notification" }
  root.addView(endpoint,ViewGroup.LayoutParams(-1,ViewGroup.LayoutParams.WRAP_CONTENT))
  root.addView(TextView(this).apply { text="\nAuthorised device connection token"; textSize=17f })
  root.addView(TextView(this).apply { text="Paste the device token generated in UPI Gateway → Connect Merchant. Do not paste your Live API secret, Turso token, Backblaze key, UPI PIN or bank password here."; textSize=12f })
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
  root.addView(button("Grant notification access") { startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) })
  root.addView(button("Grant Accessibility permission") {
   AlertDialog.Builder(this)
    .setTitle("Allow transaction-screen monitoring?")
    .setMessage("Accessibility lets UPI Gateway Companion inspect visible text in the UPI apps you selected, such as transaction amount, date/time and UTR/reference. It does not read password/OTP/UPI PIN fields, capture keystrokes, take screenshots or press payment controls. Screen text that matches transaction details is sent to your configured UPI Gateway over HTTPS. You can turn this permission off at any time in Android Settings. Continue to Accessibility Settings?")
    .setNegativeButton("Cancel",null)
    .setPositiveButton("Continue"){_,_->startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))}
    .show()
  })
  root.addView(button("Open a UPI app to review a transaction") {
   val available=checks.filterValues{it.isChecked}.keys.filter{packageManager.getLaunchIntentForPackage(it)!=null}
   if(available.isEmpty()){toast("Select and install a UPI app first");return@button}
   val labels=available.map{providers[it] ?: it}.toTypedArray()
   AlertDialog.Builder(this).setTitle("Choose UPI app").setItems(labels){_,which->
    val launch=packageManager.getLaunchIntentForPackage(available[which])
    if(launch!=null) startActivity(launch) else toast("UPI app is not installed")
   }.show()
  })
  root.addView(TextView(this).apply { text="\nFive-minute monitoring\nNotifications are accepted only when Android posted them within five minutes. While you open and browse a selected UPI app, Accessibility checks visible transaction-related text and forwards a limited set of matching details. The app does not automatically press buttons or navigate payment flows."; textSize=13f })
  root.addView(TextView(this).apply { text="\nPermission status"; textSize=17f })
  status=TextView(this).apply{textSize=13f;setPadding(0,8,0,0)}; root.addView(status)
  root.addView(TextView(this).apply { text="\nSecurity and storage\nThe gateway device token and Telegram destinations are encrypted using Android Keystore. Turso and Backblaze B2 credentials remain server-side. OTPs, passwords and UPI PIN fields are excluded. Transaction screen matching is not bank-confirmed settlement verification."; textSize=13f })
  setContentView(scroll)
  if(Build.VERSION.SDK_INT>=33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED) requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS),71)
  refreshStatus()
 }
 override fun onResume(){ super.onResume(); if(::status.isInitialized) refreshStatus() }
 private fun refreshStatus(){
  val notif=Settings.Secure.getString(contentResolver,"enabled_notification_listeners")?.contains(packageName)==true
  val component=ComponentName(this,UpiAccessibilityMonitor::class.java).flattenToString()
  val enabled=Settings.Secure.getString(contentResolver,Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES)?.split(':')?.any{it.equals(component,true)}==true
  val post=Build.VERSION.SDK_INT<33 || checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED
  status.text="Notification Access: "+if(notif)"Granted" else "Not granted"
  status.append("\nAccessibility: "+if(enabled)"Granted" else "Not granted")
  status.append("\nReview alerts: "+if(post)"Allowed" else "Not allowed")
 }
 private fun button(label:String,action:()->Unit)=Button(this).apply{text=label;setOnClickListener{action()}}
 private fun toast(s:String)=Toast.makeText(this,s,Toast.LENGTH_LONG).show()
}