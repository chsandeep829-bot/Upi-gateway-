plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }

android {
 namespace = "com.upigateway.forwarder"
 compileSdk = 35
 defaultConfig {
  applicationId = "com.upigateway.forwarder"
  minSdk = 26
  targetSdk = 35
  versionCode = 1
  versionName = "1.0.0"
 }
 compileOptions {
  sourceCompatibility = JavaVersion.VERSION_17
  targetCompatibility = JavaVersion.VERSION_17
 }
 kotlinOptions { jvmTarget = "17" }

 signingConfigs {
  create("release") {
   val keystorePath = System.getenv("ANDROID_KEYSTORE_FILE")
    ?: throw GradleException("ANDROID_KEYSTORE_FILE is not configured for release signing")
   storeFile = file(keystorePath)
   storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
    ?: throw GradleException("ANDROID_KEYSTORE_PASSWORD secret is missing")
   keyAlias = System.getenv("ANDROID_KEY_ALIAS")
    ?: throw GradleException("ANDROID_KEY_ALIAS secret is missing")
   keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
    ?: throw GradleException("ANDROID_KEY_PASSWORD secret is missing")
  }
 }

 buildTypes {
  getByName("release") {
   signingConfig = signingConfigs.getByName("release")
   isMinifyEnabled = false
  }
 }
}
