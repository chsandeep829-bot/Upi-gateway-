package com.upigateway.forwarder
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

object TelegramForwarder {
 fun send(config:JSONObject,provider:String,event:JSONObject) {
  val destinations=config.optJSONArray("telegramDestinations") ?: JSONArray()
  for(i in 0 until destinations.length()) {
   val parts=destinations.optString(i).split("|",limit=2)
   if(parts.size!=2 || parts[0].isBlank() || parts[1].isBlank()) continue
   val message="UPI incoming notification (not bank-verified)\nApp: "+provider+
    "\nNotification time: "+event.optString("received_at")+"\n"+event.optString("message").take(2500)
   val body=JSONObject().put("chat_id",parts[1]).put("text",message)
   var c:HttpURLConnection?=null
   try {
    c=URL("https://api.telegram.org/bot"+parts[0]+"/sendMessage").openConnection() as HttpURLConnection
    c.requestMethod="POST"; c.connectTimeout=10000; c.readTimeout=10000; c.doOutput=true
    c.setRequestProperty("Content-Type","application/json; charset=utf-8")
    c.outputStream.use{it.write(body.toString().toByteArray(Charsets.UTF_8))}
    val code=c.responseCode
    if(code in 200..299)c.inputStream?.close() else c.errorStream?.close()
   } catch(_:Exception) {
    // Do not log bot tokens or notification contents.
   } finally { c?.disconnect() }
  }
 }
}