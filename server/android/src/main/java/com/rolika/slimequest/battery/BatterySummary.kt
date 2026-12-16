package com.rolika.slimequest.battery

import dev.slimevr.tracking.trackers.DeviceOrigin
import dev.slimevr.tracking.trackers.Tracker
import dev.slimevr.tracking.trackers.TrackerStatus

/**
 * Overall battery of the connected trackers: the average and the lowest level.
 *
 * Battery belongs to a device, not to an IMU: a board with two IMUs reports one level, so levels are
 * counted once per device. Levels are 0..1; null means no tracker reports its battery.
 */
data class BatterySummary(
	/** Connected physical trackers (UDP and USB HID devices), counted per IMU. */
	val trackers: Int,
	/** Devices that report a battery level. */
	val withBattery: Int,
	val average: Float?,
	val lowest: Float?,
	/** SlimeVR id of a tracker on the device with the lowest level. */
	val lowestTrackerId: Int?,
	val lowestTrackerName: String?,
	val entries: List<Entry>,
) {
	data class Entry(
		val trackerId: Int,
		val positionId: Int,
		val statusId: Int,
		/** 0..1, or null when unknown. */
		val battery: Float?,
	)

	companion object {
		val EMPTY = BatterySummary(0, 0, null, null, null, null, emptyList())

		/** Physical trackers only: computed ones (HMD, VRChat, OSC) and internal ones are skipped. */
		fun isPhysical(t: Tracker): Boolean {
			val origin = t.device?.origin ?: return false
			return !t.isInternal &&
				!t.isComputed &&
				(origin == DeviceOrigin.UDP || origin == DeviceOrigin.HID)
		}

		fun isConnected(t: Tracker): Boolean = t.status != TrackerStatus.DISCONNECTED && t.status != TrackerStatus.TIMED_OUT

		/** SlimeVR stores battery as percent (0..100), or -1 when unknown. */
		fun levelOf(t: Tracker): Float? {
			val percent = t.batteryLevel ?: return null
			if (percent < 0f) return null
			return (percent / 100f).coerceIn(0f, 1f)
		}

		fun compute(allTrackers: List<Tracker>): BatterySummary {
			val connected = allTrackers.filter { isPhysical(it) && isConnected(it) }
			if (connected.isEmpty()) return EMPTY

			// One level per device: take the first tracker of each device that reports one.
			val perDevice = connected
				.groupBy { it.device?.id }
				.mapNotNull { (_, trackers) ->
					trackers.firstNotNullOfOrNull { t -> levelOf(t)?.let { t to it } }
				}

			val lowest = perDevice.minByOrNull { it.second }
			return BatterySummary(
				trackers = connected.size,
				withBattery = perDevice.size,
				average = if (perDevice.isEmpty()) null else perDevice.map { it.second }.average().toFloat(),
				lowest = lowest?.second,
				lowestTrackerId = lowest?.first?.id,
				lowestTrackerName = lowest?.first?.displayName ?: lowest?.first?.name,
				entries = connected.map {
					Entry(
						trackerId = it.id,
						positionId = it.trackerPosition?.id ?: 0,
						statusId = it.status.id,
						battery = levelOf(it),
					)
				},
			)
		}
	}
}
