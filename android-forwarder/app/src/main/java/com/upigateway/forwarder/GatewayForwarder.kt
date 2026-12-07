package com.upigateway.forwarder

import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

data class ForwardResult(val ok: Boolean, val statusCode: Int, val response: String)

object GatewayForwarder {
    fun postDetailed(endpoint: String, token: String, payload: JSONObject): ForwardResult {
        var connection: HttpURLConnection? = null
        return try {
            connection = (URL(endpoint).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 15000
                readTimeout = 15000
                doOutput = true
                setRequestProperty("Authorization", "Bearer $token")
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
                setRequestProperty("Accept", "application/json")
            }
            connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val body = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty().take(1600)
            ForwardResult(code in 200..299, code, body)
        } catch (error: Exception) {
            ForwardResult(false, -1, error.javaClass.simpleName + ": " + (error.message ?: "Network error"))
        } finally {
            connection?.disconnect()
        }
    }

    fun post(endpoint: String, token: String, payload: JSONObject): Boolean =
        postDetailed(endpoint, token, payload).ok
}
