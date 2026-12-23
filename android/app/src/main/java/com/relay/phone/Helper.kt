package com.relay.phone

import android.content.ComponentName
import android.content.Context
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.os.IBinder
import java.io.IOException
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import rikka.shizuku.Shizuku

/** Connects to CallSound, which Shizuku runs with extra permissions. */
object Helper {
    private var sound: ICallSound? = null

    /** What the user still has to do before a call, or null when it's ready. */
    fun missing(): String? = when {
        !Shizuku.pingBinder() -> "Shizuku isn't running. Open Shizuku, press Start, and come back."
        Shizuku.isPreV11() || Shizuku.getVersion() < 13 -> "Update Shizuku, then try again."
        Shizuku.checkSelfPermission() != PackageManager.PERMISSION_GRANTED -> "Allow Relay Phone in Shizuku."
        else -> null
    }

    /** Waits for the helper. Never call it on the main thread, which has to deliver the answer. */
    @Synchronized fun connect(context: Context): ICallSound {
        sound?.takeIf { it.asBinder().pingBinder() }?.let { return it }
        missing()?.let { throw IOException(it) }
        val found = CompletableFuture<ICallSound>()
        val version = context.packageManager.getPackageInfo(context.packageName, 0).lastUpdateTime / 1000 % Int.MAX_VALUE
        val place = Shizuku.UserServiceArgs(ComponentName(context.packageName, CallSound::class.java.name))
            .daemon(false).processNameSuffix("sound").tag("relay-sound").version(version.toInt()) // A new install never uses an old helper.
        Shizuku.bindUserService(place, object : ServiceConnection {
            override fun onServiceConnected(name: ComponentName, binder: IBinder?) {
                if (binder != null && binder.pingBinder()) found.complete(ICallSound.Stub.asInterface(binder))
            }
            override fun onServiceDisconnected(name: ComponentName) = Unit
        })
        return try {
            found.get(15, TimeUnit.SECONDS).also { sound = it }
        } catch (e: Exception) {
            throw IOException("Relay's helper didn't start. Restart Shizuku and try again.")
        }
    }
}
