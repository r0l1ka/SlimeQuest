package dev.slimevr.unit

import dev.slimevr.tracking.processor.HumanPoseManager
import dev.slimevr.tracking.processor.config.SkeletonConfigToggles
import dev.slimevr.tracking.trackers.Tracker
import dev.slimevr.tracking.trackers.TrackerPosition
import dev.slimevr.tracking.trackers.TrackerRole
import dev.slimevr.tracking.trackers.TrackerStatus
import io.github.axisangles.ktmath.Quaternion
import io.github.axisangles.ktmath.QuaternionTest
import io.github.axisangles.ktmath.Vector3
import org.junit.jupiter.api.Test
import kotlin.test.assertEquals
import kotlin.test.assertFails

class LegTweaksTests {

	@Test
	fun toeSnap() {
		val hmd = Tracker(
			null,
			0,
			"test:headset",
			"Headset",
			TrackerPosition.HEAD,
			hasPosition = true,
			hasRotation = true,
			isComputed = true,
			imuType = null,
			allowReset = false,
			allowMounting = false,
			isHmd = true,
			trackRotDirection = false,
		)
		hmd.status = TrackerStatus.OK

		val hpm = HumanPoseManager(listOf(hmd))
		val height = hpm.userHeightFromConfig
		val lFoot = hpm.getComputedTracker(TrackerRole.LEFT_FOOT)

		assert(height > 0f) {
			"Skeleton was not populated with default proportions (height = $height)"
		}
		val lFootLen = hpm.skeleton.leftFootBone.length
		assert(lFootLen > 0f) {
			"Skeleton's left foot has no length (length = $lFootLen)"
		}

		// Skeleton setup
		hpm.skeleton.hasKneeTrackers = true
		hpm.setToggle(SkeletonConfigToggles.TOE_SNAP, true)

		// Set the floor height
		hmd.position = Vector3(0f, height, 0f)
		hpm.update()

		// Validate initial state
		QuaternionTest.assertEquals(Quaternion.IDENTITY, lFoot.getRotation())

		// Ensure `leftToeTouched` and `rightToeTouched` are true
		hmd.position = Vector3(0f, height - 0.02f, 0f)
		hpm.update()

		// Lift skeleton within toe snap range
		hmd.position = Vector3(0f, height + 0.02f, 0f)
		hpm.update()

		// This should fail now that the toes are snapped
		assertFails {
			QuaternionTest.assertEquals(Quaternion.IDENTITY, lFoot.getRotation())
		}
	}

	/** The play area's floor changes after a full reset: the feet must stay under the head as before. */
	@Test
	fun floorMovesWithSpace() {
		val trackers = TestTrackerSet()
		val hpm = HumanPoseManager(trackers.allL)
		hpm.setToggle(SkeletonConfigToggles.FLOOR_CLIP, true)
		hpm.setToggle(SkeletonConfigToggles.SKATING_CORRECTION, false)
		val height = hpm.userHeightFromConfig
		val foot = hpm.getComputedTracker(TrackerRole.LEFT_FOOT)
		fun footAt(head: Float): Float {
			trackers.head.position = Vector3(0f, head, 0f)
			hpm.update()
			return foot.position.y - head
		}

		// Never measured: the floor of the space itself, which a new play area doesn't change.
		hpm.skeleton.legTweaks.moveFloorLevel(-1f)
		assertEquals(0f, hpm.skeleton.legTweaks.floorLevel)

		footAt(height + 1.2f)
		hpm.resetTrackersFull("Unit Test")
		val before = footAt(height + 1.2f)

		// The floor is found 1.2 m higher: without moving the level the feet are pushed up.
		val stale = footAt(height)
		assert(stale > before + 0.5f) { "Expected the old floor to push the feet up, got $stale (before $before)" }
		hpm.skeleton.legTweaks.moveFloorLevel(-1.2f)
		assertEquals(before, footAt(height), 0.005f)
	}
}
