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
import android.webkit.JavascriptInterface
import com.google.android.gms.auth.api.signin.GoogleSignIn
import com.google.android.gms.auth.api.signin.GoogleSignInOptions
import com.google.android.gms.common.api.ApiException
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.Toast

/** Native Android container for the existing gateway. Payment state stays server-authoritative. */
class MainActivity : Activity() {
    private val googleSignInRequestCode = 7401
    private lateinit var webView: WebView
    private lateinit var pageProgress: ProgressBar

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
        pageProgress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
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
            addJavascriptInterface(NativeAuthBridge(), "AndroidAuthBridge")
            webViewClient = GatewayWebViewClient()
            webChromeClient = object : WebChromeClient() {
                override fun onProgressChanged(view: WebView?, newProgress: Int) {
                    this@MainActivity.pageProgress.progress = newProgress
                    this@MainActivity.pageProgress.visibility =
                        if (newProgress >= 100) View.GONE else View.VISIBLE
                }

                override fun onReceivedTitle(view: WebView?, title: String?) {
                    this@MainActivity.title =
                        title?.takeIf { it.isNotBlank() } ?: "Sandeep UPI Gateway"
                }
            }
        }

        root.addView(pageProgress, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, dp(3)
        ))
        root.addView(webView, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f
        ))
        setContentView(root)

        if (savedInstanceState != null) webView.restoreState(savedInstanceState)
        else webView.loadUrl(GATEWAY_URL)
    }

    inner class NativeAuthBridge {
        @JavascriptInterface
        fun launchGoogleSignIn() {
            // JavaScript interfaces run on a WebView background thread. All WebView
            // access and Android UI/auth operations must be marshalled to the UI thread.
            runOnUiThread {
                try {
                    val host = Uri.parse(webView.url ?: "").host
                    if (host != "upi-gateway.fancy-sunset-3893.workers.dev") {
                        Toast.makeText(this@MainActivity, "Sign-in is only available on the official gateway page.", Toast.LENGTH_SHORT).show()
                        return@runOnUiThread
                    }
                    val webClientId = getString(R.string.default_web_client_id)
                    if (webClientId.isBlank()) {
                        throw IllegalStateException("Firebase Web OAuth client ID is missing. Refresh google-services.json.")
                    }
                    val options = GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
                        .requestEmail()
                        .requestIdToken(webClientId)
                        .build()
                    val client = GoogleSignIn.getClient(this@MainActivity, options)
                    startActivityForResult(client.signInIntent, googleSignInRequestCode)
                } catch (error: Exception) {
                    dispatchGoogleSignInError(error)
                }
            }
        }

        @JavascriptInterface
        fun launchUpiPayment(uriString: String, payeeAddress: String, amountValue: String) {
            runOnUiThread {
                try {
                    val incoming = Uri.parse(uriString.trim())
                    if (!incoming.scheme.equals("upi", ignoreCase = true)) {
                        throw IllegalArgumentException("Unsupported payment URI scheme.")
                    }

                    // Pass the trusted checkout fields separately from JavaScript.
                    // Some WebView/URI parsers can lose or mis-decode query values;
                    // rebuild pa/am from the exact checkout values before handoff.
                    val payee = payeeAddress.trim()
                    val amount = amountValue.trim().toBigDecimalOrNull()
                        ?: throw IllegalArgumentException("Checkout amount is invalid.")
                    if (!payee.matches(Regex("^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$")) ||
                        amount <= java.math.BigDecimal.ZERO) {
                        throw IllegalArgumentException("Checkout payee or amount is invalid.")
                    }

                    val builder = Uri.Builder().scheme("upi").authority("pay")
                    incoming.queryParameterNames.forEach { key ->
                        if (!key.equals("pa", ignoreCase = true) && !key.equals("am", ignoreCase = true)) {
                            incoming.getQueryParameters(key).forEach { value ->
                                builder.appendQueryParameter(key, value)
                            }
                        }
                    }
                    builder.appendQueryParameter("pa", payee)
                    builder.appendQueryParameter("am", amount.setScale(2, java.math.RoundingMode.HALF_UP).toPlainString())
                    openUpi(builder.build())
                } catch (error: Exception) {
                    Toast.makeText(this@MainActivity, error.message ?: "Could not open UPI payment.", Toast.LENGTH_LONG).show()
                }
            }
        }
    }

    private fun dispatchGoogleSignInError(error: Exception) {
        val message = error.message ?: error.javaClass.simpleName
        val safeMessage = org.json.JSONObject.quote(message)
        runOnUiThread {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent(\"native-google-sign-in-error\", { detail: $safeMessage }));",
                null
            )
            Toast.makeText(this, "Google sign-in could not start: $message", Toast.LENGTH_LONG).show()
        }
    }

    @Deprecated("Use Activity Result APIs in future updates")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != googleSignInRequestCode) return
        try {
            val account = GoogleSignIn.getSignedInAccountFromIntent(data)
                .getResult(ApiException::class.java)
            val token = account.idToken ?: throw IllegalStateException("Google did not return an ID token.")
            val safeToken = org.json.JSONObject.quote(token)
            runOnUiThread {
                webView.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent(\"native-google-id-token\", { detail: $safeToken }));", null
                )
            }
        } catch (error: Exception) {
            val statusCode = (error as? ApiException)?.statusCode
            val detail = if (statusCode != null) "Google sign-in failed (status $statusCode)." else (error.message ?: "Google sign-in failed.")
            val safeDetail = org.json.JSONObject.quote(detail)
            runOnUiThread {
                webView.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent(\"native-google-sign-in-error\", { detail: $safeDetail }));",
                    null
                )
            }
            Toast.makeText(this, detail, Toast.LENGTH_LONG).show()
        }
    }

    private inner class GatewayWebViewClient : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
            handleNavigation(request.url)

        @Suppress("DEPRECATION")
        override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean =
            handleNavigation(Uri.parse(url))

        private fun handleNavigation(uri: Uri): Boolean = when (uri.scheme?.lowercase()) {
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

    private fun openUpi(uri: Uri) {
        // Do not pre-query installed apps: Android package-visibility filtering can
        // return an empty list even when UPI apps are installed. Let Android's
        // resolver/chooser discover and launch compatible handlers directly.
        val paymentIntent = Intent(Intent.ACTION_VIEW, uri).apply {
            addCategory(Intent.CATEGORY_BROWSABLE)
        }
        try {
            startActivity(Intent.createChooser(paymentIntent, "Choose a UPI app"))
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, "No app can handle this UPI payment link. Please scan the QR code.", Toast.LENGTH_LONG).show()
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
                if (fallback != null && fallback.scheme.equals("upi", ignoreCase = true)) {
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

    @Deprecated("Deprecated for older Android versions")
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
