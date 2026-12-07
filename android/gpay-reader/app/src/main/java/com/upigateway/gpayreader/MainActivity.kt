package com.upigateway.gpayreader

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class MainActivity : Activity() {
    private val prefs by lazy { getSharedPreferences("gpay_reader", MODE_PRIVATE) }
    private lateinit var endpoint: EditText
    private lateinit var token: EditText
    private lateinit var status: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val pad = (20 * resources.displayMetrics.density).toInt()
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad, pad, pad)
            gravity = Gravity.CENTER_HORIZONTAL
        }
        root.addView(TextView(this).apply {
            text = "UPI Gateway · Google Pay Reader"
            textSize = 22f
        }, match(WRAP, WRAP))
        root.addView(TextView(this).apply {
            text = "Forwards Google Pay notifications to your gateway. Keep this app installed and Notification Access enabled."
            textSize = 14f
            setPadding(0, pad / 2, 0, pad)
        }, match(WRAP, WRAP))

        endpoint = EditText(this).apply {
            hint = "Gateway URL"
            setSingleLine(true)
            setText(prefs.getString("endpoint", "https://upi-gateway.fancy-sunset-3893.workers.dev"))
        }
        root.addView(endpoint, match(WRAP, WRAP))
        token = EditText(this).apply {
            hint = "Device token from Connect Merchant"
            setSingleLine(true)
            inputType = 129
            setText(prefs.getString("token", ""))
        }
        root.addView(token, match(WRAP, WRAP))

        root.addView(Button(this).apply {
            text = "Save connection"
            setOnClickListener {
                val url = endpoint.text.toString().trim().trimEnd('/')
                val secret = token.text.toString().trim()
                if (!url.startsWith("https://") || secret.length < 40) {
                    Toast.makeText(this@MainActivity, "Enter your HTTPS gateway URL and valid device token.", Toast.LENGTH_LONG).show()
                } else {
                    prefs.edit().putString("endpoint", url).putString("token", secret).apply()
                    status.text = "Connection details saved.\n${diagnosticText()}"
                    Toast.makeText(this@MainActivity, "Connection saved on this device.", Toast.LENGTH_SHORT).show()
                }
            }
        }, match(WRAP, WRAP))

        root.addView(Button(this).apply {
            text = "Test server connection"
            setOnClickListener { testServerConnection() }
        }, match(WRAP, WRAP))

        root.addView(Button(this).apply {
            text = "Enable notification access"
            setOnClickListener {
                startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
            }
        }, match(WRAP, WRAP))

        status = TextView(this).apply {
            textSize = 14f
            setPadding(0, pad, 0, 0)
            text = diagnosticText()
        }
        root.addView(status, match(WRAP, WRAP))
        setContentView(root)
    }

    override fun onResume() {
        super.onResume()
        if (::status.isInitialized) status.text = diagnosticText()
    }

    private fun notificationAccessEnabled(): Boolean {
        val enabled = Settings.Secure.getString(contentResolver, "enabled_notification_listeners").orEmpty()
        return enabled.split(':').any { it.contains(packageName, ignoreCase = true) }
    }

    private fun diagnosticText(): String {
        val access = if (notificationAccessEnabled()) "Enabled" else "NOT ENABLED"
        val listener = prefs.getString("listener_state", "waiting for Android")
        val lastNotification = prefs.getString("last_gpay_notification_at", "None received yet")
        val lastForward = prefs.getString("last_forward_result", "No notification forwarded yet")
        val lastForwardedAt = prefs.getString("last_forwarded_at", "").orEmpty()
        val count = prefs.getInt("gpay_notification_count", 0)
        return "Notification access: $access\nListener service: $listener\nMatching UPI-app notifications seen: $count\nLast matching UPI-app notification: $lastNotification\nLast server result: $lastForward\nLast forwarding attempt: ${lastForwardedAt.ifBlank { "Not available" }}"
    }

    private fun testServerConnection() {
        val url = endpoint.text.toString().trim().trimEnd('/')
        val secret = token.text.toString().trim()
        if (!url.startsWith("https://") || secret.length < 40) {
            status.text = "Save a valid HTTPS gateway URL and device token first."
            return
        }
        prefs.edit().putString("endpoint", url).putString("token", secret).apply()
        status.text = "Testing server connection…"
        Thread {
            var connection: HttpURLConnection? = null
            try {
                connection = (URL("$url/api/macrodroid/notification").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 15000
                    readTimeout = 15000
                    doOutput = true
                    setRequestProperty("Authorization", "Bearer $secret")
                    setRequestProperty("Content-Type", "application/json; charset=utf-8")
                }
                val payload = JSONObject().put("source", "test").put("test", true)
                    .put("app", "UPI Gateway GPay Reader").toString()
                connection.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
                val code = connection.responseCode
                val stream = if (code in 200..299) connection.inputStream else connection.errorStream
                val response = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
                val detail = runCatching {
                    JSONObject(response).optString("message").ifBlank { JSONObject(response).optString("error") }
                }.getOrDefault("")
                runOnUiThread {
                    status.text = "Server test: HTTP $code ${if (code in 200..299) "SUCCESS" else "FAILED"}\n$detail\n\n${diagnosticText()}"
                }
            } catch (error: Exception) {
                runOnUiThread {
                    status.text = "Server test failed: ${error.javaClass.simpleName}\nCheck internet access and gateway URL.\n\n${diagnosticText()}"
                }
            } finally {
                connection?.disconnect()
            }
        }.start()
    }

    private fun match(width: Int, height: Int) =
        LinearLayout.LayoutParams(width, height).apply { topMargin = 10 }

    companion object {
        private const val WRAP = ViewGroup.LayoutParams.MATCH_PARENT
    }
}
