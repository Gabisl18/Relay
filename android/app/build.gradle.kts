plugins { id("com.android.application") }

android {
    namespace = "com.relay.phone"
    compileSdk { version = release(37) }
    defaultConfig {
        applicationId = "com.relay.phone"
        minSdk = 34
        targetSdk = 36
        versionCode = 12
        versionName = "0.12"
    }
    buildFeatures { aidl = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

/** The voice's program comes from the website's packages, so both use the same version. Run "npm install" in the main folder first. */
abstract class CopyVoice : DefaultTask() {
    @get:InputDirectory abstract val from: DirectoryProperty
    @get:OutputDirectory abstract val to: DirectoryProperty
    @get:Inject abstract val files: FileSystemOperations
    @TaskAction fun copy() {
        files.sync {
            from(this@CopyVoice.from) { include("*.js", "gpu/*.js", "wasm/*.js", "wasm/*.wasm", "LICENSE*") }
            into(this@CopyVoice.to.dir("voice/phonon"))
        }
    }
}
val copyVoice = tasks.register<CopyVoice>("copyVoice") { from.set(rootProject.layout.projectDirectory.dir("../node_modules/phonon-tts")) }
androidComponents { onVariants { it.sources.assets?.addGeneratedSourceDirectory(copyVoice, CopyVoice::to) } }

dependencies {
    implementation("dev.rikka.shizuku:api:13.1.5")
    implementation("dev.rikka.shizuku:provider:13.1.5")
    implementation("com.squareup.okhttp3:okhttp:5.5.1") // The connection to the live voice.
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20261213") // Android has its own, but not in tests.
    testImplementation("com.squareup.okhttp3:mockwebserver3:5.5.1")
}
