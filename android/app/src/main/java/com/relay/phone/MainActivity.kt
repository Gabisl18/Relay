package com.relay.phone

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.MediaPlayer
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.text.format.DateUtils
import android.view.View
import android.view.WindowInsets
import android.widget.Button
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import kotlin.concurrent.thread
import rikka.shizuku.Shizuku

private const val FORMAT_TIME = DateUtils.FORMAT_SHOW_TIME or DateUtils.FORMAT_SHOW_WEEKDAY

/** The human voice chosen in the app. Empty means the phone's own voice, and null means the voice from the website. */
fun chosenSpeaker(context: Context): String? = context.getSharedPreferences("relay", Context.MODE_PRIVATE).getString("speaker", null)

/** Being tested: Google's live voice hears the call after a yes to notes, and answers by itself. */
fun usesLiveVoice(context: Context) = context.getSharedPreferences("relay", Context.MODE_PRIVATE).getBoolean("live", false)

/** The website opens this screen with one planned call. It checks the phone, then starts the call. */
class MainActivity : Activity() {
    private val main = Handler(Looper.getMainLooper())
    private val settings by lazy { getSharedPreferences("relay", MODE_PRIVATE) }
    private lateinit var message: TextView
    private lateinit var soundCheck: CheckBox
    private lateinit var check: Button
    private lateinit var hangUp: Button
    private var waiting: RelayServer? = null // The call from the website, until it starts.
    private var scheduled = false // The waiting call was scheduled, and its time has come.
    private val later by lazy { Later(this) }
    private var checking = false

    private val shizukuAnswer = Shizuku.OnRequestPermissionResultListener { _, answer ->
        if (answer == PackageManager.PERMISSION_GRANTED) go() else show("Relay can't use the call's sound without Shizuku. Allow Relay Phone in Shizuku, then try again.")
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        setContentView(screen())
        Shizuku.addRequestPermissionResultListener(shizukuAnswer)
        if (state == null) take(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        take(intent)
    }

    override fun onResume() { super.onResume(); follow() }
    override fun onPause() { main.removeCallbacksAndMessages(null); super.onPause() }
    override fun onDestroy() { Shizuku.removeRequestPermissionResultListener(shizukuAnswer); super.onDestroy() }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (code == 3) return // For a scheduled call. It asks again when the time comes.
        if (needed().isEmpty()) go() else show("Relay needs the Phone and Microphone permissions to talk on a call. You can allow them in the phone's Settings.")
    }

    /** relay://call/ID, with the key for that call. */
    private fun take(intent: Intent) {
        val address = intent.data?.takeIf { it.scheme == "relay" } ?: return
        if (address.host == "later") { intent.data = null; return startLater(address.lastPathSegment.orEmpty()) }
        val callId = address.takeIf { it.host == "call" }?.lastPathSegment ?: return
        val key = intent.getStringExtra("key") ?: return
        intent.data = null // Opening the app again must not call again.
        val forLater = intent.hasExtra("later")
        intent.removeExtra("key")
        if (!Regex("[0-9a-f-]{36}").matches(callId) || !Regex("[0-9a-f]{64}").matches(key)) return
        if (forLater) return keepForLater(RelayServer(callId, key))
        if (CallService.busy) return show("Relay is already on a call.")
        scheduled = false
        waiting = RelayServer(callId, key)
        go()
    }

    /** The user scheduled a call on the website. The first one from each account needs a yes here, like a call now. */
    private fun keepForLater(server: RelayServer) {
        show("Getting the call from Relay…")
        background("The call wasn't scheduled on this phone") {
            val plan = server.later()
            val at = plan.at ?: throw java.io.IOException("It has no time.")
            fun keep() {
                later.add(LaterCall(server.callId, server.key, plan.name, at))
                if (needed().isNotEmpty() || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) requestPermissions(arrayOf(*needed().toTypedArray(), Manifest.permission.POST_NOTIFICATIONS), 3)
                show("Relay will call ${plan.name} on ${DateUtils.formatDateTime(this, at, DateUtils.FORMAT_SHOW_DATE or FORMAT_TIME)}. Keep this phone on, online, and with Shizuku running.${Helper.missing()?.let { "\n\n$it" } ?: ""}")
            }
            main.post {
                if (settings.getString("account", null) == plan.accountId) keep()
                else AlertDialog.Builder(this).setTitle("Connect this phone to ${plan.accountName}'s Relay?")
                    .setMessage("Relay will call ${plan.name} at ${plan.number} at the time you chose. After this, calls from this account start without another question. Your phone plan's prices apply.")
                    .setPositiveButton("Connect") { _, _ -> settings.edit().putString("account", plan.accountId).apply(); keep() }
                    .setNegativeButton("Cancel") { _, _ -> show("This phone won't make that call. You can cancel it on Relay's website.") }.show()
            }
        }
    }

    /** From the alarm or its notification. Another app could open this too, but only a call that is due can start. */
    private fun startLater(callId: String) {
        val call = later.find(callId) ?: return show("This scheduled call isn't on this phone anymore.")
        when (dueNow(call.at, System.currentTimeMillis(), later.onAnotherCall())) {
            Due.WAIT -> return show("Relay will call ${call.name} on ${DateUtils.formatDateTime(this, call.at, DateUtils.FORMAT_SHOW_DATE or FORMAT_TIME)}.")
            Due.TOO_LATE, Due.TRY_AGAIN -> return later.due(callId)
            Due.NOW -> Unit
        }
        setShowWhenLocked(true)
        setTurnScreenOn(true)
        scheduled = true
        waiting = RelayServer(call.callId, call.key)
        go()
    }

    private fun needed() = listOf(Manifest.permission.CALL_PHONE, Manifest.permission.RECORD_AUDIO)
        .filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }

    /** Asks for what's missing, one thing at a time. Then it starts the waiting call, or the check. */
    private fun go() {
        if (waiting == null && !checking) return
        if (needed().isNotEmpty()) return requestPermissions(arrayOf(*needed().toTypedArray(), Manifest.permission.POST_NOTIFICATIONS), 1)
        if (Shizuku.pingBinder() && !Shizuku.isPreV11() && Shizuku.checkSelfPermission() != PackageManager.PERMISSION_GRANTED && !Shizuku.shouldShowRequestPermissionRationale()) return Shizuku.requestPermission(2)
        Helper.missing()?.let { return show(it) }
        val server = waiting ?: return test()
        show("Getting the call from Relay…")
        background("The call didn't start") {
            val mine = scheduled
            val plan = try { if (mine) server.start() else server.open() } catch (e: Exception) {
                // Canceled or already made, so the alarm isn't needed. When the internet failed, the user can try again.
                if (mine && e is Refused) { later.remove(server.callId); waiting = null }
                throw e
            }
            if (mine) later.remove(server.callId)
            main.post { if (settings.getString("account", null) == plan.accountId) start(plan) else askAccount(plan) }
        }
    }

    /** Another website or account can't use this phone: the first call from each account needs a yes here. */
    private fun askAccount(plan: Plan) {
        AlertDialog.Builder(this)
            .setTitle("Connect this phone to ${plan.accountName}'s Relay?")
            .setMessage("Relay will call ${plan.name} at ${plan.number} now. After this, calls start as soon as you press the button on Relay's website. Your phone plan's prices apply.")
            .setPositiveButton("Connect and call") { _, _ -> settings.edit().putString("account", plan.accountId).apply(); start(plan) }
            .setNegativeButton("Cancel") { _, _ -> cancel() }
            .setOnCancelListener { cancel() }
            .show()
    }

    private fun cancel() {
        val server = waiting ?: return
        waiting = null
        show("Nobody was called. Your credit was returned.")
        thread { runCatching { server.end() } }
    }

    private fun start(plan: Plan) {
        waiting = null
        try {
            CallService.start(this, plan, Way.of(settings.getInt("way", 0)), soundCheck.isChecked)
            soundCheck.isChecked = false
            follow()
        } catch (e: RuntimeException) {
            show("The call didn't start: ${e.message}")
        }
    }

    /** Tries everything except a real call, so problems show up before anyone's phone rings. */
    private fun test() {
        checking = false
        show("Checking…")
        background("The check stopped") {
            Helper.connect(this).status()
            val voice = PhoneVoice(this, chosenSpeaker(this))
            try {
                val words = "Hello, this is a test. I would like a table for four."
                val sound = voice.make(words)
                val start = SystemClock.elapsedRealtime()
                val heard = voice.understand(sound)
                val time = SystemClock.elapsedRealtime() - start
                val online = RelayServer.canReach()
                val good = heard.contains("table", ignoreCase = true) && online
                main.post {
                    show((if (good) "Your phone is ready for calls." else "Something isn't working yet.") +
                        "\n\nRelay said: $words\nIt understood: ${heard.ifEmpty { "nothing" }}\nTime: $time ms, ${if (voice.onDevice) "on this phone" else "online"}\nRelay's website: ${if (online) "reached" else "not reached"}")
                }
            } finally {
                voice.close()
            }
        }
    }

    private fun background(problem: String, work: () -> Unit) {
        check.isEnabled = false
        thread {
            try { work() } catch (e: Exception) { main.post { show("$problem: ${e.message}") } } finally { runOnUiThread { check.isEnabled = true } }
        }
    }

    /** Shows how the call is going while this screen is open. */
    private fun follow() {
        main.removeCallbacksAndMessages(FOLLOW)
        val busy = CallService.busy
        if (CallService.status.isNotEmpty() && (busy || hangUp.visibility == View.VISIBLE)) show(CallService.status)
        hangUp.visibility = if (busy) View.VISIBLE else View.GONE
        check.visibility = if (busy) View.GONE else View.VISIBLE
        if (busy) main.postDelayed(::follow, FOLLOW, 400)
        else if (CallService.askWhatTheyHeard) askWhatTheyHeard()
    }

    /** Human voices first. Tap one to hear it. */
    private fun chooseVoice() {
        val names = listOf("The voice I chose on Relay's website") + SPEAKERS.map { "${it.name}, ${if (it.woman) "female" else "male"}" } + "The phone's own voices…"
        var picked = SPEAKERS.indexOfFirst { it.name == chosenSpeaker(this) } + 1
        val player = MediaPlayer().apply {
            setOnPreparedListener { it.start() }
            setOnErrorListener { _, _, _ -> show("That voice didn't play. Check your internet, and try again."); true }
        }
        show("Tap a voice to hear it. Turn up the volume.")
        AlertDialog.Builder(this).setTitle("Choose Relay's voice")
            .setSingleChoiceItems(names.toTypedArray(), picked) { _, choice ->
                picked = choice
                player.reset()
                SPEAKERS.getOrNull(choice - 1)?.let { player.setDataSource("$VOICE_FILES/${it.sample}"); player.prepareAsync() }
            }
            .setPositiveButton("Use this voice") { _, _ ->
                val speaker = SPEAKERS.getOrNull(picked - 1)
                when {
                    speaker != null -> getVoice(speaker)
                    picked == 0 -> { settings.edit().remove("speaker").apply(); show("Saved. Relay uses the voice from the website, if this phone has it.") }
                    else -> choosePhoneVoice()
                }
            }
            .setNegativeButton("Cancel", null)
            .setOnDismissListener { player.release() }
            .show()
    }

    /** The first human voice needs a download of about 65 MB, once. */
    private fun getVoice(speaker: Speaker) {
        val files = VoiceFiles(this)
        fun get() {
            show("Getting ${speaker.name}…")
            background("The voice wasn't saved") {
                files.download(speaker) { main.post { show("Getting ${speaker.name}: $it%. Keep this screen open.") } }
                settings.edit().putString("speaker", speaker.name).apply()
                main.post { show("Saved: ${speaker.name}. Relay uses it from the next call.") }
            }
        }
        if (files.hasModel) return get()
        AlertDialog.Builder(this).setTitle("Download the voice?")
            .setMessage("It's about 65 MB, once. After that the voice is made on this phone, without the internet.")
            .setPositiveButton("Download") { _, _ -> get() }.setNegativeButton("Cancel", null).show()
    }

    /** The voices that came with the phone. */
    private fun choosePhoneVoice() {
        show("Getting the voices…")
        background("The voices didn't load") {
            val voice = PhoneVoice(this)
            val choices = voice.choices()
            var picked = choices.indexOfFirst { it.name == voice.chosen }.coerceAtLeast(0)
            val names = choices.mapIndexed { i, it -> if (i == 0) "The phone's usual voice" else "Voice $i, ${if (it.isNetworkConnectionRequired) "online" else "on this phone"}" }
            main.post {
                show("Tap a voice to hear it. Turn up the volume. Online voices send Relay's words to the voice app's maker, and often sound more natural.")
                AlertDialog.Builder(this).setTitle("Choose Relay's voice")
                    .setSingleChoiceItems(names.toTypedArray(), picked) { _, choice -> picked = choice; voice.tryOut(choices[choice]) }
                    .setPositiveButton("Use this voice") { _, _ -> settings.edit().putString("voice", choices[picked].name).putString("speaker", "").apply(); show("Saved: ${names[picked]}. Relay uses it from the next call.") }
                    .setNegativeButton("Cancel", null)
                    .setOnDismissListener { voice.close() }
                    .show()
            }
        }
    }

    private fun askWhatTheyHeard() {
        CallService.askWhatTheyHeard = false
        val names = Way.entries.map { "Number ${it.name.lowercase()}" } + "None of them"
        AlertDialog.Builder(this).setTitle("Which number did they hear best?")
            .setItems(names.toTypedArray()) { _, choice ->
                if (choice >= Way.entries.size) return@setItems show("Then this phone's sound didn't reach them in any way. Nothing was changed.")
                settings.edit().putInt("way", choice).apply()
                show("Saved. Relay will use number ${Way.of(choice).name.lowercase()} for every call from now on." +
                    if (Way.of(choice).microphoneOff) "" else " This way keeps your microphone on, so they can also hear the room around you.")
            }.setCancelable(false).show()
    }

    private fun show(text: String) {
        if (message.text.toString() != text) message.text = text
        check.text = if (waiting == null) "Check this phone" else "Try the call again"
    }

    private fun screen(): View {
        val space = (20 * resources.displayMetrics.density).toInt()
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        fun <T : View> add(view: T) = view.also { list.addView(it, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = space / 2 }) }
        fun text(words: String, size: Float) = add(TextView(this).apply { text = words; textSize = size })
        fun button(words: String, press: () -> Unit) = add(Button(this).apply { text = words; isAllCaps = false; setOnClickListener { press() } })

        text("Relay Phone", 28f)
        text("Relay makes calls from your own number. Plan a call on Relay's website on this phone, then press its call button.", 16f)
        // This address tells the website that the app is on this phone.
        button("Open Relay") { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("$SITE/dashboard?app=1"))) }
        check = button("Check this phone") { checking = true; go() }
        button("Choose Relay's voice") { if (!CallService.busy) chooseVoice() }
        hangUp = button("Hang up") { CallService.hangUp() }.apply { visibility = View.GONE }
        soundCheck = add(CheckBox(this).apply { text = "Make the next call a sound check, if people can't hear Relay. It says up to four numbers, and you choose the one they heard." })
        add(CheckBox(this).apply {
            text = "Test: Google's live voice. After the other person agrees to notes, Google hears the call and answers. In its free version people at Google may listen, so only call someone who knows about this test."
            isChecked = usesLiveVoice(context)
            setOnCheckedChangeListener { _, on -> settings.edit().putBoolean("live", on).apply() }
        })
        message = text("Press Check this phone before your first call. It doesn't call anyone.", 17f)
        message.accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE

        return ScrollView(this).apply {
            addView(list)
            setOnApplyWindowInsetsListener { view, insets ->
                val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                view.setPadding(bars.left + space, bars.top + space, bars.right + space, bars.bottom + space)
                insets
            }
        }
    }

    private companion object { val FOLLOW = Any() }
}
