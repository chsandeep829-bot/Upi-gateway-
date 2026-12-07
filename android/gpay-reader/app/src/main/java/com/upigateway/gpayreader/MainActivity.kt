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
            text = "Forward Google Pay payment notifications to your gateway. Your device token is stored only on this phone."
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
                    status.text = "Connection details saved on this device."
                    Toast.makeText(this@MainActivity, "Saved securely in app preferences.", Toast.LENGTH_SHORT).show()
                }
            }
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
            text = "Next: enable notification access for UPI Gateway Google Pay Reader in Android Settings."
        }
        root.addView(status, match(WRAP, WRAP))
        setContentView(root)
    }

    private fun match(width: Int, height: Int) =
        LinearLayout.LayoutParams(width, height).apply { topMargin = 10 }

    companion object {
        private const val WRAP = ViewGroup.LayoutParams.MATCH_PARENT
    }
}
