# UPI Notification Listener (Android)

A separate native Android app for receiving notification previews from apps the device owner explicitly selects.

## Privacy behaviour
- Android Notification Access is granted manually in system settings.
- Only checked launcher apps are captured.
- Preview text is encrypted on-device using AES-256-GCM with a key held in Android Keystore; this version has no network permission and does not upload previews.
- Listening can be paused; selected apps can be unchecked; locally stored previews can be cleared.
- Up to 99 recent preview records are retained.
- Notifications may contain private messages, payment details, or one-time codes. Use only on a device you own or are authorized to manage, and select only apps whose notifications you are permitted to process.

## Build
Open this folder in Android Studio and run the app, or use the repository workflow to build a debug APK.

Package name: `com.upigateway.listener`

This app does not verify payments. A notification is not proof that a transaction succeeded.
