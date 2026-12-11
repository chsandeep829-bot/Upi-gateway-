# Sandeep UPI Gateway Android app

This Android launcher opens the existing production website in an Android Custom Tab:

`https://upi-gateway.fancy-sunset-3893.workers.dev/?view=overview`

## Why Custom Tabs

The existing website uses Firebase Authentication with Google sign-in via `signInWithPopup`. Keeping the web application in the user's trusted Chrome browser context avoids embedding the authentication flow in an Android WebView, where Google sign-in may be blocked. The website remains the source of truth for dashboard features, authentication, API requests and payment state.

## UPI handoff

The existing checkout continues to create its current merchant UPI URI. Chrome/Android handles the UPI URI and offers compatible installed payment apps. This app does not treat an app-return value, screenshot, QR scan or customer statement as proof of payment.

## About drenther/upi_pay

The upstream `upi_pay` Flutter plugin documents that its current discovery and transaction APIs support non-merchant payments only; merchant payment support is not implemented. It is therefore not used to initiate merchant checkout payments. Using it for that purpose could produce unsupported or misleading checkout behavior. The Android app instead relies on the website's existing merchant UPI intent and Android's standard external-app handoff.

## Build locally

Requirements: JDK 17, Android SDK 35 and Gradle 8.9.

```bash
gradle -p android/gateway-app assembleDebug
```

APK output:

`android/gateway-app/app/build/outputs/apk/debug/app-debug.apk`

## GitHub Actions signing

The workflow always builds an installable debug APK for testing. For a stable, signed release APK, add these repository Actions secrets:

- `ANDROID_KEYSTORE_BASE64`: base64-encoded upload keystore
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

The release build is signed only when all four secrets are configured. Keep the keystore and passwords private; do not commit them.
