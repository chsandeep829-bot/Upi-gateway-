package com.upigateway.listener

import android.app.Activity
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.provider.Settings
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONArray
import java.text.DateFormat
import java.util.Date

class MainActivity : Activity() {
    private val prefs by lazy { getSharedPreferences(NotificationCaptureService.PREFS, MODE_PRIVATE) }
    private lateinit var root: LinearLayout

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
            setPadding(24, 24, 24, 24)
            setBackgroundColor(0xFFF5F7FB.toInt())
        }
        val scroll = ScrollView(this)
        scroll.addView(root)
        setContentView(scroll)

        addText("UPI Notification Listener", 25, true)
        addText("Choose which apps this phone may monitor. Notification previews are stored only on this device.", 15, false)
        addText("ACCESS", 13, true)
        addText(if (hasNotificationAccess()) "Notification access: Enabled" else "Notification access: Not enabled", 16, true)
        addButton("Open Android notification access settings") {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }
        addText(if (prefs.getBoolean("paused", false)) "Listening is paused" else "Listening is enabled for selected apps", 14, false)
        addButton(if (prefs.getBoolean("paused", false)) "Resume listening" else "Pause listening") {
            prefs.edit().putBoolean("paused", !prefs.getBoolean("paused", false)).apply()
            render()
        }

        addText("SELECT APPS", 13, true)
        addText("Only checked apps are captured. Uncheck an app to stop collecting its future notifications.", 14, false)
        val apps = getLaunchableApps()
        if (apps.isEmpty()) addText("No launchable apps found.", 14, false)
        apps.forEach { app ->
            val check = CheckBox(this).apply {
                text = app.first + "\n" + app.second
                textSize = 14f
                isChecked = prefs.getBoolean("selected_" + app.second, false)
                setOnCheckedChangeListener { _, checked ->
                    prefs.edit().putBoolean("selected_" + app.second, checked).apply()
                }
            }
            root.addView(check, matchWrap())
        }

        addText("RECENT PREVIEWS (stored locally)", 13, true)
        addButton("Refresh previews") { render() }
        addButton("Clear all stored previews") {
            prefs.edit().putString("events", "[]").apply()
            render()
        }
        val events = try { JSONArray(prefs.getString("events", "[]")) } catch (_: Exception) { JSONArray() }
        if (events.length() == 0) addText("No notification previews collected yet.", 14, false)
        for (i in events.length() - 1 downTo 0) {
            val item = events.optJSONObject(i) ?: continue
            val packageName = item.optString("packageName")
            val label = try {
                packageManager.getApplicationLabel(packageManager.getApplicationInfo(packageName, 0)).toString()
            } catch (_: Exception) { packageName }
            val date = DateFormat.getDateTimeInstance().format(Date(item.optLong("postedAt")))
            addText(label + " • " + date, 13, true)
            addText(item.optString("title"), 15, true)
            addText(item.optString("preview"), 14, false)
        }
        addText("Privacy: previews may contain personal or financial information. Keep this device secure. This version does not upload notification text.", 13, false)
    }

    private fun hasNotificationAccess(): Boolean {
        val enabled = Settings.Secure.getString(contentResolver, "enabled_notification_listeners") ?: return false
        return enabled.split(":").any {
            ComponentName.unflattenFromString(it) == ComponentName(this, NotificationCaptureService::class.java)
        }
    }

    private fun getLaunchableApps(): List<Pair<String, String>> {
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val resolved = packageManager.queryIntentActivities(intent, PackageManager.MATCH_ALL)
        return resolved.mapNotNull {
            val info = it.activityInfo?.applicationInfo ?: return@mapNotNull null
            val packageName = info.packageName
            val label = packageManager.getApplicationLabel(info).toString()
            if (packageName == packageNameOfThisApp()) null else label to packageName
        }.distinctBy { it.second }.sortedBy { it.first.lowercase() }
    }

    private fun packageNameOfThisApp() = applicationContext.packageName

    private fun addText(value: String, size: Int, bold: Boolean) {
        val view = TextView(this).apply {
            text = value
            textSize = size.toFloat()
            setTextColor(0xFF172033.toInt())
            if (bold) setTypeface(null, android.graphics.Typeface.BOLD)
            setPadding(0, 12, 0, 12)
        }
        root.addView(view, matchWrap())
    }

    private fun addButton(label: String, action: () -> Unit) {
        val button = Button(this).apply { text = label; setOnClickListener { action() } }
        root.addView(button, matchWrap())
    }

    private fun matchWrap() = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
    )
}
