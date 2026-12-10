plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val tbgWebAppUrl = (project.findProperty("TBG_WEB_APP_URL") as String?)
    ?.takeIf { it.isNotBlank() }
    ?: "local"

val tbgVersionCode = (project.findProperty("TBG_VERSION_CODE") as String?)
    ?.toIntOrNull()
    ?: 102

val tbgVersionName = (project.findProperty("TBG_VERSION_NAME") as String?)
    ?.takeIf { it.isNotBlank() }
    ?: "1.0.2"

android {
    namespace = "com.turkeybanglagarments.deliverymanager"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.turkeybanglagarments.deliverymanager"
        minSdk = 26
        targetSdk = 35
        versionCode = tbgVersionCode
        versionName = tbgVersionName

        buildConfigField("String", "TBG_WEB_APP_URL", "\"$tbgWebAppUrl\"")
    }

    signingConfigs {
        val keystoreFile = file("release.jks")
        if (keystoreFile.exists()) {
            create("release") {
                storeFile = keystoreFile
                storePassword = System.getenv("TBG_STORE_PASSWORD") ?: ""
                keyAlias = System.getenv("TBG_KEY_ALIAS") ?: ""
                keyPassword = System.getenv("TBG_KEY_PASSWORD") ?: ""
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            signingConfigs.findByName("release")?.let {
                signingConfig = it
            }
        }
        debug {
            // Keep identical applicationId so new APK versions update in-place over old versions
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        buildConfig = true
    }

    androidResources {
        ignoreAssetsPattern = "!.svn:!.git:!.ds_store:!*.scc:.*:!CVS:!thumbs.db:!picasa.ini:!*~"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
    implementation("androidx.biometric:biometric:1.1.0")
    implementation("androidx.webkit:webkit:1.12.1")
}
