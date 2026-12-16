@file:JvmName("Main")

package dev.slimevr.android

import android.content.Context
import android.net.wifi.WifiManager
import dev.slimevr.Keybinding
import dev.slimevr.VRServer
import dev.slimevr.android.serial.AndroidSerialHandler
import dev.slimevr.android.tracking.trackers.hid.AndroidHIDManager
import dev.slimevr.config.ConfigManager
import dev.slimevr.tracking.trackers.Tracker
import io.eiren.util.logging.LogManager
import java.io.File
import kotlin.concurrent.thread
import kotlin.system.exitProcess

lateinit var vrServer: VRServer
	private set
val vrServerInitialized: Boolean
	get() = ::vrServer.isInitialized

private var startAsked = false

/** SlimeQuest: from the window or from [ForegroundService] without a window, whichever comes first. */
@Synchronized
fun startVRServer(from: Context) {
	if (startAsked) return
	startAsked = true
	val context = from.applicationContext
	thread(start = true, name = "Main VRServer Thread") {
		try {
			LogManager.initialize(context.filesDir)
		} catch (e1: java.lang.Exception) {
			e1.printStackTrace()
		}

		try {
			val configPath = File(context.filesDir, "vrconfig.yml").absolutePath
			val configManager = ConfigManager(configPath)
			configManager.loadConfig()

			vrServer = VRServer(
				configManager = configManager,
				serialHandlerProvider = { _ -> AndroidSerialHandler(context) },
				acquireMulticastLock = {
					val wifi = context.getSystemService(Context.WIFI_SERVICE) as WifiManager
					val lock = wifi.createMulticastLock("slimevr-jmdns-multicast-lock")
					lock.setReferenceCounted(true)
					lock.acquire()
				},
			)
			vrServer.start()

			// SlimeQuest additions (hotspot, trackers in Home and other apps, battery)
			com.rolika.slimequest.SlimeQuest.start(context, vrServer)

			// Start service for USB HID trackers
			val androidHidManager = AndroidHIDManager(
				"Sensors HID service",
				{ tracker: Tracker -> vrServer.registerTracker(tracker) },
				context,
			)
			androidHidManager.start()

			Keybinding(vrServer)
			vrServer.join()
			LogManager.closeLogger()
			exitProcess(0)
		} catch (e: Throwable) {
			e.printStackTrace()
			exitProcess(1)
		}
	}
}
