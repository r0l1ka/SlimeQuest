package com.rolika.slimequest.fbt

import com.rolika.slimequest.battery.BatterySummary
import dev.slimevr.VRServer
import dev.slimevr.tracking.processor.Bone
import dev.slimevr.tracking.processor.BoneType
import dev.slimevr.tracking.processor.skeleton.HumanSkeleton
import dev.slimevr.tracking.trackers.DeviceOrigin
import dev.slimevr.tracking.trackers.Tracker
import dev.slimevr.tracking.trackers.TrackerPosition
import dev.slimevr.tracking.trackers.TrackerStatus
import io.eiren.util.logging.LogManager
import io.questfbt.host.Attach
import io.questfbt.host.QuestFbt
import io.questfbt.host.TrackerSource
import kotlin.concurrent.thread

/**
 * The SlimeVR trackers in QuestFBT, as source "slimequest".
 *
 * Every physical tracker that is assigned to a body part becomes a QuestFBT tracker attached to that
 * part. Its pose is the pose of its bone in SlimeVR's skeleton: the middle of the bone and the bone's
 * rotation. This is not where the tracker itself sits on the body (SlimeVR does not know that), but the
 * place it stands for. The space is SlimeVR's: the play area (STAGE) once the system tracking knows it,
 * which is what QuestFBT expects.
 *
 * Besides them it gives QuestFBT's body points ("body.*"): where SlimeVR sees the headset, so that a module
 * can line everything up with the headset its app sees, and the trackers SlimeVR would give SteamVR.
 *
 * The snapshot is taken on the VRServer thread every tick (at most ~125 a second). A writer thread sends it to
 * the source process, so a slow pipe can never hold up SlimeVR.
 */
class QuestFbtFeed(private val server: VRServer) {
	private data class Entry(val name: String, val attach: Attach, val label: String, val battery: Float?)

	/** What one entry is read from: the bone of a tracker the user wears, or a calculated point. */
	private class Part(
		val entry: Entry,
		val bone: Bone?,
		val point: Tracker?,
		/** It counts as tracked while one of these is. */
		val from: List<Tracker>,
		/** Its speed, null for the headset: that one is only for lining up. */
		val motion: Motion?,
	)

	/** [poses]: per entry position (3), rotation (4), linear (3) and angular velocity (3). */
	private class Frame(val entries: List<Entry>, val poses: Array<FloatArray>, val tracked: BooleanArray)

	private val lock = Object()
	private var latest: Frame? = null

	@Volatile
	private var source: TrackerSource? = null

	@Volatile
	private var running = false
	private var callbackAdded = false
	private var lastFrameNs = 0L

	/** VRServer thread only. */
	private var parts: List<Part> = emptyList()
	private var entries: List<Entry> = emptyList()
	private var partsOf: HumanSkeleton? = null
	private var partsNs = 0L

	@Volatile
	private var skeleton: HumanSkeleton? = null

	/** How many trackers SlimeQuest gives QuestFBT now. */
	@Volatile
	var trackerCount = 0
		private set

	/** Starts the source if it isn't running. Worker thread. */
	@Synchronized
	fun start(qfbt: QuestFbt) {
		if (running && source?.isOpen == true) return
		source?.close()
		val s = try {
			qfbt.openSource(SOURCE, object : TrackerSource.Listener {
				override fun onError(command: String, name: String?, message: String) {
					LogManager.warning("[SlimeQuest] QuestFBT source: $command ${name ?: ""}: $message")
				}

				override fun onClosed() {
					trackerCount = 0
				}
			})
		} catch (e: Exception) {
			LogManager.warning("[SlimeQuest] QuestFBT source: can't start: ${e.message}")
			return
		}
		source = s
		if (!callbackAdded) {
			callbackAdded = true
			// The callback only says which skeleton object is current (it fires when one is made, not every
			// frame), so the poses are read on every server tick.
			server.addSkeletonUpdatedCallback { skeleton = it }
			server.addOnTick { skeleton?.let { onSkeleton(it) } }
		}
		if (!running) {
			running = true
			thread(name = "SlimeQuest-QuestFBT", isDaemon = true) { writeLoop() }
		}
		LogManager.info("[SlimeQuest] QuestFBT source started")
	}

	@Synchronized
	fun stop() {
		source?.close()
		source = null
		trackerCount = 0
	}

	/** VRServer thread, every tick: snapshot of the assigned trackers and their bones. */
	private fun onSkeleton(skeleton: HumanSkeleton) {
		if (source?.isOpen != true) return
		val now = System.nanoTime()
		if (now - lastFrameNs < MIN_INTERVAL_NS) return
		lastFrameNs = now
		// Which trackers there are changes rarely; only the poses are read every time.
		if (skeleton !== partsOf || now - partsNs > PARTS_INTERVAL_NS) {
			partsOf = skeleton
			partsNs = now
			readParts(skeleton)
		}

		val tracked = BooleanArray(parts.size)
		val poses = Array(parts.size) { i ->
			val part = parts[i]
			val pose = FloatArray(13)
			val rot = if (part.bone != null) {
				val head = part.bone.getPosition()
				val tail = part.bone.getTailPosition()
				pose[0] = (head.x + tail.x) / 2
				pose[1] = (head.y + tail.y) / 2
				pose[2] = (head.z + tail.z) / 2
				part.bone.getGlobalRotation()
			} else {
				val p = part.point!!.position
				pose[0] = p.x
				pose[1] = p.y
				pose[2] = p.z
				part.point.getRotation()
			}
			pose[3] = rot.x
			pose[4] = rot.y
			pose[5] = rot.z
			pose[6] = rot.w
			tracked[i] = part.from.any { it.status == TrackerStatus.OK }
			part.motion?.let {
				it.add(now, pose)
				it.linear.copyInto(pose, 7)
				it.angular.copyInto(pose, 10)
			}
			pose
		}
		synchronized(lock) {
			latest = Frame(entries, poses, tracked)
			lock.notify()
		}
	}

	private fun readParts(skeleton: HumanSkeleton) {
		val old = parts.associateBy { it.entry.name }
		val next = ArrayList<Part>()
		val used = HashMap<String, Int>()
		for (t in server.allTrackers) {
			if (!BatterySummary.isPhysical(t) || !BatterySummary.isConnected(t)) continue
			val position = t.trackerPosition ?: continue
			val attach = ATTACH[position] ?: continue
			val bone = skeleton.getBone(BONE[position] ?: continue)
			// Two trackers on one body part: the second is "<part>_2", and so on.
			val n = (used[attach.wire] ?: 0) + 1
			used[attach.wire] = n
			val name = if (n == 1) attach.wire else "${attach.wire}_$n"
			val entry = Entry(name, attach, label(t), BatterySummary.levelOf(t))
			next += Part(entry, bone, null, listOf(t), old[name]?.motion ?: Motion())
		}
		skeleton.headTracker?.takeIf { it.hasPosition }?.let {
			next += Part(Entry(BODY_PREFIX + "head", Attach.NONE, "", null), null, it, listOf(it), null)
		}
		for ((point, computed, from) in steamVrTrackers(skeleton)) {
			val worn = from.filter { it.device?.origin != DeviceOrigin.STEAMVR }
			if (computed == null || worn.isEmpty()) continue
			val name = BODY_PREFIX + point
			next += Part(Entry(name, Attach.NONE, "", null), null, computed, worn, old[name]?.motion ?: Motion())
		}
		parts = next
		val list = next.map { it.entry }
		if (list != entries) entries = list // the same object while nothing changes: see writeLoop
	}

	/**
	 * SlimeVR's trackers for SteamVR and the user's trackers that turn each of them on: the same as
	 * SteamVRBridge.updateShareSettingsAutomatically() on the PC.
	 */
	private fun steamVrTrackers(s: HumanSkeleton): List<Triple<String, Tracker?, List<Tracker>>> = listOf(
		Triple("chest", s.computedChestTracker, listOfNotNull(s.upperChestTracker, s.chestTracker)),
		// Any tracker on the spine is enough for the waist.
		Triple("hip", s.computedHipTracker, listOfNotNull(s.upperChestTracker, s.chestTracker, s.waistTracker, s.hipTracker)),
		Triple("left_knee", s.computedLeftKneeTracker, listOfNotNull(s.leftUpperLegTracker)),
		Triple("right_knee", s.computedRightKneeTracker, listOfNotNull(s.rightUpperLegTracker)),
		Triple("left_foot", s.computedLeftFootTracker, listOfNotNull(s.leftLowerLegTracker, s.leftFootTracker)),
		Triple("right_foot", s.computedRightFootTracker, listOfNotNull(s.rightLowerLegTracker, s.rightFootTracker)),
		Triple("left_elbow", s.computedLeftElbowTracker, listOfNotNull(s.leftUpperArmTracker)),
		Triple("right_elbow", s.computedRightElbowTracker, listOfNotNull(s.rightUpperArmTracker)),
	)

	private fun label(t: Tracker): String {
		val text = t.customName?.takeIf { it.isNotBlank() } ?: t.displayName
		// QuestFBT keeps up to 47 bytes.
		var out = text.replace('\n', ' ')
		while (out.toByteArray(Charsets.UTF_8).size > 47) out = out.dropLast(1)
		return out
	}

	/** Writer thread: adds, removes and updates trackers, then sends the poses of the newest frame. */
	private fun writeLoop() {
		val sent = HashMap<String, Entry>()
		var lastSource: TrackerSource? = null
		var lastEntries: List<Entry>? = null
		val position = FloatArray(3)
		val orientation = FloatArray(4)
		val linear = FloatArray(3)
		val angular = FloatArray(3)
		while (running) {
			val frame = synchronized(lock) {
				while (latest == null) lock.wait(1_000)
				latest.also { latest = null }
			} ?: continue
			val s = source ?: continue
			if (!s.isOpen) continue
			if (s !== lastSource) {
				sent.clear() // a new source process starts with no trackers
				lastEntries = null
				lastSource = s
			}
			s.batch {
				if (frame.entries !== lastEntries) {
					lastEntries = frame.entries
					sendEntries(s, sent, frame.entries)
				}
				for ((i, e) in frame.entries.withIndex()) {
					val p = frame.poses[i]
					p.copyInto(position, 0, 0, 3)
					p.copyInto(orientation, 0, 3, 7)
					p.copyInto(linear, 0, 7, 10)
					p.copyInto(angular, 0, 10, 13)
					s.pose(e.name, frame.tracked[i], position, orientation, linear, angular)
				}
			}
			trackerCount = sent.keys.count { !it.startsWith(BODY_PREFIX) }
		}
	}

	/** Adds, removes and updates trackers so that the source has exactly [entries]. */
	private fun sendEntries(s: TrackerSource, sent: HashMap<String, Entry>, entries: List<Entry>) {
		val names = entries.map { it.name }.toSet()
		for (name in sent.keys - names) {
			s.remove(name)
			sent.remove(name)
		}
		for (e in entries) {
			val old = sent[e.name]
			when {
				old == null || old.attach != e.attach -> {
					if (old != null) s.remove(e.name)
					s.add(e.name, e.attach, e.label)
					s.info(e.name, e.attach, e.battery)
				}
				old.label != e.label || old.battery != e.battery -> s.info(e.name, e.attach, e.battery, e.label)
			}
			sent[e.name] = e
		}
	}

	companion object {
		const val SOURCE = "slimequest"

		/** QFBT_BODY_PREFIX in questfbt.h. */
		private const val BODY_PREFIX = "body."

		/** A little under one turn of the server loop (8 ms), so that none is left out. */
		private const val MIN_INTERVAL_NS = 6_000_000L

		/** How often the list of trackers, their labels and batteries are looked at. */
		private const val PARTS_INTERVAL_NS = 250_000_000L

		/** Body parts QuestFBT knows; fingers are left out. The names match (questfbt.h qfbt_attach). */
		private val PARTS = listOf(
			TrackerPosition.HEAD, TrackerPosition.NECK, TrackerPosition.UPPER_CHEST, TrackerPosition.CHEST,
			TrackerPosition.WAIST, TrackerPosition.HIP, TrackerPosition.LEFT_UPPER_LEG, TrackerPosition.RIGHT_UPPER_LEG,
			TrackerPosition.LEFT_LOWER_LEG, TrackerPosition.RIGHT_LOWER_LEG, TrackerPosition.LEFT_FOOT,
			TrackerPosition.RIGHT_FOOT, TrackerPosition.LEFT_LOWER_ARM, TrackerPosition.RIGHT_LOWER_ARM,
			TrackerPosition.LEFT_UPPER_ARM, TrackerPosition.RIGHT_UPPER_ARM, TrackerPosition.LEFT_HAND,
			TrackerPosition.RIGHT_HAND, TrackerPosition.LEFT_SHOULDER, TrackerPosition.RIGHT_SHOULDER,
		)
		private val ATTACH: Map<TrackerPosition, Attach> = PARTS.associateWith { Attach.valueOf(it.name) }
		private val BONE: Map<TrackerPosition, BoneType> = PARTS.associateWith { BoneType.valueOf(it.name) }
	}
}
