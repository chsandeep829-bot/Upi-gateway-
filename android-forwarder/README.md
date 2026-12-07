# UPI Gateway Android Notification Forwarder

Native Kotlin Android project stored in this repository branch.

## Features
- Select PhonePe, Google Pay, Paytm and BHIM.
- Explicit Android Notification Access via NotificationListenerService.
- Filter incoming-credit notifications and suppress OTP-like messages.
- Only process notifications posted within the previous five minutes.
- Forward events to the existing authenticated gateway endpoint: POST /api/macrodroid/notification.
- Optionally forward to multiple Telegram bot/chat destinations.
- Encrypt gateway device token and Telegram destinations using Android Keystore AES-GCM.

## Build
Open this folder (android-forwarder) in Android Studio, sync Gradle and choose Build > Build APK(s).

## Configure
1. In the gateway dashboard, create a device connection under Connect Merchant and copy its device token.
2. Install and open UPI Gateway Forwarder.
3. Select the UPI apps.
4. Keep the default HTTPS gateway endpoint or enter your deployed HTTPS endpoint.
5. Paste the device token.
6. Optionally add Telegram destinations, one per line: BOT_TOKEN|CHAT_ID.
7. Save encrypted settings.
8. Enable Notification Access for UPI Gateway Forwarder in Android Settings.

## Five-minute rule
The app checks Android StatusBarNotification.postTime. A notification is forwarded only when its posted-time is no more than five minutes old. This is a notification timestamp, not a provider-authenticated transaction timestamp. A delayed or re-posted notification may not represent a newly settled transaction.

## History-page limitation
Android has no supported API for a third-party app to open another UPI app's private transaction-history page and read transaction rows. This project does not automate screen scraping, hidden APIs, credential capture or background UI launching. It forwards eligible notifications.

## Gateway compatibility
The current gateway notification route accepts source values google_pay, bank_sms and test. To leave the existing payment matcher and webhook logic untouched, UPI app notifications are submitted as source=google_pay and include the actual app name in app and package name in sender. The existing server continues to apply its order-reference and exact-amount matching logic.

## Security
- Notification Access must be explicitly enabled by the device owner.
- Use only on your own device and send data only to endpoints/bots you control.
- Device token and Telegram destination configuration are encrypted at rest with Android Keystore.
- Never forward OTPs, UPI PINs, passwords or banking credentials.
- Notification-based matching is not independent bank-settlement verification.
- This first version uses best-effort HTTP delivery; a durable retry queue and delivery dashboard are future hardening work.
- Provider package IDs and notification wording may differ by version/region. Test before relying on it.
