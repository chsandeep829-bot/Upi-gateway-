plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }
android {
 namespace = "com.upigateway.forwarder"
 compileSdk = 35
 defaultConfig { applicationId = "com.upigateway.forwarder"; minSdk = 26; targetSdk = 35; versionCode = 1; versionName = "1.0.0" }
 compileOptions {
  sourceCompatibility = JavaVersion.VERSION_17
  targetCompatibility = JavaVersion.VERSION_17
 }
 kotlinOptions { jvmTarget = "17" }
 buildTypes {
  getByName("release") {
   // Debug-key signing makes this CI release APK installable for testing.
   // Replace with a private upload key before Play Store or production distribution.
   signingConfig = signingConfigs.getByName("debug")
   isMinifyEnabled = false
  }
 }
}