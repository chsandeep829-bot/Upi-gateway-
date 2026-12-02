plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

fun configValue(propertyName: String, environmentName: String, fallback: String): String =
    providers.gradleProperty(propertyName).orElse(providers.environmentVariable(environmentName)).orElse(fallback).get()

android {
    namespace = "com.upigateway.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.upigateway.app"
        minSdk = 26
        targetSdk = 35
        versionCode = 2
        versionName = "0.2.0"
        buildConfigField("String", "FIREBASE_API_KEY", "\"" + configValue("FIREBASE_API_KEY", "ANDROID_FIREBASE_API_KEY", "CONFIGURE_FIREBASE_API_KEY") + "\"")
        buildConfigField("String", "FIREBASE_APP_ID", "\"" + configValue("FIREBASE_APP_ID", "ANDROID_FIREBASE_APP_ID", "CONFIGURE_FIREBASE_APP_ID") + "\"")
        buildConfigField("String", "FIREBASE_PROJECT_ID", "\"" + configValue("FIREBASE_PROJECT_ID", "ANDROID_FIREBASE_PROJECT_ID", "CONFIGURE_FIREBASE_PROJECT_ID") + "\"")
        buildConfigField("String", "FIREBASE_SENDER_ID", "\"" + configValue("FIREBASE_SENDER_ID", "ANDROID_FIREBASE_SENDER_ID", "000000000000") + "\"")
        buildConfigField("String", "GOOGLE_WEB_CLIENT_ID", "\"" + configValue("GOOGLE_WEB_CLIENT_ID", "ANDROID_GOOGLE_WEB_CLIENT_ID", "CONFIGURE_GOOGLE_WEB_CLIENT_ID") + "\"")
        buildConfigField("String", "API_BASE_URL", "\"" + configValue("API_BASE_URL", "ANDROID_API_BASE_URL", "https://YOUR_APP_DOMAIN") + "\"")
    }

    buildFeatures { compose = true; buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }

    signingConfigs {
        create("release") {
            val storePath = System.getenv("ANDROID_KEYSTORE_PATH")
            if (!storePath.isNullOrBlank()) {
                storeFile = file(storePath)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }
    buildTypes {
        getByName("release") {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("release")
        }
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.activity:activity-compose:1.10.0")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
    implementation("com.google.firebase:firebase-auth")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.9.0")
    implementation("com.google.android.gms:play-services-auth:21.3.0")
}
