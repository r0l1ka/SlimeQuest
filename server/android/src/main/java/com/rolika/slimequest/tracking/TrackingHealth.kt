package com.rolika.slimequest.tracking

import com.rolika.slimequest.battery.BatterySummary
import dev.slimevr.VRServer
import dev.slimevr.tracking.trackers.Tracker
import io.eiren.util.logging.LogManager

/**
 * Sets how fast the server loop runs and writes down where trackers got stuck.
 *
 * Once a minute, if something was wrong, one line goes to the log: the longest pauses of the server loop and
 * of the thread that receives the trackers, and the longest silence of each tracker. Together they tell the
 * cause: if all trackers were silent while both threads ran, it was the network.
 */
class TrackingHealth(private val server: VRServer) {
	private var lastTickNs = 0L
	private var windowNs = 0L
	private var ticks = 0
	private var longestTickNs = 0L
	private var worn: List<Tracker> = emptyList()
	private var wornNs = 0L

	/** Longest silence of a tracker in this minute, in ms, by its name. */
	private val silences = HashMap<String, Long>()

	/** Since when no tracker at all has sent anything, and the longest such time in this minute. */
	private var longestAllMs = 0L

	/** VRServer thread, every tick. */
	fun onTick() {
		val now = System.nanoTime()
		if (lastTickNs != 0L) longestTickNs = maxOf(longestTickNs, now - lastTickNs)
		lastTickNs = now
		ticks++
		if (now - wornNs > 1_000_000_000L) {
			wornNs = now
			worn = server.allTrackers.filter { BatterySummary.isPhysical(it) && BatterySummary.isConnected(it) }
			server.tickIntervalNs = if (worn.isEmpty()) IDLE_TICK_NS else TICK_NS
		}
		if (worn.isNotEmpty()) {
			val nowMs = System.currentTimeMillis()
			var least = Long.MAX_VALUE
			for (t in worn) {
				val silent = nowMs - t.timeAtLastUpdate
				least = minOf(least, silent)
				if (silent > SILENCE_MS && silent > (silences[t.name] ?: 0L)) silences[t.name] = silent
			}
			longestAllMs = maxOf(longestAllMs, least)
		}
		if (windowNs == 0L) windowNs = now
		if (now - windowNs >= REPORT_NS) report(now)
	}

	private fun report(now: Long) {
		val receiverMs = server.trackersServer.longestTurnMs
		server.trackersServer.longestTurnMs = 0
		val tickMs = longestTickNs / 1_000_000
		if (worn.isNotEmpty() && (tickMs > SILENCE_MS || receiverMs > RECEIVER_MS || silences.isNotEmpty())) {
			val rate = ticks * 1_000_000_000L / (now - windowNs)
			val list = silences.entries.sortedByDescending { it.value }.joinToString { "${it.key} ${it.value}" }
			LogManager.info(
				"[SlimeQuest] Tracking health: loop $rate/s, longest pauses in ms: loop $tickMs, receiver $receiverMs, all trackers $longestAllMs" +
					if (list.isEmpty()) "" else "; trackers: $list",
			)
		}
		windowNs = now
		ticks = 0
		longestTickNs = 0
		longestAllMs = 0
		silences.clear()
	}

	private companion object {
		/** 125 times a second: at least once for every frame of a 120 Hz app. */
		const val TICK_NS = 8_000_000L

		/** Without trackers only the interface looks at the skeleton. */
		const val IDLE_TICK_NS = 20_000_000L
		const val REPORT_NS = 60_000_000_000L
		const val SILENCE_MS = 100L

		/** The receiver waits up to 250 ms for a packet. */
		const val RECEIVER_MS = 300L
	}
}
