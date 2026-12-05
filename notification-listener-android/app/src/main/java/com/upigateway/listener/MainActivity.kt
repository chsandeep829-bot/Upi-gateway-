package com.upigateway.listener

import android.app.Activity
import android.app.AlertDialog
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Build
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.Toast
import android.text.InputFilter
import android.text.InputType
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONArray
import java.text.DateFormat
import java.util.Date
import java.util.UUID
import java.security.SecureRandom
import java.util.Base64
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import org.json.JSONObject

class MainActivity : Activity() {
    companion object {
        private const val TEST_NOTIFICATION_CHANNEL = "forwarder_test_notifications"
        private const val TEST_NOTIFICATION_ID = 8301
        private const val REQUEST_POST_NOTIFICATIONS = 701
    }
    private val prefs by lazy { getSharedPreferences(NotificationCaptureService.PREFS, MODE_PRIVATE) }
    private lateinit var root: LinearLayout
    private var targetContainer: LinearLayout? = null
    private val bg = Color.rgb(8, 13, 29)
    private val panel = Color.rgb(18, 27, 49)
    private val muted = Color.rgb(157, 174, 204)
    private val white = Color.rgb(242, 247, 255)
    private val cyan = Color.rgb(41, 199, 245)
    private val purple = Color.rgb(139, 92, 246)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        render()
    }

    override fun onResume() {
        super.onResume()
        if (::root.isInitialized) render()
    }

    private fun render() {
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(24), dp(20), dp(28))
            setBackgroundColor(bg)
        }
        targetContainer = root
        val scroll = ScrollView(this).apply { clipToPadding = false }
        scroll.addView(root)
        setContentView(scroll)

        val brand = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val logo = ImageView(this).apply {
            setImageResource(R.drawable.ic_brand)
            scaleType = ImageView.ScaleType.FIT_CENTER
        }
        brand.addView(logo, LinearLayout.LayoutParams(dp(58), dp(58)))
        val brandText = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(12), 0, 0, 0)
        }
        brandText.addView(text("UPI GATEWAY", 13, true, cyan))
        brandText.addView(text("SMS & NOTIFICATION FORWARDER", 11, true, muted))
        brand.addView(brandText)
        root.addView(brand, matchWrap())
        space(22)

        root.addView(text("Your messages.\nYour control.", 31, true, white))
        space(7)
        root.addView(text("Choose which apps this device monitors. Notification content stays on your phone. SMS sharing is manual and always reviewed in your SMS app.", 15, false, muted))
        space(20)

        if (SecureSettings.get(this, "gateway_device_token").isNullOrBlank()) {
            card {
                addView(text("CONNECT YOUR PHONE", 11, true, cyan))
                space(8)
                addView(text("Use the device token generated in UPI Gateway → Connect Merchant → MacroDroid. Paste it here once; it is encrypted on this phone.", 14, false, muted))
                space(12)
                actionButton("Connect to UPI Gateway", true) { configureGatewayToken() }
            }
        } else {
            card {
                addView(text("GATEWAY CONNECTION", 11, true, cyan))
                space(8)
                addView(text("Device token saved securely", 18, true, white))
                space(5)
                addView(text("Selected app notifications are forwarded to your Payment Verification panel. Alerts remain unverified and never automatically mark an order paid.", 13, false, muted))
                space(10)
                actionButton("Send connection test", true) { sendTestEventToWebsite() }
                space(8)
                actionButton("Change connection token", false) { configureGatewayToken() }
                space(8)
                actionButton("Disconnect device", false) {
                    SecureSettings.put(this@MainActivity, "gateway_device_token", "")
                    render()
                }
            }
        }
        space(14)

        card {
            addView(text("NOTIFICATION ACCESS", 11, true, muted))
            space(10)
            val enabled = hasNotificationAccess()
            addView(text(if (enabled) "Notification access is connected" else "Connect notification access", 18, true, white))
            space(5)
            addView(text(if (enabled) "Android permission is enabled. Only your selected apps are monitored." else "Android requires you to approve this permission in system settings.", 13, false, muted))
            space(14)
            actionButton(if (enabled) "Manage Android permission" else "Enable notification access", true) {
                startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
            }
            space(8)
            actionButton("Send test notification", false) { sendTestNotification() }
            if (!SecureSettings.get(this@MainActivity, "gateway_device_token").isNullOrBlank()) {
                space(8)
                actionButton("Send test to website", true) { sendTestEventToWebsite() }
                space(5)
                addView(text("Sends a test event to your UPI Gateway connection. It is never a payment.", 12, false, muted))
            } else {
                space(5)
                addView(text("Connect your gateway token to enable the website delivery test.", 12, false, muted))
            }
        }
        space(14)

        card {
            addView(text("APP SELECTION", 11, true, muted))
            space(8)
            val selected = getLaunchableApps().filter { prefs.getBoolean("selected_" + it.second, false) }
            addView(text("${selected.size} apps selected", 22, true, white))
            space(4)
            addView(text(if (selected.isEmpty()) "No apps selected yet. Choose the apps you want this listener to monitor." else selected.joinToString("  •  ") { it.first }, 13, false, muted))
            space(14)
            actionButton("Choose apps", true) { showAppChooser() }
            space(8)
            actionButton("Clear app selection", false) {
                getLaunchableApps().forEach { prefs.edit().putBoolean("selected_" + it.second, false).apply() }
                render()
            }
        }

        space(14)

        card {
            addView(text("MANUAL SMS SHARING", 11, true, muted))
            space(8)
            addView(text("Compose an SMS yourself and review it in your phone's messaging app before sending. This app does not read or silently forward incoming SMS messages.", 13, false, muted))
            space(12)
            actionButton("Compose and review SMS", true) { openSmsComposer() }
        }

        space(14)

        card {
            addView(text("FORWARDING CONTROL", 11, true, muted))
            space(8)
            val paused = prefs.getBoolean("paused", false)
            addView(text(if (paused) "Listening is paused" else "Listening is active", 18, true, white))
            space(5)
            addView(text("Pause stops new captures and metadata forwarding without removing your app choices or saved local previews.", 13, false, muted))
            space(14)
            actionButton(if (paused) "Resume listening" else "Pause listening", !paused) {
                prefs.edit().putBoolean("paused", !paused).apply()
                render()
            }
        }
        space(14)

        card {
            addView(text("RECENT NOTIFICATION PREVIEWS", 11, true, muted))
            space(8)
            val events = LocalEventStore.read(this@MainActivity)
            addView(text("${events.length()} of up to 100 saved previews", 13, false, muted))
            space(10)
            if (events.length() == 0) {
                addView(text("Nothing captured yet. Select an app and enable notification access to get started.", 14, false, muted))
            } else {
                for (i in events.length() - 1 downTo 0) {
                    val item = events.optJSONObject(i) ?: continue
                    val packageName = item.optString("packageName")
                    val label = try {
                        packageManager.getApplicationLabel(packageManager.getApplicationInfo(packageName, 0)).toString()
                    } catch (_: Exception) { packageName }
                    val date = DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(Date(item.optLong("postedAt")))
                    val entry = LinearLayout(this@MainActivity).apply {
                        orientation = LinearLayout.VERTICAL
                        setPadding(dp(12), dp(10), dp(12), dp(10))
                        background = rounded(Color.rgb(25, 37, 64), 14)
                    }
                    entry.addView(text(label + "  •  " + date, 11, true, cyan))
                    entry.addView(text(item.optString("title"), 14, true, white))
                    entry.addView(text(item.optString("preview"), 13, false, muted))
                    addView(entry, matchWrap())
                    space(8)
                }
            }
            actionButton("Refresh previews", false) { render() }
            space(6)
            actionButton("Delete all saved previews", false) {
                LocalEventStore.clear(this@MainActivity)
                render()
            }
        }
        space(14)
        card {
            addView(text("EXTERNAL DESTINATIONS", 11, true, muted))
            space(8)
            val telegramReady = !SecureSettings.get(this@MainActivity, "telegram_bot_token").isNullOrBlank() &&
                !SecureSettings.get(this@MainActivity, "telegram_chat_id").isNullOrBlank()
            val webhookReady = !SecureSettings.get(this@MainActivity, "custom_webhook_url").isNullOrBlank()
            addView(text("Telegram: " + if (telegramReady) "Configured" else "Not configured", 14, true, white))
            addView(text("HTTPS webhook: " + if (webhookReady) "Configured" else "Not configured", 14, true, white))
            space(6)
            addView(text("Only event metadata is sent to the dashboard/webhook. Telegram may receive a locally detected incoming amount marked NOT VERIFIED; raw notification text is never forwarded.", 12, false, muted))
            space(12)
            actionButton("Configure Telegram and HTTPS", true) { configureDestinations() }
            space(7)
            actionButton("Clear external destinations", false) {
                SecureSettings.put(this@MainActivity, "telegram_bot_token", "")
                SecureSettings.put(this@MainActivity, "telegram_chat_id", "")
                SecureSettings.put(this@MainActivity, "custom_webhook_url", "")
                SecureSettings.put(this@MainActivity, "custom_webhook_secret", "")
                render()
            }
        }
        space(14)
        root.addView(text("PRIVACY FIRST", 11, true, cyan))
        space(5)
        root.addView(text("Only apps you select are monitored. Preview text is redacted and encrypted on this device; only app package, event ID, device ID and timestamp are forwarded. Raw message text, account details, UTRs and payment status are never uploaded. A detected incoming amount may be sent to Telegram only, marked NOT VERIFIED. Redaction is best-effort. Use only on a device and apps you are authorized to manage.", 12, false, muted))
        space(12)
        root.addView(text("UPI Gateway • SMS & Notification Forwarder • v1.7.0", 11, false, muted).apply { gravity = Gravity.CENTER })
    }



    private fun sendTestEventToWebsite() {
        val token = SecureSettings.get(this, "gateway_device_token")
        if (token.isNullOrBlank()) {
            Toast.makeText(this, "Connect your UPI Gateway device token first.", Toast.LENGTH_LONG).show()
            return
        }
        Toast.makeText(this, "Testing UPI Gateway connection…", Toast.LENGTH_SHORT).show()
        Executors.newSingleThreadExecutor().execute {
            var message = "Connection test accepted by UPI Gateway."
            try {
                val connection = (URL(BuildConfig.API_BASE_URL.trimEnd('/') + "/api/macrodroid/notification").openConnection() as HttpURLConnection)
                try {
                    connection.requestMethod = "POST"
                    connection.connectTimeout = 12000
                    connection.readTimeout = 12000
                    connection.doOutput = true
                    connection.setRequestProperty("Authorization", "Bearer " + token)
                    connection.setRequestProperty("Content-Type", "application/json")
                    val payload = JSONObject()
                        .put("source", "test")
                        .put("test", true)
                        .put("app", "UPI Gateway SMS & Notification Forwarder")
                        .put("message", "Android device connection test")
                    connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
                    val status = connection.responseCode
                    val stream = if (status in 200..299) connection.inputStream else connection.errorStream
                    val json = JSONObject(stream?.bufferedReader()?.use { it.readText() } ?: "{}")
                    if (status !in 200..299 || !json.optBoolean("accepted")) {
                        message = json.optString("error", "Connection failed (HTTP $status). Check the device token.")
                    }
                } finally { connection.disconnect() }
            } catch (error: Exception) {
                message = error.message ?: "Could not reach UPI Gateway. Check your internet connection."
            }
            runOnUiThread { Toast.makeText(this, message, Toast.LENGTH_LONG).show() }
        }
    }

    private fun sendTestNotification() {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(
                arrayOf(android.Manifest.permission.POST_NOTIFICATIONS),
                REQUEST_POST_NOTIFICATIONS
            )
            return
        }
        postTestNotification()
    }

    private fun postTestNotification() {
        val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                TEST_NOTIFICATION_CHANNEL,
                "Forwarder test alerts",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "Local test notifications created by the SMS & Notification Forwarder"
            }
            manager.createNotificationChannel(channel)
        }
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, TEST_NOTIFICATION_CHANNEL)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
        val notification = builder
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("SMS Forwarder test")
            .setContentText("Test notification sent successfully. This is not a payment.")
            .setStyle(Notification.BigTextStyle().bigText(
                "Your Android notification display is working. This sample alert is local to this phone and is not proof of a payment."
            ))
            .setCategory(Notification.CATEGORY_STATUS)
            .setAutoCancel(true)
            .setWhen(System.currentTimeMillis())
            .build()
        manager.notify(TEST_NOTIFICATION_ID, notification)
        Toast.makeText(this, "Test notification posted. Check your notification shade.", Toast.LENGTH_LONG).show()
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQUEST_POST_NOTIFICATIONS) {
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
                postTestNotification()
            } else {
                Toast.makeText(this, "Allow notifications in Android settings to send the test alert.", Toast.LENGTH_LONG).show()
            }
        }
    }

    private fun configureDestinations() {
        val form = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(8), dp(20), 0)
        }
        fun field(hintText: String, secret: Boolean = false): EditText = EditText(this).apply {
            hint = hintText
            setSingleLine(true)
            inputType = if (secret) InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD else InputType.TYPE_CLASS_TEXT
        }
        val botToken = field("Telegram bot token (optional)", true)
        val chatId = field("Telegram group or chat ID (optional)")
        val webhook = field("HTTPS webhook URL (optional)")
        val webhookSecret = field("Webhook bearer secret (optional)", true)
        botToken.setText(SecureSettings.get(this, "telegram_bot_token").orEmpty())
        chatId.setText(SecureSettings.get(this, "telegram_chat_id").orEmpty())
        webhook.setText(SecureSettings.get(this, "custom_webhook_url").orEmpty())
        webhookSecret.setText(SecureSettings.get(this, "custom_webhook_secret").orEmpty())
        listOf(botToken, chatId, webhook, webhookSecret).forEach { form.addView(it, matchWrap()) }
        AlertDialog.Builder(this)
            .setTitle("External forwarding")
            .setMessage("Telegram uses your bot token and group/chat ID. The HTTPS endpoint must accept a JSON POST. Only metadata is sent to the dashboard/webhook. Telegram may additionally receive a locally detected incoming amount marked NOT VERIFIED; raw message text, OTPs, passwords and UTRs are never sent. Use destinations you own or are authorized to configure.")
            .setView(form)
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Save securely") { _, _ ->
                val token = botToken.text.toString().trim()
                val chat = chatId.text.toString().trim()
                val endpoint = webhook.text.toString().trim()
                val secret = webhookSecret.text.toString()
                if ((token.isBlank()) != chat.isBlank()) {
                    Toast.makeText(this, "Enter both Telegram token and chat ID, or leave both empty.", Toast.LENGTH_LONG).show()
                    return@setPositiveButton
                }
                if (endpoint.isNotBlank() && !endpoint.startsWith("https://", true)) {
                    Toast.makeText(this, "Webhook must use HTTPS.", Toast.LENGTH_LONG).show()
                    return@setPositiveButton
                }
                SecureSettings.put(this, "telegram_bot_token", token)
                SecureSettings.put(this, "telegram_chat_id", chat)
                SecureSettings.put(this, "custom_webhook_url", endpoint)
                SecureSettings.put(this, "custom_webhook_secret", secret)
                render()
            }
            .show()
    }

    private fun openSmsComposer() {
        val form = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(8), dp(20), 0)
        }
        val recipient = EditText(this).apply {
            hint = "Recipient phone number"
            inputType = InputType.TYPE_CLASS_PHONE
            setSingleLine(true)
        }
        val message = EditText(this).apply {
            hint = "Write your message"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            minLines = 4
            gravity = Gravity.TOP
        }
        form.addView(recipient, matchWrap())
        form.addView(message, matchWrap())
        AlertDialog.Builder(this)
            .setTitle("Compose SMS")
            .setMessage("You control the recipient and message. Nothing is sent until you review and tap Send in your SMS app.")
            .setView(form)
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Review in SMS app") { _, _ ->
                val number = recipient.text.toString().trim()
                val body = message.text.toString().trim()
                if (number.isBlank() || body.isBlank()) {
                    Toast.makeText(this, "Enter a recipient and message first.", Toast.LENGTH_LONG).show()
                } else {
                    val intent = Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:${Uri.encode(number)}"))
                        .putExtra("sms_body", body)
                    try {
                        startActivity(intent)
                    } catch (_: Exception) {
                        Toast.makeText(this, "No SMS app is available on this device.", Toast.LENGTH_LONG).show()
                    }
                }
            }
            .show()
    }

    private fun configureGatewayToken() {
        val field = EditText(this).apply {
            hint = "Paste your newly generated device token"
            setSingleLine(true)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            setText(SecureSettings.get(this@MainActivity, "gateway_device_token").orEmpty())
        }
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(8), dp(20), 0)
            addView(field, matchWrap())
        }
        AlertDialog.Builder(this)
            .setTitle("Connect to UPI Gateway")
            .setMessage("Generate a fresh MacroDroid connection token in your signed-in dashboard, then paste it here. The token is stored encrypted using Android Keystore. Never share it with anyone.")
            .setView(container)
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Save and test") { _, _ ->
                val token = field.text.toString().trim()
                if (!token.startsWith("md_") || token.length !in 40..200) {
                    Toast.makeText(this, "That token format does not look valid. Generate a fresh device token in the dashboard.", Toast.LENGTH_LONG).show()
                    return@setPositiveButton
                }
                SecureSettings.put(this, "gateway_device_token", token)
                render()
                sendTestEventToWebsite()
            }
            .show()
    }

    private fun showAppChooser() {
        val apps = getLaunchableApps()
        if (apps.isEmpty()) {
            AlertDialog.Builder(this).setTitle("No apps found")
                .setMessage("No launchable apps were found on this device.")
                .setPositiveButton("OK", null).show()
            return
        }
        val labels = apps.map { "${it.first}\n${it.second}" }.toTypedArray()
        val checked = BooleanArray(apps.size) { i -> prefs.getBoolean("selected_" + apps[i].second, false) }
        AlertDialog.Builder(this)
            .setTitle("Choose apps to monitor")
            .setMultiChoiceItems(labels, checked) { _, which, isChecked -> checked[which] = isChecked }
            .setNeutralButton("Select none") { _, _ ->
                apps.forEach { prefs.edit().putBoolean("selected_" + it.second, false).apply() }
                render()
            }
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Save selection") { _, _ ->
                apps.forEachIndexed { i, app ->
                    prefs.edit().putBoolean("selected_" + app.second, checked[i]).apply()
                }
                render()
            }
            .show()
    }

    private fun getLaunchableApps(): List<Pair<String, String>> {
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        return packageManager.queryIntentActivities(intent, PackageManager.MATCH_ALL).mapNotNull {
            val info = it.activityInfo?.applicationInfo ?: return@mapNotNull null
            val packageName = info.packageName
            if (packageName == applicationContext.packageName) null
            else packageManager.getApplicationLabel(info).toString() to packageName
        }.distinctBy { it.second }.sortedBy { it.first.lowercase() }
    }

    private fun hasNotificationAccess(): Boolean {
        val enabled = Settings.Secure.getString(contentResolver, "enabled_notification_listeners") ?: return false
        return enabled.split(":").any {
            ComponentName.unflattenFromString(it) == ComponentName(this, NotificationCaptureService::class.java)
        }
    }

    private fun card(content: LinearLayout.() -> Unit) {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(17), dp(17), dp(17), dp(17))
            background = rounded(panel, 20)
        }
        targetContainer = box
        box.content()
        root.addView(box, matchWrap())
        targetContainer = root
    }

    private fun actionButton(label: String, primary: Boolean, action: () -> Unit) {
        val button = Button(this).apply {
            text = label
            textSize = 14f
            isAllCaps = false
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(if (primary) Color.WHITE else cyan)
            background = rounded(if (primary) Color.rgb(35, 117, 210) else Color.rgb(29, 43, 70), 14)
            minHeight = dp(50)
            setPadding(dp(14), dp(8), dp(14), dp(8))
            stateListAnimator = null
            setOnClickListener { action() }
        }
        (targetContainer ?: root).addView(button, matchWrap())
    }

    private fun text(value: String, size: Int, bold: Boolean, color: Int): TextView =
        TextView(this).apply {
            text = value
            textSize = size.toFloat()
            setTextColor(color)
            if (bold) typeface = Typeface.DEFAULT_BOLD
            setLineSpacing(dp(2).toFloat(), 1f)
        }

    private fun space(height: Int) {
        (targetContainer ?: root).addView(View(this), LinearLayout.LayoutParams(1, dp(height)))
    }

    private fun rounded(color: Int, radius: Int) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(radius).toFloat()
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    private fun matchWrap() = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
    )
}
