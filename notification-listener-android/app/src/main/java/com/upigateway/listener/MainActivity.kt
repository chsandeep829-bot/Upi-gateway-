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

        if (prefs.getString("device_token", null).isNullOrBlank()) {
            card {
                addView(text("CONNECT TO UPI GATEWAY", 11, true, cyan))
                space(8)
                val pendingCode = prefs.getString("pending_pair_code", null)
                if (pendingCode.isNullOrBlank()) {
                    addView(text("Generate a one-time 8-digit code on this Android device, then enter it in your signed-in UPI Gateway dashboard.", 14, false, muted))
                    space(12)
                    actionButton("Generate 8-digit connection code", true) { createDevicePairingCode() }
                } else {
                    addView(text("Your one-time connection code", 13, true, muted))
                    space(6)
                    addView(text(pendingCode, 34, true, white))
                    space(8)
                    addView(text("Enter this code in Dashboard → Connect App. It expires in 5 minutes and can be used once.", 13, false, muted))
                    space(12)
                    actionButton("Check connection", true) { checkDevicePairingStatus() }
                    space(7)
                    actionButton("Generate a new code", false) { createDevicePairingCode() }
                }
            }
        } else {
            card {
                addView(text("GATEWAY CONNECTION", 11, true, cyan))
                space(8)
                addView(text("Connected successfully", 18, true, white))
                space(5)
                addView(text("This device is paired. Event metadata syncs to your dashboard. A narrowly detected incoming amount may be sent to your configured Telegram destination as unverified.", 13, false, muted))
                space(10)
                actionButton("Disconnect from gateway", false) { disconnectGateway() }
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
            if (!prefs.getString("device_token", null).isNullOrBlank()) {
                space(8)
                actionButton("Send test to website", true) { sendTestEventToWebsite() }
                space(5)
                addView(text("Sends a clearly labelled TEST_NOTIFICATION event to your paired UroRelay dashboard. It is never a payment.", 12, false, muted))
            } else {
                space(5)
                addView(text("The local test alert stays on this phone. Pair with UroRelay to enable the website delivery test.", 12, false, muted))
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
        val token = prefs.getString("device_token", null)
        if (token.isNullOrBlank()) {
            Toast.makeText(this, "Connect this device to UroRelay first.", Toast.LENGTH_LONG).show()
            return
        }
        Toast.makeText(this, "Sending test event to UroRelay…", Toast.LENGTH_SHORT).show()
        Executors.newSingleThreadExecutor().execute {
            var message = "Test event sent to UroRelay. Refresh Operations → Android notification events."
            var success = false
            try {
                val connection = (URL(BuildConfig.API_BASE_URL.trimEnd('/') + "/api/notification/test").openConnection() as HttpURLConnection)
                try {
                    connection.requestMethod = "POST"
                    connection.connectTimeout = 12000
                    connection.readTimeout = 12000
                    connection.doOutput = true
                    connection.setRequestProperty("Authorization", "Device " + token)
                    connection.setRequestProperty("Content-Type", "application/json")
                    connection.outputStream.use { it.write("{}".toByteArray(Charsets.UTF_8)) }
                    val status = connection.responseCode
                    val stream = if (status in 200..299) connection.inputStream else connection.errorStream
                    val json = JSONObject(stream?.bufferedReader()?.use { it.readText() } ?: "{}")
                    success = status in 200..299 && json.optBoolean("accepted") && json.optBoolean("isTest")
                    if (!success) message = json.optString("error", "UroRelay did not accept the test event. Check the connection and try again.")
                } finally { connection.disconnect() }
            } catch (error: Exception) {
                message = error.message ?: "Could not reach UroRelay. Check your internet connection."
            }
            runOnUiThread {
                Toast.makeText(this, message, Toast.LENGTH_LONG).show()
            }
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

    private fun createDevicePairingCode() {
        val random = SecureRandom()
        val code = String.format("%08d", random.nextInt(100_000_000))
        val deviceId = prefs.getString("device_id", null) ?: UUID.randomUUID().toString()
        val tokenBytes = ByteArray(32).also { random.nextBytes(it) }
        val deviceToken = Base64.getUrlEncoder().withoutPadding().encodeToString(tokenBytes)
        prefs.edit().putString("device_id", deviceId).putString("pending_pair_code", code)
            .putString("pending_device_token", deviceToken).apply()
        Toast.makeText(this, "Registering your one-time code…", Toast.LENGTH_SHORT).show()
        Executors.newSingleThreadExecutor().execute {
            var failure: String? = null
            try {
                val connection = URL(BuildConfig.API_BASE_URL.trimEnd('/') + "/api/notification/pair").openConnection() as HttpURLConnection
                try {
                    connection.requestMethod = "POST"
                    connection.connectTimeout = 12000
                    connection.readTimeout = 12000
                    connection.doOutput = true
                    connection.setRequestProperty("Content-Type", "application/json")
                    val payload = JSONObject().put("action", "device_create").put("code", code)
                        .put("deviceId", deviceId).put("deviceToken", deviceToken)
                    connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
                    val stream = if (connection.responseCode in 200..299) connection.inputStream else connection.errorStream
                    val json = JSONObject(stream?.bufferedReader()?.use { it.readText() } ?: "{}")
                    if (connection.responseCode !in 200..299 || !json.optBoolean("created")) failure = json.optString("error", "Could not register the pairing code.")
                } finally { connection.disconnect() }
            } catch (error: Exception) { failure = error.message ?: "Could not connect to the gateway." }
            runOnUiThread {
                if (failure != null) {
                    prefs.edit().remove("pending_pair_code").remove("pending_device_token").apply()
                    Toast.makeText(this, failure, Toast.LENGTH_LONG).show()
                }
                render()
            }
        }
    }

    private fun checkDevicePairingStatus() {
        val code = prefs.getString("pending_pair_code", null) ?: return
        val deviceId = prefs.getString("device_id", null) ?: return
        Toast.makeText(this, "Checking connection…", Toast.LENGTH_SHORT).show()
        Executors.newSingleThreadExecutor().execute {
            var claimed = false
            var failure: String? = null
            try {
                val connection = URL(BuildConfig.API_BASE_URL.trimEnd('/') + "/api/notification/pair").openConnection() as HttpURLConnection
                try {
                    connection.requestMethod = "POST"
                    connection.connectTimeout = 12000
                    connection.readTimeout = 12000
                    connection.doOutput = true
                    connection.setRequestProperty("Content-Type", "application/json")
                    val payload = JSONObject().put("action", "device_status").put("code", code).put("deviceId", deviceId)
                    connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
                    val stream = if (connection.responseCode in 200..299) connection.inputStream else connection.errorStream
                    val json = JSONObject(stream?.bufferedReader()?.use { it.readText() } ?: "{}")
                    claimed = connection.responseCode in 200..299 && json.optBoolean("claimed")
                    if (connection.responseCode !in 200..299) failure = json.optString("error", "Could not check pairing status.")
                } finally { connection.disconnect() }
            } catch (error: Exception) { failure = error.message ?: "Could not connect to the gateway." }
            runOnUiThread {
                if (claimed) {
                    val token = prefs.getString("pending_device_token", null)
                    if (!token.isNullOrBlank()) {
                        prefs.edit().putString("device_token", token).remove("pending_device_token")
                            .remove("pending_pair_code").apply()
                        syncSelectedApps()
                        Toast.makeText(this, "Device connected successfully.", Toast.LENGTH_LONG).show()
                    }
                } else Toast.makeText(this, failure ?: "Not connected yet. Enter the code in your dashboard, then check again.", Toast.LENGTH_LONG).show()
                render()
            }
        }
    }

    private fun disconnectGateway() {
        val token = prefs.getString("device_token", null)
        Executors.newSingleThreadExecutor().execute {
            try {
                if (!token.isNullOrBlank()) {
                    val connection = (URL(BuildConfig.API_BASE_URL.trimEnd('/') + "/api/notification/pair").openConnection() as HttpURLConnection)
                    try {
                        connection.requestMethod = "POST"
                        connection.connectTimeout = 10000
                        connection.readTimeout = 10000
                        connection.doOutput = true
                        connection.setRequestProperty("Authorization", "Device " + token)
                        connection.setRequestProperty("Content-Type", "application/json")
                        connection.outputStream.use { it.write(JSONObject().put("action", "revoke").toString().toByteArray(Charsets.UTF_8)) }
                        connection.responseCode
                    } finally { connection.disconnect() }
                }
            } catch (error: Exception) {
                android.util.Log.w("GatewayPairing", "Remote device revocation could not be confirmed", error)
            }
            runOnUiThread {
                prefs.edit().remove("device_token").remove("device_id").apply()
                render()
            }
        }
    }

    private fun syncSelectedApps() {
        val token = prefs.getString("device_token", null) ?: return
        val deviceId = prefs.getString("device_id", null) ?: return
        val selected = getLaunchableApps().filter { prefs.getBoolean("selected_" + it.second, false) }.map { it.second }
        Executors.newSingleThreadExecutor().execute {
            try {
                val payload = JSONObject()
                    .put("deviceId", deviceId)
                    .put("upiPackages", JSONArray(selected))
                    .put("providerPackages", JSONArray())
                val connection = (URL(BuildConfig.API_BASE_URL.trimEnd('/') + "/api/notification/sources").openConnection() as HttpURLConnection)
                try {
                    connection.requestMethod = "PUT"
                    connection.connectTimeout = 12000
                    connection.readTimeout = 12000
                    connection.doOutput = true
                    connection.setRequestProperty("Authorization", "Device " + token)
                    connection.setRequestProperty("Content-Type", "application/json")
                    connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
                    if (connection.responseCode !in 200..299) {
                        val detail = connection.errorStream?.bufferedReader()?.use { it.readText() }.orEmpty()
                        android.util.Log.w("GatewayPairing", "Could not sync app selection: HTTP " + connection.responseCode + " " + detail)
                    }
                } finally { connection.disconnect() }
            } catch (error: Exception) {
                android.util.Log.w("GatewayPairing", "Could not sync selected apps", error)
            }
        }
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
                syncSelectedApps()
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
