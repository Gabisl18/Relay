package com.relay.phone

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Bundle
import android.os.IBinder
import android.os.SystemClock
import android.telecom.TelecomManager
import android.util.Log
import kotlin.concurrent.thread

/** Runs one call. As a foreground service, it keeps listening while the Phone app is on the screen. */
class CallService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val plan = next
        next = null
        val channel = NotificationChannel("calls", "Calls", NotificationManager.IMPORTANCE_LOW)
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        startForeground(1, Notification.Builder(this, "calls").setSmallIcon(android.R.drawable.stat_sys_phone_call)
            .setContentTitle("Relay is on a call").setContentIntent(open).build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        if (plan == null) stopSelf()
        else thread(name = "relay-talk") {
            status = try { call(plan) } catch (e: Exception) { Log.w(TAG, "the call failed", e); "The call stopped: ${e.message}" }
            busy = false
            stopSelf()
        }
        return START_NOT_STICKY
    }

    private fun call(plan: Plan): String {
        val server = RelayServer(plan.callId, plan.key)
        var phone: PhoneVoice? = null
        var live: LiveVoice? = null
        var reason: String? = null
        try {
            status = "Getting ready…"
            val helper = Helper.connect(this).also { sound = it }
            val speaker = chosenSpeaker(this)?.ifEmpty { null } ?: plan.voice
            phone = PhoneVoice(this, chosenSpeaker(this) ?: plan.voice)
            val opening = Opening(plan.intro, plan.words)
            // The website refuses accounts that can't use it. Then the phone's voice makes the whole call.
            val google = if (usesLiveVoice(this) && !soundCheck) OpeningVoice(opening) { server.voice(it, speaker) }.takeIf { it.make(opening.ai) != null } else null
            if (google != null) live = LiveVoice { server.liveKey(speaker) }
            val line = PhoneLine(helper, helper.start(way.ordinal), phone, if (soundCheck) Way.entries.map { it.words } + CHECKED + plan.intro else opening.words + plan.intro + SORRY + MOMENT, google, live, live?.let { Notes(server::save) }) { status = it }
            getSystemService(TelecomManager::class.java).placeCall(Uri.fromParts("tel", plan.number, null), Bundle())
            status = "Calling ${plan.name}…"
            while (true) {
                val (step, problem) = helper.status()
                if (step == "live") break
                if (step == "ended") return problem.ifEmpty { "Nobody answered." }
                SystemClock.sleep(150)
            }
            live?.connect()
            val result = if (soundCheck) checkSound(line, plan.intro) else converse(line, plan.intro, plan.words) { server.say(it, live != null) }
            askWhatTheyHeard = result == CHECK_OVER
            reason = result.reason
            return helper.status()[1].ifEmpty { result.message }
        } finally {
            runCatching { sound?.hangUp() }
            live?.close()
            phone?.close()
            status = "Relay is writing the summary…"
            // The website shows the summary, or returns the credit if nobody talked.
            runCatching { server.end(reason) }.onFailure { Log.w(TAG, "the website wasn't told that the call ended: ${it.message}") }
        }
    }

    companion object {
        @Volatile var status = ""
        @Volatile var busy = false
            private set
        @Volatile private var sound: ICallSound? = null
        @Volatile private var next: Plan? = null
        @Volatile private var way = Way.ONE
        @Volatile private var soundCheck = false
        /** After a sound check, the screen asks which number the other person heard. */
        @Volatile var askWhatTheyHeard = false

        fun start(context: Context, plan: Plan, way: Way, soundCheck: Boolean) {
            if (busy) return
            busy = true
            next = plan
            this.way = way
            this.soundCheck = soundCheck
            askWhatTheyHeard = false
            try {
                context.startForegroundService(Intent(context, CallService::class.java))
            } catch (e: RuntimeException) {
                busy = false
                throw e
            }
        }

        fun hangUp() { runCatching { sound?.hangUp() } }
    }
}
