package com.rolika.slimequest.display

import dev.slimevr.tracking.processor.BoneType
import dev.slimevr.tracking.processor.skeleton.HumanSkeleton
import dev.slimevr.tracking.trackers.Tracker
import dev.slimevr.tracking.trackers.TrackerPosition
import dev.slimevr.tracking.trackers.udp.TrackerDataType
import io.github.axisangles.ktmath.Matrix3
import io.github.axisangles.ktmath.Quaternion
import io.github.axisangles.ktmath.Vector3
import kotlin.math.sqrt

/**
 * Where a tracker is on the body. An IMU only knows how it is turned, so the place comes from SlimeVR's
 * skeleton: the tracker's bone, some way along it, and from there out to the skin on the side the tracker
 * faces. How it is turned is the sensor's own rotation, lined up with the room by SlimeVR's resets, so a
 * tracker that sits a little crooked on the strap is shown crooked too.
 */
object BodyPlaces {
	/** The middle of the tracker's underside, and how its case is turned (+Z away from the body, +Y its top). */
	data class Place(val position: Vector3, val rotation: Quaternion)

	/**
	 * Where on its bone a tracker is usually worn: [along] = 0 at the bone's start, 1 at its end; the skin is
	 * [depth] metres from the bone to the front and back and [width] to the sides. Not measured: an average
	 * adult with clothes on.
	 */
	private class Spot(val along: Float, val depth: Float, val width: Float)

	private val SPOTS = mapOf(
		BoneType.HEAD to Spot(0.5f, 0.10f, 0.08f),
		BoneType.NECK to Spot(0.5f, 0.06f, 0.06f),
		BoneType.UPPER_CHEST to Spot(0.5f, 0.11f, 0.16f),
		BoneType.CHEST to Spot(0.5f, 0.12f, 0.15f),
		BoneType.WAIST to Spot(0.5f, 0.11f, 0.15f),
		BoneType.HIP to Spot(0.5f, 0.12f, 0.17f),
		BoneType.LEFT_UPPER_LEG to Spot(0.65f, 0.075f, 0.07f),
		BoneType.LEFT_LOWER_LEG to Spot(0.5f, 0.055f, 0.055f),
		BoneType.LEFT_FOOT to Spot(1f, 0.05f, 0.045f),
		BoneType.LEFT_SHOULDER to Spot(0.7f, 0.05f, 0.05f),
		BoneType.LEFT_UPPER_ARM to Spot(0.5f, 0.05f, 0.045f),
		BoneType.LEFT_LOWER_ARM to Spot(0.7f, 0.03f, 0.035f),
		BoneType.LEFT_HAND to Spot(0.5f, 0.02f, 0.04f),
	).flatMap { (bone, spot) ->
		// The right side is the same.
		listOf(bone to spot, BoneType.valueOf(bone.name.replace("LEFT_", "RIGHT_")) to spot)
	}.toMap()

	private val BONES: Map<TrackerPosition, BoneType> = buildMap {
		for (position in TrackerPosition.entries) {
			val bone = SPOTS.keys.firstOrNull { it.bodyPart == position.bodyPart } ?: continue
			put(position, bone)
		}
	}

	/** Null when the tracker has no place on the body (not assigned, or on a finger). */
	fun of(tracker: Tracker, skeleton: HumanSkeleton): Place? {
		if (tracker.trackerDataType != TrackerDataType.ROTATION) return null
		val type = BONES[tracker.trackerPosition ?: return null] ?: return null
		val spot = SPOTS.getValue(type)
		val bone = skeleton.getBone(type)
		val head = bone.getPosition()
		val tail = bone.getTailPosition()

		val body = tracker.getRotation()
		val case = (body * caseOnBody(tracker)).unit()

		val axis = (tail - head).let { if (it.len() > 1e-4f) it.unit() else -bone.getGlobalRotation().sandwichUnitY() }
		// Straight out from the bone, on the side the case faces.
		val facing = case.sandwichUnitZ()
		var out = facing - axis * facing.dot(axis)
		out = if (out.len() > 0.2f) out.unit() else facing
		val side = body.sandwichUnitX().dot(out)
		val distance = 1f / sqrt(side * side / (spot.width * spot.width) + (1f - side * side) / (spot.depth * spot.depth))
		return Place(head + (tail - head) * spot.along + out * distance, case)
	}

	/** Trackers' [caseOnBody] with when it was worked out: it changes only with a reset. */
	private val cases = HashMap<Int, Pair<Long, Quaternion>>()

	/**
	 * How the case is turned on the body part, as SlimeVR's resets found it.
	 *
	 * SlimeVR turns a sensor's rotation r into the body part's one as W·r·K: W lines the sensor up with the
	 * room, K undoes how it is worn. K isn't public, but the whole function is, so it is asked about known
	 * rotations: W·q·K · (W·K)⁻¹ = W·q·W⁻¹ is the same turn as q around an axis turned by W, which gives W.
	 */
	private fun caseOnBody(tracker: Tracker): Quaternion {
		val now = System.currentTimeMillis()
		cases[tracker.id]?.let { (at, saved) -> if (now - at < KEEP_MS) return saved }
		val result = if (!tracker.allowReset) {
			Quaternion.IDENTITY
		} else {
			val resets = tracker.resetsHandler
			val none = resets.getReferenceAdjustedDriftRotationFrom(Quaternion.IDENTITY)
			fun roomAxis(q: Quaternion) = (resets.getReferenceAdjustedDriftRotationFrom(q) * none.inv()).xyz.unit()
			val x = roomAxis(Quaternion(HALF, HALF, 0f, 0f))
			val z = roomAxis(Quaternion(HALF, 0f, 0f, HALF))
			val room = Matrix3(x, z.cross(x), z).toQuaternion()
			(none.inv() * room).unit()
		}
		cases[tracker.id] = now to result
		return result
	}

	private const val KEEP_MS = 100L
	private val HALF = sqrt(0.5f)
}
