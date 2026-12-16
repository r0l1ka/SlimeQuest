package com.rolika.slimequest.root

import android.os.Process
import com.rolika.slimequest.tracking.SystemTracking
import io.eiren.util.logging.LogManager
import kotlin.concurrent.thread

/**
 * Keeps the threads that carry the trackers on the processor cores of the app in front.
 *
 * When another app is in front, the system moves SlimeQuest to the cores that all background apps share.
 * While Virtual Desktop streams, they are so busy that the trackers were updated 13-28 times a second with
 * pauses up to 0.4 s, instead of 76 times (Quest Pro, v2.7). A higher thread priority alone did not help.
 *
 * Only the few threads between the trackers and the apps are moved; the rest of SlimeQuest (the interface
 * above all) stays where the system put it. The system moves all threads back whenever it changes what is in
 * front, up to 11 times a minute in a game. So a small root process (`sq_tracking cores`, see
 * slimequest/native/src/cores.cpp) looks 20 times a second and moves them again at once.
 */
object TrackingCores {
	/** Beginnings of thread names; Linux keeps the first 15 characters of a name. */
	private val THREADS = listOf("VRServer", "Sensors UDP", "SlimeQuest-Ques", "SlimeQuest-Syst")
	private const val CHECK_MS = 1_000L

	/** After the helper stopped: the headset may have no such group of cores, or root may be gone. */
	private const val RETRY_MS = 15_000L

	@Volatile
	private var started = false

	/** [wanted] says whether to do it now (root is there and the user lets SlimeQuest run in the background). */
	@Synchronized
	fun start(wanted: () -> Boolean) {
		if (started) return
		started = true
		thread(name = "SlimeQuest-Cores", isDaemon = true) {
			while (true) {
				if (wanted()) {
					try {
						runHelper(wanted)
					} catch (e: Exception) {
						LogManager.warning("[SlimeQuest] Tracking cores: $e")
					}
					if (wanted()) Thread.sleep(RETRY_MS)
				}
				Thread.sleep(CHECK_MS)
			}
		}
	}

	/** Runs the helper until it stops or is no longer [wanted]. It also stops by itself when this app is gone. */
	private fun runHelper(wanted: () -> Boolean) {
		val names = THREADS.joinToString(" ") { RootShell.quote(it) }
		val p = ProcessBuilder("su", "-c", "exec ${SystemTracking.HELPER} cores ${Process.myPid()} $names")
			.redirectErrorStream(true)
			.start()
		thread(name = "SlimeQuest-Cores-Log", isDaemon = true) {
			runCatching { p.inputStream.bufferedReader().forEachLine { LogManager.info("[SlimeQuest] Tracking cores: $it") } }
		}
		while (p.isAlive && wanted()) Thread.sleep(CHECK_MS)
		if (p.isAlive) p.destroy() else LogManager.warning("[SlimeQuest] Tracking cores: the helper stopped (exit ${p.exitValue()})")
	}
}
