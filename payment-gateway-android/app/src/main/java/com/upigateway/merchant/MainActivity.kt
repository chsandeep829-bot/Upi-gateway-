package com.upigateway.merchant

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

class MainActivity : Activity() {
    private val prefs by lazy { getSharedPreferences("merchant_app", MODE_PRIVATE) }
    private lateinit var root: LinearLayout
    private var activeCard: LinearLayout? = null
    private val bg = Color.rgb(8, 13, 29)
    private val panel = Color.rgb(18, 27, 49)
    private val muted = Color.rgb(157, 174, 204)
    private val white = Color.rgb(242, 247, 255)
    private val cyan = Color.rgb(41, 199, 245)
    private val blue = Color.rgb(35, 117, 210)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        render()
        if (dashboardUrl().isBlank()) showDashboardSetup()
    }

    private fun render() {
        window.statusBarColor = bg
        window.navigationBarColor = bg
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(24), dp(20), dp(28))
            setBackgroundColor(bg)
        }
        val scroll = ScrollView(this).apply { clipToPadding = false }
        scroll.addView(root)
        setContentView(scroll)

        val brand = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        brand.addView(ImageView(this).apply {
            setImageResource(R.drawable.ic_brand)
            scaleType = ImageView.ScaleType.FIT_CENTER
        }, LinearLayout.LayoutParams(dp(58), dp(58)))
        val brandText = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(12), 0, 0, 0) }
        brandText.addView(label("UPI GATEWAY", 14, true, cyan))
        brandText.addView(label("MERCHANT CONSOLE", 11, true, muted))
        brand.addView(brandText)
        root.addView(brand, matchWrap())
        gap(26)
        root.addView(label("Your payments.\nYour platform.", 31, true, white))
        gap(8)
        root.addView(label("Manage your merchant workspace through your secure UPI Gateway dashboard.", 15, false, muted))
        gap(22)

        card {
            addView(label("MERCHANT DASHBOARD", 11, true, muted))
            gap(10)
            addView(label(if (dashboardUrl().isBlank()) "Dashboard not configured" else "Dashboard ready", 20, true, white))
            gap(6)
            addView(label(if (dashboardUrl().isBlank()) "Add your deployed HTTPS dashboard address to continue." else dashboardUrl(), 13, false, muted))
            gap(14)
            actionButton("Open merchant dashboard", true) { openDashboard() }
            gap(8)
            actionButton("Configure dashboard address", false) { showDashboardSetup() }
        }
        gap(14)
        card {
            addView(label("PLATFORM TOOLS", 11, true, muted))
            gap(12)
            addView(label("Merchant profile", 17, true, white))
            addView(label("Business details and account settings", 13, false, muted))
            gap(12)
            addView(label("API credentials", 17, true, white))
            addView(label("Create and manage test API keys in the web console.", 13, false, muted))
            gap(12)
            addView(label("Webhooks", 17, true, white))
            addView(label("Configure merchant event destinations.", 13, false, muted))
            gap(12)
            addView(label("Transactions", 17, true, white))
            addView(label("Review recorded test activity in the web console.", 13, false, muted))
            gap(12)
            addView(label("Notification Forwarder", 17, true, white))
            addView(label("Pair the separate Android Forwarder from Connect App in your merchant dashboard using its one-time 8-digit code.", 13, false, muted))
            gap(10)
            actionButton("Open device pairing", false) { openDashboard() }
        }
        gap(14)
        card {
            addView(label("SECURITY & PAYMENT STATUS", 11, true, cyan))
            gap(8)
            addView(label("Developer preview • Test mode", 17, true, white))
            gap(5)
            addView(label("This companion app opens your merchant dashboard. Notification events are informational only and cannot verify a payment. The platform remains in developer/test mode; no real UPI collection, settlement or payment confirmation is enabled.", 13, false, muted))
        }
        gap(18)
        root.addView(label("UPI Gateway • Merchant App • v1.1.0", 11, false, muted).apply { gravity = Gravity.CENTER })
    }

    private fun dashboardUrl(): String = prefs.getString("dashboard_url", "")?.trim().orEmpty()

    private fun showDashboardSetup() {
        val field = EditText(this).apply {
            setSingleLine(true); textSize = 14f; setTextColor(white); setHintTextColor(muted)
            hint = "https://your-dashboard.example"; setText(dashboardUrl())
            setPadding(dp(12), dp(12), dp(12), dp(12)); background = rounded(Color.rgb(29, 43, 70), 12)
        }
        val wrap = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(8), dp(20), 0)
            addView(field, matchWrap())
            addView(label("Use the HTTPS address of your deployed UPI Gateway web dashboard. Do not enter passwords or API secrets here.", 12, false, muted))
        }
        AlertDialog.Builder(this).setTitle("Connect merchant dashboard").setView(wrap)
            .setPositiveButton("Save") { _, _ ->
                val value = field.text.toString().trim().trimEnd('/')
                val uri = runCatching { Uri.parse(value) }.getOrNull()
                if (uri == null || uri.scheme != "https" || uri.host.isNullOrBlank()) {
                    AlertDialog.Builder(this).setMessage("Enter a valid HTTPS dashboard address.").setPositiveButton("OK", null).show()
                } else {
                    prefs.edit().putString("dashboard_url", value).apply()
                    render()
                }
            }
            .setNeutralButton("Clear") { _, _ -> prefs.edit().remove("dashboard_url").apply(); render() }
            .setNegativeButton("Cancel", null).show()
    }

    private fun openDashboard() {
        val address = dashboardUrl()
        if (address.isBlank()) { showDashboardSetup(); return }
        try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(address))) }
        catch (_: Exception) { AlertDialog.Builder(this).setMessage("No browser is available to open the dashboard.").setPositiveButton("OK", null).show() }
    }

    private fun card(content: LinearLayout.() -> Unit) {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; setPadding(dp(17), dp(17), dp(17), dp(17))
            background = rounded(panel, 20)
        }
        activeCard = box
        box.content()
        root.addView(box, matchWrap())
        activeCard = null
    }

    private fun actionButton(value: String, primary: Boolean, action: () -> Unit) {
        val button = Button(this).apply {
            text = value; textSize = 14f; isAllCaps = false; typeface = Typeface.DEFAULT_BOLD
            setTextColor(if (primary) Color.WHITE else cyan)
            background = rounded(if (primary) blue else Color.rgb(29, 43, 70), 14)
            minHeight = dp(52); setPadding(dp(14), dp(8), dp(14), dp(8))
            stateListAnimator = null; setOnClickListener { action() }
        }
        (activeCard ?: root).addView(button, matchWrap())
    }

    private fun label(value: String, size: Int, bold: Boolean, color: Int) = TextView(this).apply {
        text = value; textSize = size.toFloat(); setTextColor(color)
        if (bold) typeface = Typeface.DEFAULT_BOLD
        setLineSpacing(dp(2).toFloat(), 1f)
    }

    private fun gap(height: Int) {
        (activeCard ?: root).addView(View(this), LinearLayout.LayoutParams(1, dp(height)))
    }

    private fun rounded(color: Int, radius: Int) = GradientDrawable().apply {
        setColor(color); cornerRadius = dp(radius).toFloat()
    }
    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
    private fun matchWrap() = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
}
