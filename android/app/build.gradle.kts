plugins { id("com.android.application") }

android {
    namespace = "com.relay.phone"
    compileSdk { version = release(37) }
    defaultConfig {
        applicationId = "com.relay.phone"
        minSdk = 34
        targetSdk = 36
        versionCode = 10
        versionName = "0.10"
    }
    buildFeatures { aidl = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("dev.rikka.shizuku:api:13.1.5")
    implementation("dev.rikka.shizuku:provider:13.1.5")
    testImplementation("junit:junit:4.13.2")
}
