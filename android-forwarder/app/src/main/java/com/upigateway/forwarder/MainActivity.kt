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
    private val providers = linkedMapOf(
        "com.phonepe.app" to "PhonePe",
        "com.google.android.apps.nbu.paisa.user" to "Google Pay",
        "net.one97.paytm" to "Paytm",
        "in.org.npci.upiapp" to "BHIM"
    )
    private val checks = mutableMapOf<String, CheckBox>()
    private lateinit var endpoint: EditText
    private lateinit var token: EditText
    private lateinit var telegram: EditText
    private lateinit var status: TextView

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
        val selected = config.optJSONArray("providers") ?: JSONArray()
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
        brand.addView(label("UPI GATEWAY", 19f, white, true))
        brand.addView(label("COMPANION  •  ANDROID", 10f, muted, true).apply {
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
            "A secure companion for transaction notifications and on-screen review across your selected UPI apps.",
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

        sectionTitle(root, "MONITORING", "Choose the UPI apps you use")
        val appCard = card(root)
        providers.forEach { (pkg, name) ->
            val cb = CheckBox(this).apply {
                text = name
                textSize = 15f
                setTextColor(white)
                buttonTintList = android.content.res.ColorStateList.valueOf(blue)
                isChecked = (0 until selected.length()).any { selected.optString(it) == pkg }
                setPadding(dp(2), dp(8), 0, dp(8))
            }
            checks[pkg] = cb
            appCard.addView(cb, matchWrap())
        }
        appCard.addView(label("Only selected apps are monitored. You can change this at any time.", 11f, muted, false)
            .apply { setPadding(0, dp(7), 0, 0) })

        sectionTitle(root, "GATEWAY CONNECTION", "Link your merchant device")
        val connection = card(root)
        addFieldLabel(connection, "Gateway HTTPS endpoint")
        endpoint = editField(config.optString("endpoint"), "https://your-gateway.example/api/macrodroid/notification")
        connection.addView(endpoint, matchWrap())
        addFieldLabel(connection, "Device connection token")
        token = editField(config.optString("deviceToken"), "Paste your device token").apply {
            inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD
        }
        connection.addView(token, matchWrap())
        connection.addView(label(
            "Use the token created in UPI Gateway → Connect Merchant. Never enter API secrets, database keys, UPI PINs or bank passwords.",
            11f, muted, false
        ).apply { setPadding(0, dp(9), 0, dp(2)) })
        primaryButton("Save encrypted connection", green) {
            val url = endpoint.text.toString().trim()
            val deviceToken = token.text.toString().trim()
            if (!url.startsWith("https://")) { toast("Gateway endpoint must use HTTPS"); return@primaryButton }
            if (deviceToken.length < 40) { toast("Enter the device token from UPI Gateway → Connect Merchant"); return@primaryButton }
            val lines = telegram.text.lines().map { it.trim() }.filter { it.isNotEmpty() }
            if (lines.any { it.split("|").size != 2 }) { toast("Telegram lines must be BOT_TOKEN|CHAT_ID"); return@primaryButton }
            val chosen = checks.filterValues { it.isChecked }.keys
            if (chosen.isEmpty()) { toast("Select at least one UPI app"); return@primaryButton }
            val pa = JSONArray(); chosen.forEach { pa.put(it) }
            val ta = JSONArray(); lines.forEach { ta.put(it) }
            SecureConfig.save(this, JSONObject().put("endpoint", url).put("deviceToken", deviceToken)
                .put("providers", pa).put("telegramDestinations", ta))
            toast("Gateway connection saved securely")
        }

        sectionTitle(root, "OPTIONAL ALERTS", "Telegram forwarding")
        val telegramCard = card(root)
        telegramCard.addView(label("Destinations", 13f, white, true))
        telegramCard.addView(label("One destination per line: BOT_TOKEN|CHAT_ID", 11f, muted, false)
            .apply { setPadding(0, dp(4), 0, dp(9)) })
        val old = config.optJSONArray("telegramDestinations") ?: JSONArray()
        telegram = editField((0 until old.length()).joinToString("\n") { old.optString(it) }, "BOT_TOKEN|CHAT_ID").apply {
            minLines = 2
            maxLines = 5
            gravity = Gravity.TOP
        }
        telegramCard.addView(telegram, matchWrap())

        sectionTitle(root, "PERMISSIONS", "Enable Android access")
        val permissions = card(root)
        actionButton(permissions, "Grant notification access", "Allow UPI notifications to be received", blue) {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }
        actionButton(permissions, "Grant Accessibility permission", "Review visible transaction details in selected apps", blue) {
            AlertDialog.Builder(this)
                .setTitle("Allow transaction-screen monitoring?")
                .setMessage("Accessibility lets UPI Gateway Companion inspect visible text in the UPI apps you selected, such as transaction amount, date/time and UTR/reference. It does not read password/OTP/UPI PIN fields, capture keystrokes, take screenshots or press payment controls. Matching transaction text is sent to your configured UPI Gateway over HTTPS. You can turn this permission off at any time in Android Settings. Continue to Accessibility Settings?")
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Continue") { _, _ -> startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
                .show()
        }
        actionButton(permissions, "Open a UPI app", "Choose an installed app to review a transaction", green) {
            val available = checks.filterValues { it.isChecked }.keys.filter { packageManager.getLaunchIntentForPackage(it) != null }
            if (available.isEmpty()) { toast("Select and install a UPI app first"); return@actionButton }
            val labels = available.map { providers[it] ?: it }.toTypedArray()
            AlertDialog.Builder(this).setTitle("Choose UPI app").setItems(labels) { _, which ->
                packageManager.getLaunchIntentForPackage(available[which])?.let { startActivity(it) }
                    ?: toast("UPI app is not installed")
            }.show()
        }
        status = label("", 12f, white, false).apply { setPadding(0, dp(13), 0, 0) }
        permissions.addView(status, matchWrap())

        sectionTitle(root, "PRIVACY & SECURITY", "Designed to keep credentials protected")
        val security = card(root)
        security.addView(label("ENCRYPTED ON THIS DEVICE", 12f, green, true))
        security.addView(label(
            "Your device token and Telegram destinations are encrypted with Android Keystore. Turso and Backblaze credentials stay on the server. OTPs, passwords and UPI PIN fields are excluded.",
            12f, muted, false
        ).apply { setPadding(0, dp(7), 0, dp(12)) })
        security.addView(label(
            "Important: notifications and visible screen text are review signals, not independent bank-confirmed settlement verification. The app never taps payment controls or navigates payment flows automatically.",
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
    }

    override fun onResume() {
        super.onResume()
        if (::status.isInitialized) refreshStatus()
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

    private fun primaryButton(text: String, color: Int, action: () -> Unit) {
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
        // Place the save action immediately after the connection fields.
        (rootView as? ViewGroup)?.let { }
        connectionButtonHost?.addView(button, lp)
    }

    private var connectionButtonHost: LinearLayout? = null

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
