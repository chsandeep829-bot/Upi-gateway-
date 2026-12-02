# UPI Gateway Notification Listener

A standalone Android companion app for notification previews from apps explicitly selected by the device owner.

## Experience
- Premium dark interface with the shared UPI Gateway shield-and-alert brand mark.
- A dedicated **Choose apps** button opens Android's installed launchable-app list with multi-select checkboxes and Save selection.
- Permission status, pause/resume controls, selected-app count, recent previews, and clear-history actions are shown on the home screen.
- Android Notification Access must be granted manually in system settings.

## Privacy
- Only checked apps are captured.
- Common email addresses, phone numbers, long account/reference numbers, UPI IDs, and OTP-like values with clear labels are masked before storage. Existing saved previews are also migrated through the same filter when read. This is a best-effort text filter and cannot reliably identify every person's name or every sensitive value in arbitrary notification formats.\n- Preview text is encrypted locally using AES-256-GCM with a key held in Android Keystore.
- No network permission is declared and previews are not uploaded in this version.
- Up to 99 recent records are retained. Users can clear them at any time.
- Notifications can contain private messages, payment details, or one-time codes. Use only on a device and apps you are authorized to manage.
- A notification is not proof of payment. Only an approved provider's verified server-side confirmation may mark a gateway order paid.

## Build
Open this folder in Android Studio or use the repository GitHub Actions workflow to build a debug APK.

Package name: `com.upigateway.listener`.
