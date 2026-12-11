# Sandeep UPI Gateway Android app

This is a native Android application shell using Android WebView to display the existing production gateway inside the app:

`https://upi-gateway.fancy-sunset-3893.workers.dev/?view=overview`

The app no longer launches the dashboard in a Chrome Custom Tab. Navigation, page rendering, JavaScript, local storage and the existing website UI run inside the Android app. The web application remains the source of truth for account data, API requests and payment status.

## Native UPI app handoff

The Android layer intercepts the existing checkout's `upi://pay` links and `intent://pay` app-specific links, then asks Android to open an installed UPI app. It also provides a chooser fallback when a selected app is not installed. This is only an app handoff: returning from Google Pay, PhonePe, Paytm or BHIM does not confirm payment.

The existing checkout code and payment verification/matching, webhooks, payment statuses and payment database are not changed by this Android project.

## Authentication note

The website currently uses Firebase web Google sign-in popups. Google sign-in is restricted inside embedded WebViews by Google's OAuth security rules. The app shell does not bypass those rules. If Google sign-in is needed inside this native app, the next step is a proper Android Firebase Authentication integration (native Google credential flow), not weakening WebView security or scraping browser sessions. Existing website login flows should be tested on-device before production rollout.

## Build locally

Requirements: JDK 17, Android SDK 35 and Gradle 8.9.

```bash
gradle -p android/gateway-app assembleDebug
```

APK output:

`android/gateway-app/app/build/outputs/apk/debug/app-debug.apk`

## GitHub Actions signing

The workflow always builds an installable debug APK. For a signed release APK, add these repository Actions secrets:

- `ANDROID_KEYSTORE_BASE64`: base64-encoded upload keystore
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

Keep the keystore and passwords private; do not commit them.
