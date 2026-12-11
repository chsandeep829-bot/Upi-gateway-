package com.sandeep.upigateway

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.Toast

/**
 * Native Android shell for the existing gateway website.
 *
 * The website remains the source of truth. This activity only hosts its UI and
 * forwards UPI deep links to installed payment apps. It never marks an order
 * paid or interprets the result returned by a UPI app.
 */
class MainActivity : Activity() {
    private lateinit var webView: WebView
    private lateinit var progress: ProgressBar

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.rgb(246, 240, 226)
        window.navigationBarColor = Color.rgb(246, 240, 226)
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or
            View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.rgb(246, 240, 226))
        }
        progress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            progress = 0
            visibility = View.GONE
        }
        webView = WebView(this).apply {
            setBackgroundColor(Color.rgb(246, 240, 226))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.loadsImagesAutomatically = true
            settings.javaScriptCanOpenWindowsAutomatically = true
            settings.setSupportMultipleWindows(false)
            settings.useWideViewPort = true
            settings.loadWithOverviewMode = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW
            webViewClient = GatewayWebViewClient()
            webChromeClient = object : WebChromeClient() {
                override fun onProgressChanged(view: WebView?, newProgress: Int) {
                    progress.progress = newProgress
                    progress.visibility = if (newProgress >= 100) View.GONE else View.VISIBLE
                }

                override fun onReceivedTitle(view: WebView?, title: String?) {
                    this@MainActivity.title = title?.takeIf { it.isNotBlank() } ?: "Sandeep UPI Gateway"
                }
            }
        }

        root.addView(progress, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, dp(3)
        ))
        root.addView(webView, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f
        ))
        setContentView(root)

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
        } else {
            webView.loadUrl(GATEWAY_URL)
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        webView.saveState(outState)
        super.onSaveInstanceState(outState)
    }

    @Deprecated("Deprecated in Android API; retained for devices below Android 13")
    override fun onBackPressed() {
        if (::webView.isInitialized && webView.canGoBack()) {
            webView.goBack()
        } else {
            super.onBackPressed()
        }
    }

    override fun onDestroy() {
        if (::webView.isInitialized) {
            webView.stopLoading()
            webView.destroy()
        }
        super.onDestroy()
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private inner class GatewayWebViewClient : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            return handleNavigation(request.url)
        }

        @Suppress("DEPRECATION")
        override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean {
            return handleNavigation(Uri.parse(url))
        }

        private fun handleNavigation(uri: Uri): Boolean {
            val scheme = uri.scheme?.lowercase() ?: return false
            if (scheme == "http" || scheme == "https" || scheme == "about" || scheme == "blob") {
                return false
            }
            if (scheme == "upi") {
                openUpiUri(uri)
                return true
            }
            if (scheme == "intent") {
                openIntentUri(uri.toString())
                return true
            }
            // Do not silently send unknown schemes to a browser.
            Toast.makeText(this@MainActivity, "This link type is not supported on this device.", Toast.LENGTH_SHORT).show()
            return true
        }
    }

    private fun openUpiUri(uri: Uri) {
        val intent = Intent(Intent.ACTION_VIEW, uri)
        try {
            startActivity(Intent.createChooser(intent, "Pay with UPI"))
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, "No UPI app is installed. You can scan the QR code instead.", Toast.LENGTH_LONG).show()
        }
    }

    private fun openIntentUri(value: String) {
        try {
            val targeted = Intent.parseUri(value, Intent.URI_INTENT_SCHEME).apply {
                addCategory(Intent.CATEGORY_BROWSABLE)
            }
            try {
                startActivity(targeted)
                return
            } catch (_: ActivityNotFoundException) {
                // If the selected app is unavailable, retry the same UPI data
                // through Android's chooser without the package restriction.
                val data = targeted.data
                if (data != null && data.scheme.equals("upi", ignoreCase = true)) {
                    openUpiUri(data)
                    return
                }
                Toast.makeText(this, "The selected UPI app is not available. Choose another UPI app or scan the QR code.", Toast.LENGTH_LONG).show()
            }
        } catch (_: Exception) {
            Toast.makeText(this, "Could not open the UPI app. Please use the QR code.", Toast.LENGTH_LONG).show()
        }
    }

    companion object {
        private const val GATEWAY_URL =
            "https://upi-gateway.fancy-sunset-3893.workers.dev/?view=overview"
    }
}
