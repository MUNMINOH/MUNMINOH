// 부동판 안드로이드 앱: budongpan.com 을 크롬 엔진으로 전체 화면에 여는 TWA(Trusted Web Activity).
// 화면·기능은 웹과 같아서, 웹을 배포하면 앱도 바로 바뀌어요. 앱 안에서는 결제를 받지 않아요.
plugins {
    id("com.android.application")
}

val host = "budongpan.com"

android {
    namespace = "com.budongpan.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.budongpan.app"
        minSdk = 23
        targetSdk = 36
        // GitHub Actions 실행 번호로 버전 코드를 올려요 (Play 에 올릴 때마다 커져야 함)
        versionCode = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()
        versionName = "1.0." + (System.getenv("GITHUB_RUN_NUMBER") ?: "0")
        resValue("string", "hostName", host)
        resValue("string", "launchUrl", "https://$host/?from=android")
        resValue("string", "providerAuthority", "com.budongpan.app.fileprovider")
        resValue(
            "string", "assetStatements",
            "[{ \\\"relation\\\": [\\\"delegate_permission/common.handle_all_urls\\\"], \\\"target\\\": {\\\"namespace\\\": \\\"web\\\", \\\"site\\\": \\\"https://$host\\\"}}]"
        )
    }

    // 업로드 키: GitHub 시크릿이 있을 때만 (없으면 서명 안 한 release + 시험용 debug APK)
    val ksPath = System.getenv("ANDROID_KEYSTORE_PATH")
    signingConfigs {
        if (!ksPath.isNullOrBlank()) {
            create("upload") {
                storeFile = file(ksPath)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (!ksPath.isNullOrBlank()) signingConfig = signingConfigs.getByName("upload")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.8.0")
}
