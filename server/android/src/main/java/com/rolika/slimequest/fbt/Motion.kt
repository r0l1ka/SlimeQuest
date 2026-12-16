package com.rolika.slimequest.fbt

import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.min
import kotlin.math.sqrt

/**
 * The speed of one tracker, worked out from its last poses, for readers that predict where it will be when
 * their frame is shown.
 *
 * Trackers send over Wi-Fi: two poses can come in the same moment and the next one late. So the speed is
 * taken over the last ~50 ms, not between two neighbouring poses. Slow movements count as standing still:
 * prediction would only make a resting foot shiver.
 */
class Motion {
	private val times = LongArray(SIZE)
	private val poses = Array(SIZE) { FloatArray(7) }
	private var count = 0
	private var last = -1

	/** m/s and rad/s, after [add]. */
	val linear = FloatArray(3)
	val angular = FloatArray(3)

	/** [pose]: position x y z, rotation x y z w. */
	fun add(timeNs: Long, pose: FloatArray) {
		if (last >= 0 && timeNs - times[last] > MAX_GAP_NS) count = 0
		last = (last + 1) % SIZE
		times[last] = timeNs
		pose.copyInto(poses[last], 0, 0, 7)
		if (count < SIZE) count++
		linear.fill(0f)
		angular.fill(0f)

		// The oldest pose that is not older than the window.
		var first = last
		for (back in 1 until count) {
			val i = (last - back + SIZE) % SIZE
			if (timeNs - times[i] > WINDOW_NS) break
			first = i
		}
		val dt = (timeNs - times[first]) * 1e-9f
		if (dt < MIN_WINDOW_S) return
		val a = poses[first]
		val b = poses[last]
		for (i in 0..2) linear[i] = (b[i] - a[i]) / dt
		limit(linear, STILL_M_S, MAX_M_S)

		// The turn from a to b: b * inverse(a), the shorter way round.
		val ax = -a[3]
		val ay = -a[4]
		val az = -a[5]
		val aw = a[6]
		var x = b[6] * ax + b[3] * aw + b[4] * az - b[5] * ay
		var y = b[6] * ay - b[3] * az + b[4] * aw + b[5] * ax
		var z = b[6] * az + b[3] * ay - b[4] * ax + b[5] * aw
		val w = b[6] * aw - b[3] * ax - b[4] * ay - b[5] * az
		if (w < 0) {
			x = -x
			y = -y
			z = -z
		}
		val s = sqrt(x * x + y * y + z * z)
		if (s < 1e-6f) return
		val speed = 2 * acos(min(1f, abs(w))) / dt
		angular[0] = x / s * speed
		angular[1] = y / s * speed
		angular[2] = z / s * speed
		limit(angular, STILL_RAD_S, MAX_RAD_S)
	}

	/** Takes [still] off the speed (so it starts from 0 without a jump) and keeps it under [max]. */
	private fun limit(v: FloatArray, still: Float, max: Float) {
		val speed = sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
		val scale = if (speed <= still) 0f else min(speed - still, max) / speed
		for (i in 0..2) v[i] *= scale
	}

	private companion object {
		const val SIZE = 12
		const val WINDOW_NS = 50_000_000L
		const val MAX_GAP_NS = 100_000_000L
		const val MIN_WINDOW_S = 0.012f
		const val STILL_M_S = 0.05f
		const val MAX_M_S = 8f
		const val STILL_RAD_S = 0.15f
		const val MAX_RAD_S = 20f
	}
}
