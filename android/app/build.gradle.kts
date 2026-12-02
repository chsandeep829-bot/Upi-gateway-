plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

fun configValue(propertyName: String, environmentName: String, fallback: String): String {
    return providers.gradleProperty(propertyName)
        .orElse(providers.environmentVariable(environmentName))
        .orElse(fallback)
        .get()
}

android {
    namespace = "com.upigateway.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.upigateway.app"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"

        buildConfigField("String", "FIREBASE_API_KEY", "\"" + configValue("FIREBASE_API_KEY", "FIREBASE_API_KEY", "CONFIGURE_FIREBASE_API_KEY") + "\"")
        buildConfigField("String", "FIREBASE_APP_ID", "\"" + configValue("FIREBASE_APP_ID", "FIREBASE_APP_ID", "CONFIGURE_FIREBASE_APP_ID") + "\"")
        buildConfigField("String", "FIREBASE_PROJECT_ID", "\"" + configValue("FIREBASE_PROJECT_ID", "FIREBASE_PROJECT_ID", "CONFIGURE_FIREBASE_PROJECT_ID") + "\"")
        buildConfigField("String", "FIREBASE_SENDER_ID", "\"" + configValue("FIREBASE_SENDER_ID", "FIREBASE_SENDER_ID", "000000000000") + "\"")
        buildConfigField("String", "GOOGLE_WEB_CLIENT_ID", "\"" + configValue("GOOGLE_WEB_CLIENT_ID", "GOOGLE_WEB_CLIENT_ID", "CONFIGURE_GOOGLE_WEB_CLIENT_ID") + "\"")
        buildConfigField("String", "API_BASE_URL", "\"" + configValue("API_BASE_URL", "API_BASE_URL", "https://YOUR_APP_DOMAIN") + "\"")
    }

    signingConfigs {
        create("release") {
            storeFile = file(configValue("ANDROID_KEYSTORE_PATH", "ANDROID_KEYSTORE_PATH", "/tmp/upi-gateway-release.jks"))
            storePassword = configValue("ANDROID_KEYSTORE_PASSWORD", "ANDROID_KEYSTORE_PASSWORD", "NOT_CONFIGURED")
            keyAlias = configValue("ANDROID_KEY_ALIAS", "ANDROID_KEY_ALIAS", "NOT_CONFIGURED")
            keyPassword = configValue("ANDROID_KEY_PASSWORD", "ANDROID_KEY_PASSWORD", "NOT_CONFIGURED")
        }
    }

    buildTypes {
        getByName("release") {
            signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = false
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.activity:activity-compose:1.10.0")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.work:work-runtime-ktx:2.10.0")
    implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
    implementation("com.google.firebase:firebase-auth")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.9.0")
    implementation("com.google.android.gms:play-services-auth:21.3.0")
}
