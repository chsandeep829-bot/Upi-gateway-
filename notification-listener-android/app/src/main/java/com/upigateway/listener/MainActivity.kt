package com.upigateway.listener

import android.app.Activity
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class MainActivity : Activity() {
    private val prefs by lazy { getSharedPreferences(NotificationCaptureService.PREFS, MODE_PRIVATE) }
    private lateinit var root: LinearLayout
    private var target: LinearLayout? = null
    private val bg = Color.rgb(8, 13, 29)
    private val panel = Color.rgb(18, 27, 49)
    private val muted = Color.rgb(157, 174, 204)
    private val white = Color.rgb(242, 247, 255)
    private val cyan = Color.rgb(41, 199, 245)

    override fun onCreate(savedInstanceState: Bundle?) { super.onCreate(savedInstanceState); render() }
    override fun onResume() { super.onResume(); if (::root.isInitialized) render() }

    private fun render() {
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(24), dp(20), dp(28))
            setBackgroundColor(bg)
        }
        target = root
        val scroll = ScrollView(this)
        scroll.addView(root)
        setContentView(scroll)

        val brand = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = android.view.Gravity.CENTER_VERTICAL }
        brand.addView(ImageView(this).apply { setImageResource(R.drawable.ic_brand); scaleType = ImageView.ScaleType.FIT_CENTER }, LinearLayout.LayoutParams(dp(54), dp(54)))
        val brandText = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(12), 0, 0, 0) }
        brandText.addView(text("UPI GATEWAY", 14, true, cyan))
        brandText.addView(text("NOTIFICATION FORWARDER", 11, true, muted))
        brand.addView(brandText)
        root.addView(brand, matchWrap())
        space(24)
        root.addView(text("Connect your payment alerts", 27, true, white))
        space(7)
        root.addView(text("Forward notifications from only the apps you select to your UPI Gateway dashboard. Alerts are not proof of payment.", 14, false, muted))
        space(20)

        card {
            addView(text("1 · GATEWAY CONNECTION", 12, true, cyan))
            space(8)
            if (deviceToken().isNullOrBlank()) {
                addView(text("No device token connected.", 14, false, muted))
                space(12)
                actionButton("Connect to UPI Gateway", true) { showTokenDialog() }
            } else {
                addView(text("Device token saved securely on this phone.", 15, true, white))
                space(5)
                addView(text("Token is encrypted with Android Keystore.", 12, false, muted))
                space(12)
                actionButton("Test connection", true) { sendTest() }
                space(8)
                actionButton("Replace device token", false) { showTokenDialog() }
                space(8)
                actionButton("Disconnect", false) {
                    SecureSettings.put(this@MainActivity, "gateway_device_token", "")
                    render()
                }
            }
        }
        space(14)

        card {
            addView(text("2 · NOTIFICATION ACCESS", 12, true, cyan))
            space(8)
            val enabled = hasNotificationAccess()
            addView(text(if (enabled) "Permission enabled" else "Permission required", 16, true, white))
            space(5)
            addView(text("Android must allow this app to receive notifications from the apps you choose.", 13, false, muted))
            space(12)
            actionButton(if (enabled) "Manage notification access" else "Enable notification access", true) {
                startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
            }
        }
        space(14)

        card {
            addView(text("3 · SELECT APPS", 12, true, cyan))
            space(8)
            val apps = getLaunchableApps()
            val selected = apps.filter { prefs.getBoolean("selected_" + it.second, false) }
            addView(text("${selected.size} apps selected", 16, true, white))
            space(5)
            addView(text(if (selected.isEmpty()) "Choose the bank or payment apps whose notifications should be forwarded." else selected.joinToString(" · ") { it.first }, 13, false, muted))
            space(12)
            actionButton("Choose apps", true) { showAppChooser() }
        }
        space(16)
        space(14)
        card {
            addView(text("4 · DIAGNOSTIC LOGS", 12, true, cyan))
            space(7)
            addView(text("Recent notification capture and gateway delivery events. Sensitive notification text is not stored in these logs.", 12, false, muted))
            space(10)
            val logs = LocalEventStore.read(this@MainActivity)
            if (logs.length() == 0) addView(text("No logs yet. Enable notification access and receive a test payment notification.", 13, false, muted))
            else for (i in 0 until logs.length()) {
                val item = logs.optJSONObject(i) ?: continue
                addView(text(item.optString("stage").uppercase() + " · " + item.optString("app"), 13, true, white))
                addView(text(item.optString("time"), 11, false, muted))
                addView(text("Order: " + item.optString("order_ref", "Not available"), 12, false, cyan))
                addView(text(item.optString("detail"), 12, false, muted))
                space(8)
            }
            actionButton("Clear diagnostic logs", false) { LocalEventStore.clear(this@MainActivity); render() }
        }
        space(14)
        root.addView(text("Privacy: this app does not read your SMS inbox or forward OTPs. Notifications are redacted before upload. All received alerts remain unverified; payments are never automatically marked paid.", 12, false, muted))
    }

    private fun deviceToken(): String? = SecureSettings.get(this, "gateway_device_token")

    private fun showTokenDialog() {
        val field = EditText(this).apply {
            hint = "Paste device token from Connect Merchant"
            setSingleLine(true)
            inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD
        }
        val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(8), dp(20), 0); addView(field, matchWrap()) }
        android.app.AlertDialog.Builder(this)
            .setTitle("Connect UPI Gateway")
            .setMessage("Generate a fresh Android device token in your signed-in dashboard. Paste it here. It is stored encrypted on this phone.")
            .setView(box)
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Save and test") { _, _ ->
                val value = field.text.toString().trim()
                if (!value.startsWith("md_") || value.length !in 40..200) {
                    Toast.makeText(this, "Invalid token format. Generate a new token in the dashboard.", Toast.LENGTH_LONG).show()
                } else {
                    SecureSettings.put(this, "gateway_device_token", value)
                    render()
                    sendTest()
                }
            }.show()
    }

    private fun sendTest() {
        val token = deviceToken()
        if (token.isNullOrBlank()) { Toast.makeText(this, "Connect a device token first.", Toast.LENGTH_LONG).show(); return }
        Toast.makeText(this, "Testing connection…", Toast.LENGTH_SHORT).show()
        Executors.newSingleThreadExecutor().execute {
            val message = try {
                val connection = URL(BuildConfig.API_BASE_URL.trimEnd('/') + "/api/macrodroid/notification").openConnection() as HttpURLConnection
                try {
                    connection.requestMethod = "POST"
                    connection.connectTimeout = 15000
                    connection.readTimeout = 15000
                    connection.doOutput = true
                    connection.setRequestProperty("Authorization", "Bearer $token")
                    connection.setRequestProperty("Content-Type", "application/json")
                    val body = JSONObject().put("source", "test").put("test", true).put("app", "Android Notification Forwarder").put("message", "Connection test")
                    connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
                    val status = connection.responseCode
                    val stream = if (status in 200..299) connection.inputStream else connection.errorStream
                    val response = JSONObject(stream?.bufferedReader()?.use { it.readText() } ?: "{}")
                    if (status in 200..299 && response.optBoolean("accepted")) "Connection successful."
                    else response.optString("error").ifBlank { "Connection failed (HTTP $status)." }
                } finally { connection.disconnect() }
            } catch (e: Exception) { e.message ?: "Could not reach the gateway." }
            runOnUiThread { Toast.makeText(this, message, Toast.LENGTH_LONG).show() }
        }
    }

    private fun showAppChooser() {
        val apps = getLaunchableApps()
        if (apps.isEmpty()) { Toast.makeText(this, "No apps found.", Toast.LENGTH_LONG).show(); return }
        val labels = apps.map { "${it.first}\n${it.second}" }.toTypedArray()
        val checked = BooleanArray(apps.size) { i -> prefs.getBoolean("selected_" + apps[i].second, false) }
        android.app.AlertDialog.Builder(this)
            .setTitle("Choose apps to monitor")
            .setMultiChoiceItems(labels, checked) { _, which, isChecked -> checked[which] = isChecked }
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Save selection") { _, _ ->
                apps.forEachIndexed { i, app -> prefs.edit().putBoolean("selected_" + app.second, checked[i]).apply() }
                render()
            }.show()
    }

    private fun getLaunchableApps(): List<Pair<String, String>> {
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        return packageManager.queryIntentActivities(intent, PackageManager.MATCH_ALL).mapNotNull {
            val info = it.activityInfo?.applicationInfo ?: return@mapNotNull null
            val pkg = info.packageName
            if (pkg == applicationContext.packageName) null else packageManager.getApplicationLabel(info).toString() to pkg
        }.distinctBy { it.second }.sortedBy { it.first.lowercase() }
    }

    private fun hasNotificationAccess(): Boolean {
        val enabled = Settings.Secure.getString(contentResolver, "enabled_notification_listeners") ?: return false
        return enabled.split(":").any { ComponentName.unflattenFromString(it) == ComponentName(this, NotificationCaptureService::class.java) }
    }

    private fun card(content: LinearLayout.() -> Unit) {
        val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(17), dp(17), dp(17), dp(17)); background = rounded(panel, 18) }
        target = box
        box.content()
        root.addView(box, matchWrap())
        target = root
    }
    private fun actionButton(label: String, primary: Boolean, action: () -> Unit) {
        val button = Button(this).apply {
            text = label; textSize = 14f; isAllCaps = false; typeface = Typeface.DEFAULT_BOLD
            setTextColor(if (primary) Color.WHITE else cyan)
            background = rounded(if (primary) Color.rgb(35, 117, 210) else Color.rgb(29, 43, 70), 14)
            minHeight = dp(48); stateListAnimator = null; setOnClickListener { action() }
        }
        (target ?: root).addView(button, matchWrap())
    }
    private fun text(value: String, size: Int, bold: Boolean, color: Int) = TextView(this).apply {
        text = value; textSize = size.toFloat(); setTextColor(color); if (bold) typeface = Typeface.DEFAULT_BOLD
        setLineSpacing(dp(2).toFloat(), 1f)
    }
    private fun space(height: Int) { (target ?: root).addView(View(this), LinearLayout.LayoutParams(1, dp(height))) }
    private fun rounded(color: Int, radius: Int) = GradientDrawable().apply { setColor(color); cornerRadius = dp(radius).toFloat() }
    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
    private fun matchWrap() = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
}