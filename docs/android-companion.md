# Android UPI companion integration (reference implementation)

## Important trust boundary

A notification is not a bank/PSP settlement confirmation. Android notifications can be disabled, delayed, duplicated, edited, or spoofed by the sender app. The companion endpoint therefore records candidate matches in the review queue and **never marks an order PAID**. Only an authorized PSP webhook or authenticated PSP status API may do that.

The companion must be installed and explicitly enabled by the device owner. Capture only notifications from the allowlisted merchant apps, extract only the minimum payment metadata, do not store notification text, and do not upload unrelated notifications, contact data, or other app content. Provide a visible disable/unpair control.

## Accurate UPI app discovery (native Android only)

Add package visibility declarations to AndroidManifest.xml:

```xml
<manifest ...>
  <queries>
    <intent>
      <action android:name="android.intent.action.VIEW" />
      <data android:scheme="upi" />
    </intent>
    <package android:name="com.google.android.apps.nbu.paisa.user" />
    <package android:name="com.phonepe.app" />
    <package android:name="net.one97.paytm" />
    <package android:name="in.org.npci.upiapp" />
    <package android:name="com.bharatpe.app" />
  </queries>
  <application ...>
    <service
      android:name=".PaymentNotificationListener"
      android:label="UPI payment notification helper"
      android:permission="android.permission.BIND_NOTIFICATION_LISTENER_SERVICE"
      android:exported="true">
      <intent-filter>
        <action android:name="android.service.notification.NotificationListenerService" />
      </intent-filter>
    </service>
  </application>
</manifest>
```

Query apps on Android 11+:

```kotlin
fun installedUpiApps(context: Context): List<ResolveInfo> {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("upi://pay"))
    return context.packageManager.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY)
}
```

## Consent-based notification listener skeleton

This example intentionally does not parse arbitrary notification text or automatically approve payments. Connect a narrowly scoped, provider-specific parser only after user consent and allowlist checks. Never upload the full notification body.

```kotlin
class PaymentNotificationListener : NotificationListenerService() {
    private val allowedPackages = setOf(
        "com.google.android.apps.nbu.paisa.user",
        "com.phonepe.app",
        "net.one97.paytm",
        "in.org.npci.upiapp",
        "com.bharatpe.app"
    )

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        if (sbn.packageName !in allowedPackages) return
        // Require an explicit user-enabled setting and a provider-specific parser.
        // Extract only amount, UTR/RRN and event time; never persist or transmit raw text.
        // POST the minimal signed payload to /api/reconcile/notification.
        // Server response is always review-only; it cannot mark an order PAID.
    }
}
```

## Signed request contract

Set a random 32-byte-or-longer `ANDROID_RECONCILE_HMAC_SECRET` as a server-only deployment secret. The companion must store its provisioned key using Android Keystore; do not hardcode it in the APK. Sign the exact raw JSON body:

```text
signature = hex(HMAC_SHA256(secret, timestampMillis + "." + rawBody))
X-Device-Timestamp: <timestampMillis>
X-Device-Signature: <signature>
```

Minimal JSON shape:

```json
{
  "deviceId": "paired-device-id",
  "orderRef": "ORDER_REFERENCE",
  "amountMinor": 49900,
  "utr": "provider-transaction-reference",
  "providerPackage": "com.phonepe.app",
  "timestamp": 1796500000000
}
```

Requests older than five minutes are rejected. Device pairing must be performed through an authenticated merchant dashboard workflow; never accept arbitrary device IDs. This repository migration creates the device registry but does not yet expose a device-pairing UI/API.

## Web checkout fallback

A normal browser cannot reliably enumerate installed apps. Use a QR generated from the server-created `upi://pay` URI, a standard UPI deep link, optional app-specific deep links with fallback, and a copy-VPA action. Never infer app installation from user-agent strings.
