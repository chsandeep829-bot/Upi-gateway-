# UPI Gateway Google Pay Notification Reader

This Android app forwards notifications posted by the official Google Pay Android package to the gateway's authenticated notification endpoint.

## Requirements

- Android Studio with JDK 17
- Android SDK Platform 35
- A merchant device token generated in UPI Gateway → Connect Merchant
- Google Pay installed and notifications enabled

## Build

Open this `android/gpay-reader` folder in Android Studio, allow Gradle sync, then build the debug APK from **Build → Build Bundle(s) / APK(s) → Build APK(s)**. For production distribution, create and protect a signing key and build a signed release APK. Do not distribute an unsigned debug APK as a production app.

## Configure on the phone

1. Install the APK on the Android phone that receives the merchant's Google Pay payment notifications.
2. Open **UPI Gateway · Google Pay Reader**.
3. Keep the default gateway URL, unless your deployment uses another HTTPS origin.
4. Paste the device token generated in your gateway's **Connect Merchant** page. Never share this token or commit it to source control.
5. Tap **Save connection**.
6. Tap **Enable notification access** and enable **UPI Gateway Google Pay Reader** in Android Settings.
7. Ensure Google Pay notifications are enabled and the phone has internet access.
8. Send a small controlled test payment using an order created by your gateway. Confirm the incoming Google Pay notification visibly contains the exact `MBG-` order reference, exact amount and a transaction reference.

## What is forwarded

Only notifications from package `com.google.android.apps.nbu.paisa.user` are forwarded. The app sends the notification title/text, package name, app name and timestamp over HTTPS with the device token in the Authorization header. It does not read Google Pay's private app data, SMS, contacts, UPI PIN or OTPs. The server filters likely OTP messages and only auto-matches events with an exact order reference, exact INR amount and a unique transaction reference.

## Important limitations

- Android notification access must remain enabled; force-stopping the reader or disabling Google Pay notifications prevents forwarding.
- Google Pay may change notification wording or omit fields. A notification that lacks the order reference, amount or transaction reference remains unmatched.
- This is notification-based matching, not independent bank settlement verification. Verify receipts against the bank account for financial reconciliation.
- Notification events may be delayed or duplicated. The gateway checks order state and transaction-reference reuse before accepting a match.
- The reader does not claim to provide a guaranteed background service or a bank/provider API.
