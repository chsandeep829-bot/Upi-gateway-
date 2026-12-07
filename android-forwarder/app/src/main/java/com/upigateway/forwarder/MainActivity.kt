package com.upigateway.forwarder

import android.app.Activity
import android.app.AlertDialog
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.*
import org.json.JSONArray
import org.json.JSONObject

class MainActivity : Activity() {
    private val knownProviders = linkedMapOf(
        "com.phonepe.app" to "PhonePe",
        "com.google.android.apps.nbu.paisa.user" to "Google Pay",
        "net.one97.paytm" to "Paytm",
        "in.org.npci.upiapp" to "BHIM"
    )
    private val installedApps = linkedMapOf<String, String>()
    private lateinit var token: EditText
    private lateinit var selectedAppsSummary: TextView
    private val selectedPackages = linkedSetOf<String>()
    private lateinit var status: TextView
    private lateinit var activitySummary: TextView

    private val bg = Color.rgb(7, 12, 22)
    private val surface = Color.rgb(16, 26, 42)
    private val surfaceAlt = Color.rgb(22, 35, 54)
    private val blue = Color.rgb(59, 130, 246)
    private val green = Color.rgb(34, 197, 94)
    private val white = Color.rgb(241, 245, 249)
    private val muted = Color.rgb(151, 166, 187)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = bg
        window.navigationBarColor = bg
        if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false

        val config = SecureConfig.load(this)
        val fixedEndpoint = SecureConfig.SERVER_BASE_URL + "/api/macrodroid/notification"
        if (config.optString("endpoint") != fixedEndpoint) {
            config.put("endpoint", fixedEndpoint)
            SecureConfig.save(this, config)
        }
        loadInstalledApps()
        val selected = config.optJSONArray("providers") ?: JSONArray()
        selectedPackages.clear()
        for (i in 0 until selected.length()) selectedPackages.add(selected.optString(i))
        val scroll = ScrollView(this).apply {
            setBackgroundColor(bg)
            clipToPadding = false
            isFillViewport = true
        }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(32))
        }
        scroll.addView(root)
        var refreshStartY = 0f
        scroll.setOnTouchListener { _, event ->
            when (event.actionMasked) {
                android.view.MotionEvent.ACTION_DOWN -> {
                    refreshStartY = event.y
                    false
                }
                android.view.MotionEvent.ACTION_UP -> {
                    if (scroll.scrollY == 0 && event.y - refreshStartY > dp(100)) refreshDashboard()
                    false
                }
                else -> false
            }
        }

        val hero = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(4), 0, dp(18))
        }
        val logo = ImageView(this).apply {
            setImageResource(R.drawable.ic_gateway_logo)
            background = rounded(blue, 20)
            setPadding(dp(11), dp(11), dp(11), dp(11))
        }
        hero.addView(logo, LinearLayout.LayoutParams(dp(58), dp(58)))
        val brand = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), 0, 0, 0)
        }
        brand.addView(label("UPI TRANSACTION FORWARDER", 15f, white, true))
        brand.addView(label("ANDROID APP  •  SECURE FORWARDING", 9f, muted, true).apply {
            letterSpacing = 0.12f
            setPadding(0, dp(4), 0, 0)
        })
        hero.addView(brand)
        root.addView(hero)

        val welcome = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = rounded(surface, 22)
            setPadding(dp(18), dp(19), dp(18), dp(19))
        }
        welcome.addView(label("Your UPI activity.\nConnected securely.", 25f, white, true))
        welcome.addView(label(
            "Runs in the background to capture incoming payment notification details from your selected UPI apps.",
            13f, muted, false
        ).apply { setPadding(0, dp(9), 0, dp(13)) })
        val pill = TextView(this).apply {
            text = "●  DEVICE CONNECTION"
            textSize = 10f
            setTextColor(green)
            letterSpacing = 0.08f
            typeface = Typeface.DEFAULT_BOLD
            background = rounded(Color.rgb(19, 55, 47), 30)
            setPadding(dp(11), dp(7), dp(11), dp(7))
        }
        welcome.addView(pill, LinearLayout.LayoutParams(-2, -2))
        root.addView(welcome)

        sectionTitle(root, "MONITORING", "Choose installed apps to monitor")
        val appCard = card(root)
        selectedAppsSummary = label("", 13f, white, true)
        appCard.addView(selectedAppsSummary, matchWrap())
        actionButton(appCard, "Select apps", "Choose UPI or payment apps installed on this phone", blue) {
            showProviderPicker()
        }
        refreshSelectedApps()

        sectionTitle(root, "GATEWAY CONNECTION", "Link your merchant device")
        val connection = card(root)
        val isConnected = config.optBoolean("connected", false) && config.optString("deviceToken").length >= 40
        if (isConnected) {
            connection.addView(label("●  CONNECTED", 16f, green, true))
            connection.addView(label("This device is linked to your UPI Gateway. The token is stored encrypted.", 12f, muted, false)
                .apply { setPadding(0, dp(6), 0, dp(10)) })
            primaryButton(connection, "Disconnect", Color.rgb(239, 68, 68)) {
                val pa = config.optJSONArray("providers") ?: JSONArray()
                SecureConfig.save(this, JSONObject().put("endpoint", config.optString("endpoint"))
                    .put("deviceToken", "").put("connected", false).put("providers", pa))
                recreate()
            }
        } else {
            connection.addView(label("Gateway server: configured automatically", 12f, green, true).apply {
                setPadding(0, dp(4), 0, dp(10))
            }, matchWrap())
            addFieldLabel(connection, "Device secret key")
            token = editField(config.optString("deviceToken"), "Paste your device token").apply {
                inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD
            }
            connection.addView(token, matchWrap())
            connection.addView(label(
                "Paste the device secret generated in UPI Gateway → Connect Merchant. The app checks it against your server and database. Do not paste your Turso database auth token here.",
                11f, muted, false
            ).apply { setPadding(0, dp(9), 0, dp(2)) })
            primaryButton(connection, "Connect", green) { connectGateway() }
        }


        sectionTitle(root, "PERMISSIONS", "Enable Android access")
        val permissions = card(root)
        actionButton(permissions, "Grant notification access", "Allow UPI notifications to be received", blue) {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }
        actionButton(permissions, "Grant Accessibility permission", "Navigate visible History and inspect a recent matching transaction after you open a review alert", blue) {
            AlertDialog.Builder(this)
                .setTitle("Allow transaction-screen monitoring?")
                .setMessage("Accessibility lets UPI Gateway Companion inspect visible text in the UPI apps you selected, such as transaction amount, date/time and UTR/reference. It does not read password/OTP/UPI PIN fields, capture keystrokes, take screenshots or press payment controls. Matching transaction text is sent to your configured UPI Gateway over HTTPS. You can turn this permission off at any time in Android Settings. Continue to Accessibility Settings?")
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Continue") { _, _ -> startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
                .show()
        }
        actionButton(permissions, "Open transaction history", "Manual diagnostic: opens a selected app and starts a short visible history-review session", green) { openSelectedProvider() }
        actionButton(permissions, "Test connection / Send test message", "Send a real test event to the gateway and verify server receipt", blue) { sendTestMessage() }
        status = label("", 12f, white, false).apply { setPadding(0, dp(13), 0, 0) }
        permissions.addView(status, matchWrap())

        sectionTitle(root, "MESSAGE ACTIVITY", "Received and forwarded messages")
        val activityCard = card(root)
        activitySummary = label("", 14f, white, true)
        activityCard.addView(activitySummary)
        refreshActivitySummary()
        actionButton(activityCard, "View received messages", "Messages detected from selected apps", blue) { showActivityLog("received") }
        actionButton(activityCard, "View forwarded messages", "Messages successfully accepted by the gateway", green) { showActivityLog("forwarded") }
        actionButton(activityCard, "View error logs", "Open this only when you want to inspect failures", Color.rgb(239, 68, 68)) { showActivityLog("error") }

        sectionTitle(root, "PRIVACY & SECURITY", "Designed to keep credentials protected")
        val security = card(root)
        security.addView(label("ENCRYPTED ON THIS DEVICE", 12f, green, true))
        security.addView(label(
            "Your gateway device token is encrypted with Android Keystore. Turso and Backblaze credentials stay on the server. OTPs, passwords and UPI PIN fields are excluded.",
            12f, muted, false
        ).apply { setPadding(0, dp(7), 0, dp(12)) })
        security.addView(label(
            "When an incoming notification lacks a UTR, the app attempts the original notification action automatically. If Android blocks that background launch, a review notification is provided as fallback. Accessibility reads visible transaction-detail text and only navigates to History when the current page is not already a transaction detail page. The service never reads hidden screens, OTPs, passwords or UPI PINs, and never initiates or approves payments. Notifications and visible screen text are not independent bank-confirmed settlement proof.",
            11f, muted, false
        ))

        root.addView(label("UPI GATEWAY  •  SECURE DEVICE COMPANION", 10f, muted, true).apply {
            gravity = Gravity.CENTER
            letterSpacing = 0.08f
            setPadding(0, dp(24), 0, 0)
        })

        setContentView(scroll)
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), 71)
        refreshStatus()
        handleHistoryReviewIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleHistoryReviewIntent(intent)
    }

    private fun handleHistoryReviewIntent(source: Intent?) {
        if (source?.action != "com.upigateway.forwarder.REVIEW_TRANSACTION") return
        val pkg = source.getStringExtra("review_package").orEmpty()
        val amount = source.getStringExtra("review_amount").orEmpty()
        val orderId = source.getStringExtra("review_order_id").orEmpty()
        source.action = null
        if (pkg.isBlank() || !selectedPackages.contains(pkg)) {
            toast("This payment app is no longer selected. Select it in Monitoring first.")
            return
        }
        startHistoryReview(pkg, amount, orderId)
    }

    private fun startHistoryReview(pkg: String, amount: String, orderId: String) {
        val launch = packageManager.getLaunchIntentForPackage(pkg)
        if (launch == null) {
            toast("Selected UPI app is not installed.")
            return
        }
        val now = System.currentTimeMillis()
        getSharedPreferences("upi_history_navigation", MODE_PRIVATE).edit()
            .putString("review_package", pkg)
            .putLong("review_until", now + 10 * 60 * 1000L)
            .putString("pending_package", pkg)
            .putLong("requested_at", now)
            .putString("pending_order_id", orderId)
            .putString("pending_amount", amount)
            .remove("detail_opened_amount")
            .apply()
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        startActivity(launch)
        toast("Opening " + appName(pkg) + ". Accessibility will look for History and recent transaction details.")
    }

    override fun onResume() {
        super.onResume()
        if (::status.isInitialized) refreshDashboard()
    }

    private fun refreshDashboard() {
        refreshStatus()
        if (::selectedAppsSummary.isInitialized) refreshSelectedApps()
        refreshActivitySummary()
        toast("Dashboard refreshed")
    }

    private fun refreshActivitySummary() {
        if (!::activitySummary.isInitialized) return
        val receivedCount = ForwarderLog.items(this, "received").size
        val forwardedCount = ForwarderLog.items(this, "forwarded").size
        activitySummary.text = "Received: $receivedCount    •    Forwarded: $forwardedCount"
    }

    private fun loadInstalledApps() {
        installedApps.clear()
        val launcher = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        packageManager.queryIntentActivities(launcher, 0).forEach { info ->
            val pkg = info.activityInfo.packageName
            val name = info.loadLabel(packageManager)?.toString()?.trim().orEmpty()
            if (pkg != packageName && name.isNotBlank()) installedApps[pkg] = name
        }
    }

    private fun appName(pkg: String): String = knownProviders[pkg] ?: installedApps[pkg] ?: pkg

    private fun refreshSelectedApps() {
        val names = selectedPackages.map { appName(it) }
        selectedAppsSummary.text = if (names.isEmpty()) "No apps selected" else "Selected (${names.size}): " + names.joinToString(", ")
    }

    private fun showProviderPicker() {
        val packageNames = installedApps.keys.sortedBy { installedApps[it]?.lowercase() }
        if (packageNames.isEmpty()) { toast("No launchable apps found on this phone"); return }
        val names = packageNames.map { installedApps[it] ?: it }.toTypedArray()
        val original = selectedPackages.toSet()
        val checked = BooleanArray(packageNames.size) { selectedPackages.contains(packageNames[it]) }
        AlertDialog.Builder(this).setTitle("Select UPI apps")
            .setMultiChoiceItems(names, checked) { _, which, isChecked ->
                if (isChecked) selectedPackages.add(packageNames[which]) else selectedPackages.remove(packageNames[which])
            }.setNegativeButton("Cancel") { _, _ -> selectedPackages.clear(); selectedPackages.addAll(original); refreshSelectedApps() }
            .setPositiveButton("Done") { _, _ ->
                refreshSelectedApps()
                val pa = JSONArray()
                selectedPackages.forEach { pa.put(it) }
                val current = SecureConfig.load(this)
                SecureConfig.save(this, JSONObject().put("endpoint", current.optString("endpoint"))
                    .put("deviceToken", current.optString("deviceToken"))
                    .put("connected", current.optBoolean("connected", false)).put("providers", pa))
            }.show()
    }

    private fun openSelectedProvider() {
        val available = selectedPackages.filter { packageManager.getLaunchIntentForPackage(it) != null }
        if (available.isEmpty()) { toast("Select and install a UPI app first"); return }
        val labels = available.map { appName(it) }.toTypedArray()
        AlertDialog.Builder(this).setTitle("Open UPI app").setItems(labels) { _, which ->
            val pkg = available[which]
            val launch = packageManager.getLaunchIntentForPackage(pkg)
            if (launch == null) { toast("UPI app is not installed"); return@setItems }
            startHistoryReview(pkg, "", "")
        }.show()
    }

    private fun eventsEndpoint(value: String): String {
        val base = value.trim().trimEnd('/')
        return when {
            base.endsWith("/api/macrodroid/notification") -> base.removeSuffix("/api/macrodroid/notification") + "/api/macrodroid/events"
            base.endsWith("/api/macrodroid/events") -> base
            else -> base + "/api/macrodroid/events"
        }
    }

    private fun notificationEndpoint(value: String): String {
        val base = value.trim().trimEnd('/')
        return when {
            base.endsWith("/api/macrodroid/notification") -> base
            base.endsWith("/api/macrodroid/events") -> base.removeSuffix("/api/macrodroid/events") + "/api/macrodroid/notification"
            else -> base + "/api/macrodroid/notification"
        }
    }

    private fun testPayload() = JSONObject()
        .put("source", "google_pay")
        .put("app", "UPI Transaction Forwarder")
        .put("sender", packageName)
        .put("title", "Connection test")
        .put("message", "Test message from UPI Transaction Forwarder. Connectivity test only; not a payment notification.")
        .put("received_at", java.time.Instant.now().toString())
        .put("event_type", "forwarder_test")

    private fun connectGateway() {
        val url = SecureConfig.SERVER_BASE_URL + "/api/macrodroid/notification"
        val deviceToken = token.text.toString().trim()
        if (deviceToken.length !in 40..200) { toast("Enter a valid device token from Connect Merchant"); return }
        val pa = JSONArray()
        selectedPackages.forEach { pa.put(it) }
        if (pa.length() == 0) { toast("Select at least one installed app first"); return }
        toast("Verifying device and sending a live test event…")
        Thread {
            val check = GatewayForwarder.postDetailed(
                SecureConfig.SERVER_BASE_URL + "/api/macrodroid/connection-check",
                deviceToken,
                JSONObject().put("app", "UPI Transaction Forwarder").put("check", "database")
            )
            if (!check.ok) {
                ForwarderLog.add(this, "error", "Connection test", "Credential/database check failed. HTTP " + check.statusCode + ": " + check.response)
                runOnUiThread { toast("Connection failed (HTTP " + check.statusCode + "). Open error logs.") }
                return@Thread
            }
            val test = testPayload()
            ForwarderLog.add(this, "received", "Connection test", test.toString())
            val sent = GatewayForwarder.postDetailed(eventsEndpoint(url), deviceToken, test)
            ForwarderLog.add(this, if (sent.ok) "forwarded" else "error", "Connection test",
                "Live test event HTTP " + sent.statusCode + ": " + sent.response + "\nPayload: " + test)
            runOnUiThread {
                if (sent.ok) {
                    SecureConfig.save(this, JSONObject().put("endpoint", url).put("deviceToken", deviceToken)
                        .put("connected", true).put("providers", pa))
                    toast("Connected — test event received by server")
                    recreate()
                } else {
                    toast("Server test event failed (HTTP " + sent.statusCode + "). Open error logs.")
                }
            }
        }.start()
    }

    private fun sendTestMessage() {
        val config = SecureConfig.load(this)
        val url = config.optString("endpoint")
        val deviceToken = config.optString("deviceToken")
        if (!config.optBoolean("connected") || deviceToken.length < 40) {
            toast("Connect your gateway first"); return
        }
        toast("Sending test message…")
        toast("Sending a live test event to the gateway…")
        Thread {
            val payload = testPayload()
            ForwarderLog.add(this, "received", "Connection test", payload.toString())
            val result = GatewayForwarder.postDetailed(eventsEndpoint(url), deviceToken, payload)
            ForwarderLog.add(this, if (result.ok) "forwarded" else "error", "Connection test",
                "HTTP " + result.statusCode + ": " + result.response + "\nPayload: " + payload)
            runOnUiThread { toast(if (result.ok) "Server received the test event" else "Test failed (HTTP " + result.statusCode + "). Open View error logs.") }
        }.start()
    }

    private fun showActivityLog(type: String) {
        val entries = ForwarderLog.items(this, type)
        val content = if (entries.isEmpty()) "No " + type + " messages recorded yet." else entries.joinToString("\n\n") {
            it.optString("at") + "  •  " + it.optString("app") + "\n" + it.optString("detail")
        }
        AlertDialog.Builder(this).setTitle(type.replaceFirstChar { it.uppercase() } + " messages")
            .setMessage(content).setPositiveButton("Close", null).show()
    }

    private fun refreshStatus() {
        val notif = Settings.Secure.getString(contentResolver, "enabled_notification_listeners")?.contains(packageName) == true
        val component = ComponentName(this, UpiAccessibilityMonitor::class.java).flattenToString()
        val enabled = Settings.Secure.getString(contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES)
            ?.split(':')?.any { it.equals(component, true) } == true
        val post = Build.VERSION.SDK_INT < 33 ||
            checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        status.text = "Notification access     " + if (notif) "✓ Enabled" else "○ Not enabled"
        status.append("\nAccessibility              " + if (enabled) "✓ Enabled" else "○ Not enabled")
        status.append("\nReview alerts               " + if (post) "✓ Allowed" else "○ Not allowed")
    }

    private fun sectionTitle(root: LinearLayout, eyebrow: String, title: String) {
        root.addView(label(eyebrow, 10f, blue, true).apply {
            letterSpacing = 0.14f
            setPadding(dp(2), dp(24), 0, dp(5))
        })
        root.addView(label(title, 18f, white, true).apply { setPadding(dp(2), 0, 0, dp(11)) })
    }

    private fun card(root: LinearLayout): LinearLayout {
        val view = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = rounded(surface, 18)
            setPadding(dp(16), dp(14), dp(16), dp(14))
        }
        root.addView(view, matchWrap())
        return view
    }

    private fun addFieldLabel(parent: LinearLayout, text: String) {
        parent.addView(label(text, 12f, muted, true).apply { setPadding(0, dp(5), 0, dp(7)) })
    }

    private fun editField(value: String, hintText: String): EditText = EditText(this).apply {
        setText(value)
        hint = hintText
        textSize = 13f
        setTextColor(white)
        setHintTextColor(Color.rgb(105, 122, 146))
        setSingleLine(false)
        background = rounded(surfaceAlt, 12)
        setPadding(dp(13), dp(11), dp(13), dp(11))
    }

    private fun primaryButton(parent: LinearLayout, text: String, color: Int, action: () -> Unit) {
        val button = Button(this).apply {
            this.text = text
            textSize = 14f
            isAllCaps = false
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(Color.rgb(5, 18, 20))
            background = rounded(color, 13)
            setPadding(dp(14), dp(5), dp(14), dp(5))
            setOnClickListener { action() }
        }
        val lp = matchWrap().apply { topMargin = dp(15) }
        parent.addView(button, lp)
    }

    private fun actionButton(parent: LinearLayout, title: String, subtitle: String, color: Int, action: () -> Unit) {
        val button = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = rounded(surfaceAlt, 13)
            setPadding(dp(13), dp(12), dp(13), dp(12))
            isClickable = true
            isFocusable = true
            setOnClickListener { action() }
        }
        button.addView(label(title, 14f, white, true))
        button.addView(label(subtitle, 11f, muted, false).apply { setPadding(0, dp(3), 0, 0) })
        val lp = matchWrap().apply { topMargin = dp(7) }
        parent.addView(button, lp)
    }

    private fun label(value: String, size: Float, color: Int, bold: Boolean): TextView =
        TextView(this).apply {
            text = value
            textSize = size
            setTextColor(color)
            if (bold) typeface = Typeface.DEFAULT_BOLD
            setLineSpacing(dp(2).toFloat(), 1f)
        }

    private fun rounded(color: Int, radius: Int): GradientDrawable =
        GradientDrawable().apply { setColor(color); cornerRadius = dp(radius).toFloat() }

    private fun matchWrap() = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
    )

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_LONG).show()
}
