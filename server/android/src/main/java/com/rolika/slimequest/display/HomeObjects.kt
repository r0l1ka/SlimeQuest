package com.rolika.slimequest.display

import com.rolika.slimequest.SlimeQuestOptions
import com.rolika.slimequest.battery.BatterySummary
import com.rolika.slimequest.feed.SqFeed
import com.rolika.slimequest.tracking.SystemTracking
import dev.slimevr.VRServer
import dev.slimevr.tracking.processor.BoneType
import dev.slimevr.tracking.processor.skeleton.HumanSkeleton
import dev.slimevr.tracking.trackers.TrackerPosition
import io.github.axisangles.ktmath.Vector3

/**
 * What Home shows right now: the connected trackers where they are on the body, and the skeleton if the
 * user wants to see it. Trackers show up by themselves once they are connected and assigned, and are gone
 * when they are lost, like controllers.
 */
class HomeObjects(
	private val server: VRServer,
	private val options: SlimeQuestOptions,
	private val models: HomeModels,
	private val tracking: SystemTracking,
) {
	/** The headset pose at the last tick: the skeleton was updated with it after that tick's tasks. */
	private var usedHead: SystemTracking.HeadPose? = null

	/**
	 * On every tick of the VRServer thread. Null while the headset's pose isn't known: the skeleton stands in
	 * an unknown place then.
	 */
	fun now(skeleton: HumanSkeleton): SqFeed.Scene? {
		val head = usedHead
		usedHead = if (tracking.isActive) tracking.headPose else null
		if (head == null || skeleton.headTracker == null) return null // SlimeVR puts a skeleton without a head at 0
		return SqFeed.Scene(head.timeNs, head.position, head.rotation) { objects(skeleton) }
	}

	private fun objects(skeleton: HumanSkeleton): List<SqFeed.Object> {
		val objects = ArrayList<SqFeed.Object>()
		var worn = 0
		val bodyParts = HashSet<TrackerPosition>()
		for (tracker in server.allTrackers) {
			if (!BatterySummary.isPhysical(tracker) || !BatterySummary.isConnected(tracker)) continue
			val place = BodyPlaces.of(tracker, skeleton) ?: continue
			worn++
			tracker.trackerPosition?.let { bodyParts += it }
			if (!options.showTrackersInSystem) continue
			val model = models.of(tracker) ?: continue
			// Models have their origin in the middle.
			val middle = place.position + place.rotation.sandwichUnitZ() * (model.depth * model.scale / 2)
			objects += SqFeed.Object(
				tracker.id,
				model.file,
				middle,
				place.rotation,
				uniform(model.scale),
				BatterySummary.levelOf(tracker) ?: -1f,
			)
		}

		val bone = models.bone
		if (options.showSkeleton && bone != null && worn > 0) {
			val still = stillBones(skeleton, bodyParts)
			for ((id, type) in SqFeed.BONES.withIndex()) {
				if (type == BoneType.HEAD || type in still) continue // the head is inside the headset
				val b = skeleton.getBone(type)
				val length = b.length
				if (length < SHORTEST_BONE) continue
				val thickness = (length * 0.16f).coerceIn(0.012f, 0.045f)
				objects += SqFeed.Object(
					BONE_IDS + id,
					bone.file,
					(b.getPosition() + b.getTailPosition()) / 2f,
					b.getGlobalRotation(),
					Vector3(thickness, length, thickness), // the model is 1 m long and thick
					-1f,
				)
			}
		}
		return objects
	}

	/**
	 * The bones nothing moves, with trackers on [bodyParts]. Without a tracker on it an arm only hangs from the
	 * chest, so it isn't shown. Shoulders turn with the chest, but SlimeVR leaves them as they are while the
	 * arm is placed from a controller.
	 */
	private fun stillBones(skeleton: HumanSkeleton, bodyParts: Set<TrackerPosition>): Set<BoneType> = buildSet {
		if (LEFT_ARM_TRACKERS.none { it in bodyParts }) addAll(LEFT_ARM)
		if (RIGHT_ARM_TRACKERS.none { it in bodyParts }) addAll(RIGHT_ARM)
		if (skeleton.isTrackingLeftArmFromController) add(BoneType.LEFT_SHOULDER)
		if (skeleton.isTrackingRightArmFromController) add(BoneType.RIGHT_SHOULDER)
	}

	private fun uniform(scale: Float) = Vector3(scale, scale, scale)

	private companion object {
		const val BONE_IDS = 0x20000
		const val SHORTEST_BONE = 0.02f

		val LEFT_ARM = listOf(BoneType.LEFT_UPPER_ARM, BoneType.LEFT_LOWER_ARM, BoneType.LEFT_HAND)
		val RIGHT_ARM = listOf(BoneType.RIGHT_UPPER_ARM, BoneType.RIGHT_LOWER_ARM, BoneType.RIGHT_HAND)
		val LEFT_ARM_TRACKERS =
			listOf(TrackerPosition.LEFT_UPPER_ARM, TrackerPosition.LEFT_LOWER_ARM, TrackerPosition.LEFT_HAND)
		val RIGHT_ARM_TRACKERS =
			listOf(TrackerPosition.RIGHT_UPPER_ARM, TrackerPosition.RIGHT_LOWER_ARM, TrackerPosition.RIGHT_HAND)
	}
}
