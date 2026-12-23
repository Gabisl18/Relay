package com.relay.phone

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.net.Uri
import android.util.Log
import org.json.JSONObject

/** A call that waits for its time. The website knows it too, and can cancel it. */
class LaterCall(val callId: String, val key: String, val name: String, val at: Long)

private const val MINUTE = 60_000L
/** The website refuses a later start too. */
const val LATEST_MS = 30 * MINUTE

enum class Due { WAIT, NOW, TRY_AGAIN, TOO_LATE }

/** The user is on another call: placing a new one would put that person on hold. */
fun dueNow(at: Long, now: Long, onAnotherCall: Boolean) = when {
    now < at - MINUTE / 2 -> Due.WAIT
    now > at + LATEST_MS -> Due.TOO_LATE
    onAnotherCall -> Due.TRY_AGAIN
    else -> Due.NOW
}

/** The scheduled calls on this phone, and their alarms. */
class Later(private val context: Context) {
    private val saved = context.getSharedPreferences("later", Context.MODE_PRIVATE)
    private val alarms = context.getSystemService(AlarmManager::class.java)
    private val notices = context.getSystemService(NotificationManager::class.java)

    fun all() = saved.all.mapNotNull { (id, text) -> runCatching { JSONObject(text as String).let { LaterCall(id, it.getString("key"), it.getString("name"), it.getLong("at")) } }.getOrNull() }.sortedBy { it.at }
    fun find(callId: String) = all().firstOrNull { it.callId == callId }

    fun add(call: LaterCall) {
        saved.edit().putString(call.callId, JSONObject().put("key", call.key).put("name", call.name).put("at", call.at).toString()).apply()
        setAlarm(call, call.at)
    }

    fun remove(callId: String) {
        saved.edit().remove(callId).apply()
        alarms.cancel(ring(callId))
        notices.cancel(callId, NOTICE)
    }

    /** Alarms are forgotten when the phone restarts, or the app is updated. */
    fun setAll() = all().forEach { setAlarm(it, maxOf(it.at, System.currentTimeMillis() + 5_000)) }

    private fun setAlarm(call: LaterCall, at: Long) = alarms.setAlarmClock(AlarmManager.AlarmClockInfo(at, open(call.callId)), ring(call.callId))

    private fun ring(callId: String) = PendingIntent.getBroadcast(context, 0, Intent(context, LaterAlarm::class.java).setData(address(callId)), PendingIntent.FLAG_IMMUTABLE)
    private fun open(callId: String) = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java).setData(address(callId)), PendingIntent.FLAG_IMMUTABLE)
    private fun address(callId: String) = Uri.parse("relay://later/$callId")

    fun onAnotherCall() = CallService.busy || context.getSystemService(AudioManager::class.java).mode != AudioManager.MODE_NORMAL

    /** The time has come. When the phone is locked, the notification opens the app, which calls. Otherwise the user taps it. */
    fun due(callId: String) {
        val call = find(callId) ?: return
        val now = System.currentTimeMillis()
        val due = dueNow(call.at, now, onAnotherCall())
        Log.i(TAG, "a scheduled call: $due")
        when (due) {
            Due.WAIT -> setAlarm(call, call.at)
            Due.TRY_AGAIN -> setAlarm(call, now + 2 * MINUTE)
            Due.TOO_LATE -> {
                remove(callId)
                notices.notify(callId, NOTICE, notice("Relay didn't call ${call.name}", "It was more than 30 minutes late. You can call from Relay's website.", callId).build())
            }
            Due.NOW -> notices.notify(callId, NOTICE, notice("Time to call ${call.name}", "Tap to let Relay call now.", callId)
                .setFullScreenIntent(open(callId), true).setCategory(Notification.CATEGORY_ALARM).setTimeoutAfter(call.at + LATEST_MS - now).build())
        }
    }

    private fun notice(title: String, words: String, callId: String): Notification.Builder {
        notices.createNotificationChannel(NotificationChannel("later", "Scheduled calls", NotificationManager.IMPORTANCE_HIGH))
        return Notification.Builder(context, "later").setSmallIcon(android.R.drawable.ic_menu_call).setContentTitle(title).setContentText(words)
            .setContentIntent(open(callId)).setAutoCancel(true)
    }

    private companion object { const val NOTICE = 2 }
}

class LaterAlarm : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val callId = intent.data?.takeIf { it.host == "later" }?.lastPathSegment
        if (callId != null) Later(context).due(callId)
        else if (intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) Later(context).setAll()
    }
}
