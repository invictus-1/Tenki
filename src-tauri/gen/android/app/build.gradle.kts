import java.util.Properties
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("rust")
}

// The release key lives outside the repo (never commit it): %USERPROFILE%\.tenki-release\android-release.jks,
// its password in android-release.pass beside it (scripts/make-android-key.ps1 makes both, once), or wherever
// TENKI_ANDROID_KEYSTORE points. Without it a release build comes out unsigned, never debug-signed.
val releaseKey = File(System.getenv("TENKI_ANDROID_KEYSTORE")
    ?: "${System.getProperty("user.home")}/.tenki-release/android-release.jks")
val releasePass = File(releaseKey.path.removeSuffix(".jks") + ".pass")

val tauriProperties = Properties().apply {
    val propFile = file("tauri.properties")
    if (propFile.exists()) {
        propFile.inputStream().use { load(it) }
    }
}

android {
    compileSdk = 37
    namespace = "app.tenki.weather"
    defaultConfig {
        manifestPlaceholders["usesCleartextTraffic"] = "false"
        applicationId = "app.tenki.weather"
        // On Android 7 Tenki closed at the start: Jackson, which Tauri uses, needs a class that came with Android 8.
        minSdk = 26
        targetSdk = 37
        versionCode = tauriProperties.getProperty("tauri.android.versionCode", "1").toInt()
        versionName = tauriProperties.getProperty("tauri.android.versionName", "1.0")
    }
    if (releaseKey.isFile && releasePass.isFile) {
        signingConfigs.create("release") {
            storeFile = releaseKey
            storeType = "PKCS12"
            storePassword = releasePass.readText().trim()
            keyAlias = "tenki"
            keyPassword = storePassword
        }
    }
    buildTypes {
        getByName("debug") {
            manifestPlaceholders["usesCleartextTraffic"] = "true"
            // TENKI_TEST_COPY=1: a test copy (app.tenki.weather.test) beside the real Tenki, with its own data.
            if (System.getenv("TENKI_TEST_COPY") != null) applicationIdSuffix = ".test"
            isDebuggable = true
            isJniDebuggable = true
            isMinifyEnabled = false
            packaging {
                jniLibs.keepDebugSymbols.add("*/arm64-v8a/*.so")
                jniLibs.keepDebugSymbols.add("*/armeabi-v7a/*.so")
                jniLibs.keepDebugSymbols.add("*/x86/*.so")
                jniLibs.keepDebugSymbols.add("*/x86_64/*.so")
            }
        }
        getByName("release") {
            signingConfig = signingConfigs.findByName("release")
            optimization {
               enable = true
            }
            proguardFiles(
                *fileTree(".") {
                  include("**/*.pro")
                  exclude("build/**")
                }.files.toTypedArray()
            )
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }
    buildFeatures {
        buildConfig = true
    }
}

kotlin {
    compilerOptions {
        jvmTarget = JvmTarget.JVM_1_8
    }
}

rust {
    rootDirRel = "../../../"
}

dependencies {
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("androidx.appcompat:appcompat:1.7.1")
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.lifecycle:lifecycle-process:2.10.0")
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test.ext:junit:1.1.4")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.5.0")
}

apply(from = file("tauri.build.gradle.kts"))
