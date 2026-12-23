package com.relay.phone

import android.Manifest
import android.app.Activity
import android.content.ComponentName
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.telecom.TelecomManager
import android.text.InputType
import android.view.View
import android.view.WindowInsets
import android.view.WindowManager
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.io.File
import java.util.Locale
import org.json.JSONObject
import rikka.shizuku.Shizuku

/** One test call: Relay says a sentence, listens, and repeats what it heard. */
class MainActivity : Activity() {
    private val main = Handler(Looper.getMainLooper())
    private lateinit var name: EditText
    private lateinit var number: EditText
    private lateinit var agreed: CheckBox
    private lateinit var otherMethod: CheckBox
    private lateinit var call: Button
    private lateinit var answered: Button
    private lateinit var hangUp: Button
    private lateinit var message: TextView
    private var voice: TextToSpeech? = null
    private var helper: ICallSound? = null
    private var busy = false

    private val helperPlace by lazy {
        val info = packageManager.getPackageInfo(packageName, 0)
        Shizuku.UserServiceArgs(ComponentName(packageName, CallSound::class.java.name))
            .daemon(false).processNameSuffix("sound").tag("relay-sound")
            .version((info.lastUpdateTime / 1000 % Int.MAX_VALUE).toInt()) // A new install never uses an old helper.
    }

    private val connection = object : ServiceConnection {
        override fun onServiceConnected(place: ComponentName, binder: IBinder?) {
            helper = binder?.takeIf { it.pingBinder() }?.let { ICallSound.Stub.asInterface(it) }
            if (helper == null) stop("Relay's helper didn't start. Restart Shizuku and try again.")
            else if (busy) prepareVoice()
        }

        override fun onServiceDisconnected(place: ComponentName) {
            helper = null
            if (busy) stop("Relay's helper stopped. If the call is still open, end it in your Phone app.")
        }
    }

    private val shizukuAnswer = Shizuku.OnRequestPermissionResultListener { _, result ->
        if (result == PackageManager.PERMISSION_GRANTED) show("Shizuku is allowed. Press Call again.")
        else show("Relay needs Shizuku to use the call's sound. Open Shizuku and allow Relay Phone.")
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        setContentView(screen())
        Shizuku.addRequestPermissionResultListener(shizukuAnswer)
    }

    override fun onDestroy() {
        Shizuku.removeRequestPermissionResultListener(shizukuAnswer)
        main.removeCallbacksAndMessages(null)
        voice?.shutdown()
        super.onDestroy()
    }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        val yes = results.firstOrNull() == PackageManager.PERMISSION_GRANTED
        show(if (yes) "Relay may make calls. Press Call again." else "Relay can't call without the Phone permission.")
    }

    // 1. Check everything, and only then connect to the helper.
    private fun begin() {
        if (busy) return
        when {
            name.text.isBlank() -> return show("Type your name, so Relay can say who it's calling for.")
            usNumber(number.text.toString()) == null -> return show("That isn't a full US number. It needs 10 digits.")
            !agreed.isChecked -> return show("Only call someone who said yes to a call from an AI. Then check the box.")
            checkSelfPermission(Manifest.permission.CALL_PHONE) != PackageManager.PERMISSION_GRANTED ->
                return requestPermissions(arrayOf(Manifest.permission.CALL_PHONE), 1)
            !Shizuku.pingBinder() -> return show("Shizuku isn't running. Open Shizuku, press Start, and come back.")
            Shizuku.isPreV11() || Shizuku.getVersion() < 13 -> return show("Update Shizuku, then try again.")
            Shizuku.checkSelfPermission() != PackageManager.PERMISSION_GRANTED -> return Shizuku.requestPermission(2)
        }
        busy = true
        call.isEnabled = false
        show("Getting ready…")
        if (helper?.asBinder()?.pingBinder() == true) prepareVoice()
        else try {
            Shizuku.bindUserService(helperPlace, connection)
        } catch (e: RuntimeException) {
            stop("Relay's helper didn't start: ${e.message}")
        }
    }

    // 2. Make both spoken lines with the phone's own voice, before anyone's phone rings.
    private fun prepareVoice() {
        voice?.shutdown()
        voice = TextToSpeech(this) { result -> main.post { if (result == TextToSpeech.SUCCESS) makeLines() else stop("This phone's voice didn't start.") } }
    }

    private fun makeLines() {
        val speaker = voice ?: return
        speaker.setLanguage(Locale.US)
        val files = listOf(File(cacheDir, "greeting.wav"), File(cacheDir, "goodbye.wav"))
        speaker.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String) = Unit
            override fun onDone(id: String) { if (id == "goodbye") main.post { placeCall(files) } }
            @Deprecated("Android still requires it") override fun onError(id: String) { main.post { stop("The phone couldn't make Relay's voice.") } }
        })
        // Every call opens by saying it's an AI. Don't change that.
        val opening = "Hi, I'm an AI assistant, calling for ${name.text.trim()}. This is a short test, and nothing is saved. " +
            "After the beep, please say a few words, and I'll repeat them back to you."
        speaker.synthesizeToFile(opening, Bundle(), files[0], "greeting")
        speaker.synthesizeToFile("That was your voice. The test is done. Thank you, and goodbye!", Bundle(), files[1], "goodbye")
    }

    // 3. Give the lines to the helper, then call like the normal Phone app does.
    private fun placeCall(files: List<File>) {
        if (!busy) return
        try {
            val sound = helper ?: return stop("Relay's helper stopped. Try again.")
            sound.reset()
            files.forEachIndexed { i, file ->
                wavToCallSound(file.readBytes()).asList().chunked(64_000).forEach { sound.addVoice(i == 0, it.toByteArray()) }
                file.delete()
            }
            val to = usNumber(number.text.toString()) ?: return stop("The number changed. Check it and try again.")
            sound.start(otherMethod.isChecked)
            getSystemService(TelecomManager::class.java).placeCall(Uri.fromParts("tel", to, null), Bundle())
            answered.visibility = View.VISIBLE
            hangUp.visibility = View.VISIBLE
            main.post(::follow)
        } catch (e: Exception) {
            runCatching { helper?.hangUp() }
            stop("The call didn't start: ${e.message}")
        }
    }

    // 4. Show how it's going. The helper ends the call by itself.
    private fun follow() {
        if (!busy) return
        val now = try { JSONObject(helper?.status() ?: return) } catch (e: Exception) { return stop("Relay's helper stopped: ${e.message}") }
        val details = "\n\nDetails: ${now.getString("method").ifEmpty { "no sound yet" }}, loudness ${now.getInt("loudest")}"
        when (now.getString("step")) {
            "waiting" -> show("Ringing… If they answered and Relay stays quiet, press They answered.")
            "checking" -> show("Answered. Relay is checking if it's a person or voicemail.")
            "talking" -> show("Relay is talking.")
            "listening" -> show("Relay is listening. The other person should say a few words.")
            "repeating" -> show("Relay is repeating what it heard.")
            "failed" -> return stop(now.getString("problem") + details)
            "done" -> return stop(
                (if (now.getInt("loudest") > TALKING) "Relay heard a voice! Now ask the other person: did you hear Relay, and then your own words?"
                else "Relay spoke, but it heard almost nothing. Ask the other person if they heard Relay. Then try again with the other sound method.") + details)
        }
        main.postDelayed(::follow, 400)
    }

    private fun stop(text: String) {
        busy = false
        call.isEnabled = true
        answered.visibility = View.GONE
        hangUp.visibility = View.GONE
        show(text)
    }

    private fun show(text: String) { message.text = text }

    private fun screen(): View {
        val space = (20 * resources.displayMetrics.density).toInt()
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        fun <T : View> add(view: T) = view.also { list.addView(it, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = space / 2 }) }
        fun text(words: String, size: Float) = add(TextView(this).apply { text = words; textSize = size })
        fun field(label: String, type: Int): EditText {
            val title = text(label, 14f)
            return add(EditText(this).apply { id = View.generateViewId(); inputType = type; isSingleLine = true; title.labelFor = id })
        }
        fun button(words: String, press: () -> Unit) = add(Button(this).apply { text = words; isAllCaps = false; setOnClickListener { press() } })

        text("Relay Phone test", 26f)
        text("Relay calls through your own SIM, says a sentence, listens, and repeats what it heard. Your phone plan's normal prices apply.", 15f)
        name = field("Your name", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PERSON_NAME)
        number = field("Phone number to call", InputType.TYPE_CLASS_PHONE)
        agreed = add(CheckBox(this).apply { text = "This person said yes to a call from an AI." })
        otherMethod = add(CheckBox(this).apply { text = "Use the other sound method (only if the first one is silent)." })
        call = button("Call now", ::begin)
        answered = button("They answered") { runCatching { helper?.answered() } }.apply { visibility = View.GONE }
        hangUp = button("Hang up") { runCatching { helper?.hangUp() } }.apply { visibility = View.GONE }
        message = text("Start Shizuku first, then fill this in.", 16f)
        message.accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE

        return ScrollView(this).apply {
            addView(list)
            setOnApplyWindowInsetsListener { view, insets ->
                val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
                view.setPadding(bars.left + space, bars.top + space, bars.right + space, bars.bottom + space)
                insets
            }
        }
    }
}
