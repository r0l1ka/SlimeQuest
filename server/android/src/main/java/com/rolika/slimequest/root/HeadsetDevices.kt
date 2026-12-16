package com.rolika.slimequest.root

import io.eiren.util.logging.LogManager

/**
 * The controllers paired with the headset, for the Information & Status page.
 *
 * Read with the system's own tool `trackinginterface_cli ls` (needs root), which lists each controller
 * as `[Device <id> serial= model=7001(7001) … handedness=Right battery=34% …]`. Only the hand and the
 * model number are kept: device ids, serials and battery are not needed there.
 * (Checked on a Quest Pro, Horizon OS v2.7)
 */
object HeadsetDevices {
	data class Controller(val hand: String, val model: Int)

	private const val CLI = "/system_ext/bin/trackinginterface_cli"
	private val HAND = Regex("""handedness=(Left|Right)""")
	private val MODEL = Regex("""model=(\d+)""")

	/** Left first, then right; empty until read (or without root). */
	@Volatile
	var controllers: List<Controller> = emptyList()
		private set

	/** Reads the list again, as root. Never on the main or JS bridge threads: `su` can block. */
	fun refresh() {
		if (!RootShell.isAvailable()) return
		val r = RootShell.run("$CLI ls", timeoutMs = 5_000)
		if (!r.ok) {
			LogManager.info("[SlimeQuest] Controllers: can't list them (exit ${r.exitCode})")
			return
		}
		controllers = parse(r.stdout)
	}

	internal fun parse(text: String): List<Controller> = text.lines()
		.mapNotNull { line ->
			val hand = HAND.find(line)?.groupValues?.get(1)?.lowercase() ?: return@mapNotNull null
			val model = MODEL.find(line)?.groupValues?.get(1)?.toIntOrNull() ?: return@mapNotNull null
			Controller(hand, model)
		}
		.sortedBy { if (it.hand == "left") 0 else 1 }
}
