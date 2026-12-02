# UPI Gateway Notification Listener

A standalone Android companion app for notification previews from apps explicitly selected by the device owner.

## Experience
- Premium dark interface with the shared UPI Gateway shield-and-alert brand mark.
- A dedicated **Choose apps** button opens Android's installed launchable-app list with multi-select checkboxes and Save selection.
- Permission status, pause/resume controls, selected-app count, recent previews, and clear-history actions are shown on the home screen.
- Android Notification Access must be granted manually in system settings.

## Privacy
- Only checked apps are captured.
- Common email addresses, phone numbers, long account/reference numbers, UPI IDs, and OTP-like values with clear labels are masked before storage. This is a best-effort text filter and cannot reliably identify every person's name or every sensitive value in arbitrary notification formats.
- Preview text is encrypted locally using AES-256-GCM with a key held in Android Keystore.
- No network permission is declared and previews are not uploaded in this version.
- Up to 99 recent records are retained. Users can clear them at any time.
- Notifications can contain private messages, payment details, or one-time codes. Use only on a device and apps you are authorized to manage.
- A notification is not proof of payment. Only an approved provider's verified server-side confirmation may mark a gateway order paid.

## Debug build
Open this folder in Android Studio or use the **Build Notification Listener APK** GitHub Actions workflow to build a debug APK.

## Signed release build (GitHub Actions)
The **Build Signed Notification Listener Release APK** workflow builds and verifies a signed release APK. It is started manually from GitHub Actions.

Create a dedicated release keystore and keep a secure offline backup. Do not commit the keystore or passwords to Git. Add these four repository Actions secrets under **Settings → Secrets and variables → Actions**:

| Secret | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Base64 encoding of the keystore file |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | Alias used when creating the key |
| `ANDROID_KEY_PASSWORD` | Key password |

After adding the secrets, open **Actions → Build Signed Notification Listener Release APK → Run workflow**. Download the `upi-notification-listener-signed-release` artifact from the completed run. The workflow verifies the APK signature and also uploads a SHA-256 checksum.

The same keystore and alias must be retained for future updates of this app. If the keystore is lost, an APK signed with a different key generally cannot update an existing installation.

Package name: `com.upigateway.listener`.
