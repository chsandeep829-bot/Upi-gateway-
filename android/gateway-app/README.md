# Sandeep UPI Gateway Android app

The Android application hosts the existing production gateway inside a native Android Activity using WebView. Normal dashboard navigation does not launch Chrome.

Production site:
`https://upi-gateway.fancy-sunset-3893.workers.dev/?view=overview`

## Android features

- Existing website pages render inside the app.
- JavaScript, DOM storage, cookies, page loading progress and Android back navigation are enabled.
- Native Android routing handles `upi://pay` and `intent://` checkout links and launches an installed UPI app through Android.
- If no compatible UPI app is installed, the app explains that the customer can use the checkout QR instead.
- Custom gold-and-navy launcher logo with adaptive and legacy Android icon resources.

## Payment and authentication boundaries

The website remains the source of truth for authentication, APIs, checkout, payment matching, verification, webhooks, payment status and payment database logic. This Android work does not modify those payment internals.

Opening a UPI app is only a handoff. The app never marks an order paid based on a return intent, screenshot, QR scan or user statement.

The web project uses Firebase web Google sign-in. Google may block OAuth sign-in inside embedded WebViews. If Google sign-in fails on a device, the correct long-term fix is to add the matching Firebase Android app and use Firebase Android Authentication; do not weaken Google's embedded-browser protections.

## Build

Requirements: JDK 17, Android SDK 35 and Gradle 8.9.

```bash
gradle -p android/gateway-app assembleDebug
```

APK output:
`android/gateway-app/app/build/outputs/apk/debug/app-debug.apk`

## GitHub Actions signing

The workflow always builds an installable debug APK. A signed release APK additionally requires these repository Actions secrets:

- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

Keep the keystore and passwords private; never commit them.
