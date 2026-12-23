package com.relay.phone

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.SystemClock
import android.util.Log
import kotlin.concurrent.thread

/**
 * Developers only: how fast a human voice is with nothing on the screen, as during a call. It plays no sound.
 * Start it with: adb shell am start-foreground-service -n com.relay.phone/.VoiceSpeed --es speaker Zoey
 */
class VoiceSpeed : Service() {
    private fun note(text: String) = Log.i("RelayPretend", text)
    override fun onBind(intent: Intent) = null

    override fun onStartCommand(intent: Intent, flags: Int, id: Int): Int {
        getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel("test", "Tests", NotificationManager.IMPORTANCE_LOW))
        startForeground(9, Notification.Builder(this, "test").setSmallIcon(R.drawable.ic_relay).setContentTitle("Testing the voice's speed").build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE)
        thread {
            try { measure(intent.getStringExtra("speaker") ?: "Zoey") } catch (e: Exception) { note("PROBLEM $e") }
            note("done")
            stopSelf()
        }
        return START_NOT_STICKY
    }

    private fun measure(name: String) {
        val speaker = SPEAKERS.first { it.name == name }
        val began = SystemClock.elapsedRealtime()
        if (!VoiceFiles(this).has(speaker)) { VoiceFiles(this).download(speaker) {}; note("downloaded in ${SystemClock.elapsedRealtime() - began} ms") }
        val start = SystemClock.elapsedRealtime()
        val voice = HumanVoice(this, speaker)
        note("voice ready after ${SystemClock.elapsedRealtime() - start} ms")
        for (round in 1..3) for (words in listOf("Sure, that works for me.", "Oh nice, sushi it is! What time were you thinking, maybe around seven?",
            "Hi, I'm an AI assistant calling on behalf of Dana. I'm calling about dinner tomorrow night, and whether you'd rather cook or order something in.")) {
            val asked = SystemClock.elapsedRealtime()
            var first = 0L
            var late = 0L // How long a listener would have waited in the middle.
            var size = 0
            var loudest = 0
            voice.speak(words) {
                val now = SystemClock.elapsedRealtime() - asked
                if (first == 0L) first = now
                late = maxOf(late, now - first - size / 32)
                size += it.size
                loudest = maxOf(loudest, loudness(it))
            }
            note("round $round: first sound $first ms, all ${SystemClock.elapsedRealtime() - asked} ms for ${size / 32} ms of speech, late by $late ms, loudest $loudest")
        }
        voice.close()
    }
}
