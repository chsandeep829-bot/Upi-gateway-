package com.upigateway.forwarder
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

object GatewayForwarder {
 fun post(endpoint:String,token:String,payload:JSONObject):Boolean {
  var c:HttpURLConnection?=null
  return try {
   c=URL(endpoint).openConnection() as HttpURLConnection
   c.requestMethod="POST"; c.connectTimeout=12000; c.readTimeout=12000; c.doOutput=true
   c.setRequestProperty("Authorization","Bearer "+token)
   c.setRequestProperty("Content-Type","application/json; charset=utf-8")
   c.setRequestProperty("Accept","application/json")
   c.outputStream.use{it.write(payload.toString().toByteArray(Charsets.UTF_8))}
   val code=c.responseCode
   if(code in 200..299){c.inputStream?.close();true}else{c.errorStream?.close();false}
  } catch(_:Exception){false} finally{c?.disconnect()}
 }
}