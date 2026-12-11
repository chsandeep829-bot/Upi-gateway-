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
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.Toast

/** Native Android container for the existing gateway. Payment state stays server-authoritative. */
class MainActivity : Activity() {
    private lateinit var webView: WebView
    private lateinit var progress: ProgressBar

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.rgb(246, 240, 226)
        window.navigationBarColor = Color.rgb(246, 240, 226)
        window.decorView.systemUiVisibility =
            View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.rgb(246, 240, 226))
        }
        progress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            visibility = View.GONE
        }
        webView = WebView(this).apply {
            setBackgroundColor(Color.rgb(246, 240, 226))
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                loadsImagesAutomatically = true
                javaScriptCanOpenWindowsAutomatically = true
                setSupportMultipleWindows(false)
                useWideViewPort = true
                loadWithOverviewMode = true
                allowFileAccess = false
                allowContentAccess = false
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                cacheMode = WebSettings.LOAD_DEFAULT
            }
            webViewClient = GatewayWebViewClient()
            webChromeClient = object : WebChromeClient() {
                override fun onProgressChanged(view: WebView?, newProgress: Int) {
                    progress.progress = newProgress
                    progress.visibility = if (newProgress >= 100) View.GONE else View.VISIBLE
                }
                override fun onReceivedTitle(view: WebView?, title: String?) {
                    this@MainActivity.title =
                        title?.takeIf { it.isNotBlank() } ?: "Sandeep UPI Gateway"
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

        if (savedInstanceState != null) webView.restoreState(savedInstanceState)
        else webView.loadUrl(GATEWAY_URL)
    }

    private inner class GatewayWebViewClient : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
            handleNavigation(request.url)

        @Suppress("DEPRECATION")
        override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean =
            handleNavigation(Uri.parse(url))

        private fun handleNavigation(uri: Uri): Boolean {
            return when (uri.scheme?.lowercase()) {
                "http", "https", "about", "blob", "data" -> false
                "upi" -> { openUpi(uri); true }
                "intent" -> { openIntent(uri.toString()); true }
                "tel", "mailto", "market" -> { openExternal(Intent(Intent.ACTION_VIEW, uri)); true }
                else -> {
                    Toast.makeText(this@MainActivity, "This link type is not supported.", Toast.LENGTH_SHORT).show()
                    true
                }
            }
        }
    }

    private fun openUpi(uri: Uri) {
        val paymentIntent = Intent(Intent.ACTION_VIEW, uri)
        val handlers = packageManager.queryIntentActivities(paymentIntent, 0)
        if (handlers.isEmpty()) {
            Toast.makeText(this, "No compatible UPI app found. Please scan the QR code instead.", Toast.LENGTH_LONG).show()
            return
        }
        try {
            startActivity(Intent.createChooser(paymentIntent, "Choose a UPI app"))
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, "Could not open a UPI app. Please scan the QR code.", Toast.LENGTH_LONG).show()
        }
    }

    private fun openIntent(raw: String) {
        try {
            val parsed = Intent.parseUri(raw, Intent.URI_INTENT_SCHEME).apply {
                addCategory(Intent.CATEGORY_BROWSABLE)
                component = null
                selector = null
            }
            try {
                startActivity(parsed)
            } catch (_: ActivityNotFoundException) {
                val fallback = parsed.data
                if (fallback?.scheme.equals("upi", ignoreCase = true) && fallback != null) {
                    openUpi(fallback)
                } else {
                    Toast.makeText(this, "That UPI app is unavailable. Choose another app or scan the QR code.", Toast.LENGTH_LONG).show()
                }
            }
        } catch (_: Exception) {
            Toast.makeText(this, "Could not open the UPI app. Please use the QR code.", Toast.LENGTH_LONG).show()
        }
    }

    private fun openExternal(intent: Intent) {
        try {
            startActivity(intent)
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, "No compatible app is installed.", Toast.LENGTH_LONG).show()
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        webView.saveState(outState)
        super.onSaveInstanceState(outState)
    }

    @Deprecated("Deprecated in Android API; retained for older devices")
    override fun onBackPressed() {
        if (::webView.isInitialized && webView.canGoBack()) webView.goBack()
        else super.onBackPressed()
    }

    override fun onDestroy() {
        if (::webView.isInitialized) {
            webView.stopLoading()
            webView.destroy()
        }
        super.onDestroy()
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    companion object {
        private const val GATEWAY_URL =
            "https://upi-gateway.fancy-sunset-3893.workers.dev/?view=overview"
    }
}
