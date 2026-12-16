package com.rolika.slimequest.tracking

import android.os.Build
import com.rolika.slimequest.root.MagiskModule
import dev.slimevr.VRServer
import dev.slimevr.tracking.trackers.DeviceOrigin
import dev.slimevr.tracking.trackers.Tracker
import dev.slimevr.tracking.trackers.TrackerPosition
import dev.slimevr.tracking.trackers.TrackerStatus
import io.eiren.util.logging.LogManager
import io.github.axisangles.ktmath.Quaternion
import io.github.axisangles.ktmath.Vector3
import kotlin.concurrent.thread

/**
 * The headset's and controllers' poses from the system tracking of Horizon OS, fed into SlimeVR: the
 * headset as its HMD, the controllers as the hands. This is the part SteamVR plays on PC; apps and
 * games are not needed for it. Hand tracking is not used.
 *
 * The poses come from `bin/sq_tracking` of the SlimeQuest Magisk module (source:
 * slimequest/native/src/tracking.cpp), run as root. It reads the poses that the system's tracking
 * service shares with Home and other system parts. It only reads, and it stops by itself when the
 * tracking service's memory doesn't look as expected (after a system update). Its output is one line
 * per sample, read here.
 *
 * The system tracking, like SlimeVR, uses +Y up and -Z forward, but its origin is where tracking
 * started. The poses are moved into the play area the user set up (the boundary, OpenXR's STAGE space,
 * which the helper reads from the boundary service): the floor at y = 0, the origin at the centre of the
 * play area, facing as it does. Until the play area is known, the poses stay as they are.
 */
class SystemTracking(private val server: VRServer) {
	/** The play area in the tracking coordinates: its centre on the floor, its rotation, and its size. */
	data class Zone(val rotation: Quaternion, val position: Vector3, val width: Float, val depth: Float) {
		private val inverse = rotation.inv()

		/** A position in the tracking coordinates, in the play area's coordinates. */
		fun position(p: Vector3): Vector3 = inverse.sandwich(p - position)

		/** A rotation in the tracking coordinates, in the play area's coordinates. */
		fun rotation(q: Quaternion): Quaternion = inverse * q
	}

	/** The play area the poses are moved into; null until the boundary service has told it. */
	@Volatile
	var zone: Zone? = null
		private set

	enum class State(val web: String) {
		OFF("off"),

		/** The helper is starting or looking for the tracking service. */
		STARTING("starting"),

		/** New headset poses are coming in. */
		RUNNING("running"),

		/** No new headset pose for a while: the headset is off the face or asleep. */
		IDLE("idle"),

		/** The tracking service's memory doesn't look as expected: an unknown system version. */
		UNSUPPORTED("unsupported"),

		/** The helper stopped; it is started again after a pause. */
		FAILED("failed"),
	}

	/** One device of the system tracking: its SlimeVR tracker (made on its first pose) and counters. */
	private class Source(val tag: Char, val position: TrackerPosition, val kind: String, val displayName: String) {
		var tracker: Tracker? = null
		var samples = 0
		var rate = 0

		@Volatile
		var lastPoseMs = 0L

		fun seenWithin(ms: Long, now: Long = System.currentTimeMillis()) = now - lastPoseMs < ms
	}

	/** A headset pose as given to SlimeVR, with the system's time for it (CLOCK_MONOTONIC, ns). */
	class HeadPose(val timeNs: Long, val position: Vector3, val rotation: Quaternion)

	/** The latest one. */
	@Volatile
	var headPose: HeadPose? = null
		private set

	private val head = Source('H', TrackerPosition.HEAD, "HMD", "HMD")
	private val leftController = Source('L', TrackerPosition.LEFT_HAND, "Controller", "Left controller")
	private val rightController = Source('R', TrackerPosition.RIGHT_HAND, "Controller", "Right controller")
	private val sources = listOf(head, leftController, rightController)

	@Volatile
	var state: State = State.OFF
		private set

	/** New headset poses per second, over the last second. */
	val rate: Int get() = if (state == State.RUNNING) head.rate else 0

	/** Controllers that sent a pose in the last two seconds. */
	val controllers: Int
		get() = listOf(leftController, rightController).count { it.seenWithin(2_000) }

	/** True while SlimeVR gets its HMD from here. */
	val isActive: Boolean
		get() = state == State.RUNNING || state == State.IDLE

	@Volatile
	private var process: Process? = null

	@Volatile
	private var running = false

	private var rateWindowStartMs = 0L
	private var lastError: String? = null

	/** Starts the helper (once); it keeps running and is started again if it stops. */
	@Synchronized
	fun start() {
		if (running) return
		running = true
		state = State.STARTING
		thread(name = "SlimeQuest-SystemTracking", isDaemon = true) { runLoop() }
	}

	@Synchronized
	fun stop() {
		running = false
		process?.destroy()
		state = State.OFF
	}

	private fun runLoop() {
		var pauseMs = RESTART_PAUSE_MS
		while (running) {
			state = State.STARTING
			val startedMs = System.currentTimeMillis()
			val exit = runHelper()
			if (!running) break
			if (exit == EXIT_UNSUPPORTED) {
				state = State.UNSUPPORTED
				LogManager.warning("[SlimeQuest] System tracking: this system version is not supported, stopped")
				running = false
				break
			}
			state = State.FAILED
			// A helper that ran for a while starts again soon; one that keeps failing, less and less often.
			pauseMs = if (System.currentTimeMillis() - startedMs > 60_000) RESTART_PAUSE_MS else (pauseMs * 2).coerceAtMost(MAX_PAUSE_MS)
			LogManager.info("[SlimeQuest] System tracking: helper stopped (exit $exit), starting again in ${pauseMs / 1000} s")
			Thread.sleep(pauseMs)
		}
	}

	/** Runs the helper until it exits; returns its exit code (-1 when it could not be started). */
	private fun runHelper(): Int {
		val p = try {
			ProcessBuilder("su", "-c", "exec $HELPER $RATE_HZ").start()
		} catch (e: Exception) {
			LogManager.warning("[SlimeQuest] System tracking: cannot start the helper: $e")
			return -1
		}
		process = p
		thread(name = "SlimeQuest-SystemTracking-Err", isDaemon = true) {
			runCatching {
				p.errorStream.bufferedReader().forEachLine { LogManager.warning("[SlimeQuest] System tracking: $it") }
			}
		}
		try {
			p.inputStream.bufferedReader().forEachLine { line ->
				if (!running) return@forEachLine
				runCatching { handle(line) }.onFailure { LogManager.warning("[SlimeQuest] System tracking: bad line '$line': $it") }
			}
		} catch (_: Exception) {
			// The process was stopped.
		}
		return try {
			p.waitFor()
		} catch (_: InterruptedException) {
			-1
		} finally {
			process = null
		}
	}

	private fun handle(line: String) {
		when (line.firstOrNull()) {
			'P' -> onPose(line)

			'S' -> if (line.getOrNull(2) == head.tag && state == State.RUNNING) state = State.IDLE

			'Z' -> onZone(line)

			'E' -> {
				val message = line.drop(2)
				if (message != lastError) {
					lastError = message
					LogManager.warning("[SlimeQuest] System tracking: $message")
				}
			}

			'I' -> LogManager.info("[SlimeQuest] System tracking: ${line.drop(2)}")
		}
	}

	/** "Z <qx> <qy> <qz> <qw> <px> <py> <pz> <width> <depth>", or "Z -" when it can't be read. */
	private fun onZone(line: String) {
		val f = line.split(' ')
		if (f.size < 10) {
			// Keep the last known play area: the boundary service may just be restarting.
			LogManager.info("[SlimeQuest] System tracking: the play area can't be read")
			return
		}
		val next = Zone(
			rotation = Quaternion(f[4].toFloat(), f[1].toFloat(), f[2].toFloat(), f[3].toFloat()).unit(),
			position = Vector3(f[5].toFloat(), f[6].toFloat(), f[7].toFloat()),
			width = f[8].toFloat(),
			depth = f[9].toFloat(),
		)
		if (next != zone) {
			LogManager.info(
				"[SlimeQuest] System tracking: play area %.2f × %.2f m, floor at %.2f m".format(next.width, next.depth, next.position.y),
			)
			logHeadHeight = true
		}
		// The feet are held above the floor measured by the last full reset: it has to move with the poses,
		// or the legs are pushed up (or sink) by as much as the floor changed.
		val lower = next.position.y - (zone?.position?.y ?: 0f)
		zone = next
		if (lower != 0f) server.queueTask { server.humanPoseManager.skeleton.legTweaks.moveFloorLevel(-lower) }
	}

	/** Set when the play area changes: the next headset pose is written to the log, to check the floor. */
	@Volatile
	private var logHeadHeight = false

	/** "P <dev> <t_ns> <status> <qx> <qy> <qz> <qw> <px> <py> <pz>" */
	private fun onPose(line: String) {
		val f = line.split(' ')
		if (f.size < 11) return
		val source = sources.firstOrNull { it.tag == f[1].firstOrNull() } ?: return
		val status = f[3].toInt()
		var rotation = Quaternion(f[7].toFloat(), f[4].toFloat(), f[5].toFloat(), f[6].toFloat())
		var position = Vector3(f[8].toFloat(), f[9].toFloat(), f[10].toFloat())
		zone?.let {
			rotation = it.rotation(rotation)
			position = it.position(position)
			if (source === head && logHeadHeight) {
				logHeadHeight = false
				LogManager.info(
					"[SlimeQuest] System tracking: headset %.2f m above the floor, %.2f m from the play area centre".format(
						position.y,
						kotlin.math.hypot(position.x, position.z),
					),
				)
			}
		}
		val now = System.currentTimeMillis()
		update(source, status, position, rotation)
		if (source === head && status and POSITION_VALID != 0) headPose = HeadPose(f[2].toLong(), position, rotation)
		source.lastPoseMs = now
		source.samples++

		if (source === head && state != State.RUNNING) {
			if (state == State.STARTING) LogManager.info("[SlimeQuest] System tracking: receiving poses from the system")
			state = State.RUNNING
			lastError = null
		}
		if (now - rateWindowStartMs >= 1000) {
			sources.forEach {
				it.rate = it.samples
				it.samples = 0
			}
			rateWindowStartMs = now
		}
	}

	@Synchronized
	private fun update(source: Source, status: Int, position: Vector3, rotation: Quaternion) {
		val t = source.tracker ?: create(source)
		t.status = if (status and ORIENTATION_TRACKED != 0) TrackerStatus.OK else TrackerStatus.OCCLUDED
		if (status and POSITION_VALID != 0) t.position = position
		if (status and ORIENTATION_VALID != 0) t.setRotation(rotation)
		t.dataTick()
	}

	private fun create(source: Source): Tracker {
		val d = server.deviceManager.createDevice(
			// TODO(slimequest): add a SLIMEQUEST origin to core; STEAMVR is the closest role (a driver giving the HMD).
			DeviceOrigin.STEAMVR,
			source.displayName,
			null,
			// Shown as the tracker's type in SlimeVR, for example "SlimeQuest - Quest Pro HMD".
			"SlimeQuest - ${Build.MODEL} ${source.kind}",
		)
		server.deviceManager.addDevice(d)
		val t = Tracker(
			device = d,
			id = VRServer.getNextLocalTrackerId(),
			name = "SlimeQuest system ${source.displayName}",
			displayName = source.displayName,
			trackerNum = 0,
			trackerPosition = source.position,
			hasRotation = true,
			hasPosition = true,
			userEditable = true,
			isComputed = true,
			allowReset = false,
			usesTimeout = true,
		)
		d.trackers[0] = t
		server.registerTracker(t)
		source.tracker = t
		LogManager.info("[SlimeQuest] System tracking: added ${source.displayName}")
		return t
	}

	companion object {
		const val HELPER = "${MagiskModule.PATH}/bin/sq_tracking"
		/** The server loop takes a pose every 8 ms; a few more keep the newest one fresh. */
		private const val RATE_HZ = 150
		private const val EXIT_UNSUPPORTED = 3
		private const val RESTART_PAUSE_MS = 2_000L
		private const val MAX_PAUSE_MS = 60_000L

		// Status bits of the system tracking (the same as VrApi's tracking status).
		private const val ORIENTATION_TRACKED = 1
		private const val ORIENTATION_VALID = 4
		private const val POSITION_VALID = 8
	}
}
