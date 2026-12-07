package com.upigateway.forwarder

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant

object ForwarderLog {
    private const val PREFS = "upi_forwarder_activity"
    private const val KEY = "items"

    @Synchronized
    fun add(context: Context, type: String, app: String, detail: String) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val old = try { JSONArray(prefs.getString(KEY, "[]")) } catch (_: Exception) { JSONArray() }
        val next = JSONArray()
        val start = (old.length() - 98).coerceAtLeast(0)
        for (i in start until old.length()) next.put(old.getJSONObject(i))
        next.put(JSONObject().put("type", type).put("app", app.take(100))
            .put("detail", detail.take(6000)).put("at", Instant.now().toString()))
        prefs.edit().putString(KEY, next.toString()).apply()
    }

    fun items(context: Context, type: String? = null): List<JSONObject> {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]")
        val array = try { JSONArray(raw) } catch (_: Exception) { JSONArray() }
        return (0 until array.length()).mapNotNull { array.optJSONObject(it) }
            .filter { type == null || it.optString("type") == type }.reversed()
    }
}
