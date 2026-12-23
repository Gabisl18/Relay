package com.relay.phone

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.View
import android.view.WindowInsets
import android.widget.Button
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import kotlin.concurrent.thread
import rikka.shizuku.Shizuku

/** The website opens this screen with one planned call. It checks the phone, then starts the call. */
class MainActivity : Activity() {
    private val main = Handler(Looper.getMainLooper())
    private val settings by lazy { getSharedPreferences("relay", MODE_PRIVATE) }
    private lateinit var message: TextView
    private lateinit var otherMethod: CheckBox
    private lateinit var check: Button
    private lateinit var answered: Button
    private lateinit var hangUp: Button
    private var waiting: RelayServer? = null // The call from the website, until it starts.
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
        if (needed().isEmpty()) go() else show("Relay needs the Phone and Microphone permissions to talk on a call. You can allow them in the phone's Settings.")
    }

    /** relay://call/ID, with the key for that call. */
    private fun take(intent: Intent) {
        val callId = intent.data?.takeIf { it.scheme == "relay" && it.host == "call" }?.lastPathSegment ?: return
        val key = intent.getStringExtra("key") ?: return
        intent.data = null // Opening the app again must not call again.
        intent.removeExtra("key")
        if (!Regex("[0-9a-f-]{36}").matches(callId) || !Regex("[0-9a-f]{64}").matches(key)) return
        if (CallService.busy) return show("Relay is already on a call.")
        waiting = RelayServer(callId, key)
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
            val plan = server.open()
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
            CallService.start(this, plan, otherMethod.isChecked)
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
            val voice = PhoneVoice(this)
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
        if (CallService.status.isNotEmpty() && (busy || answered.visibility == View.VISIBLE)) show(CallService.status)
        for (button in listOf(answered, hangUp)) button.visibility = if (busy) View.VISIBLE else View.GONE
        check.visibility = if (busy) View.GONE else View.VISIBLE
        if (busy) main.postDelayed(::follow, FOLLOW, 400)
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
        answered = button("They answered") { CallService.answered() }.apply { visibility = View.GONE }
        hangUp = button("Hang up") { CallService.hangUp() }.apply { visibility = View.GONE }
        otherMethod = add(CheckBox(this).apply { text = "Use the other sound method, if calls are silent" })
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
