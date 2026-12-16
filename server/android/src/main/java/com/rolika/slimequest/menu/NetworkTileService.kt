package com.rolika.slimequest.menu

import android.content.Intent
import android.graphics.drawable.Icon
import android.os.Handler
import android.os.Looper
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import com.rolika.slimequest.SlimeQuest
import com.rolika.slimequest.hotspot.HotspotController
import com.rolika.slimequest.root.RootShell
import dev.slimevr.android.MainActivity
import dev.slimevr.android.R
import kotlin.concurrent.thread

/**
 * The trackers' network as a large tile in Quick controls, next to Wi-Fi and Bluetooth. An ordinary Android
 * tile; the menu shows it because SlimeQuest's part in the menu opens it (see [MenuTiles]).
 *
 * The menu may start this without the rest of the app: then there is no server and the network counts as off.
 *
 * A tap turns the network on. When it is on already, or couldn't start, it opens SlimeQuest: turning it off
 * by accident would take the trackers away in the middle of a game.
 */
class NetworkTileService : TileService() {
	private val handler = Handler(Looper.getMainLooper())
	private var shown = ""

	private val refresh = object : Runnable {
		override fun run() {
			show()
			handler.postDelayed(this, REFRESH_MS)
		}
	}

	override fun onStartListening() {
		shown = ""
		handler.removeCallbacks(refresh)
		refresh.run()
	}

	override fun onStopListening() = handler.removeCallbacks(refresh)

	override fun onDestroy() {
		handler.removeCallbacks(refresh)
		super.onDestroy()
	}

	override fun onClick() {
		val state = SlimeQuest.hotspot?.state
		when {
			SlimeQuest.hotspotAsked -> return
			state == HotspotController.State.ENABLING || state == HotspotController.State.DISABLING -> return
			state == HotspotController.State.ENABLED || state == HotspotController.State.FAILED -> openApp()
			else -> {
				SlimeQuest.startHotspot(this)
				show()
			}
		}
	}

	/** With root: Android doesn't let an app in the background open its window by itself. */
	private fun openApp() {
		val window = Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
		thread(name = "SlimeQuest-Tile") {
			if (RootShell.isAvailable()) {
				RootShell.run("am start -n ${RootShell.quote(window.component!!.flattenToString())}")
			} else {
				startActivity(window)
			}
		}
	}

	private fun show() {
		val tile = qsTile ?: return
		val state = SlimeQuest.hotspot?.state
		val on = state == HotspotController.State.ENABLED
		val text = if (SlimeQuest.hotspotAsked && !on) {
			getString(R.string.sq_tile_starting)
		} else {
			when (state) {
				HotspotController.State.ENABLED -> trackers()
				HotspotController.State.ENABLING -> getString(R.string.sq_tile_starting)
				HotspotController.State.DISABLING -> getString(R.string.sq_tile_stopping)
				HotspotController.State.FAILED -> getString(R.string.sq_tile_failed)
				else -> getString(R.string.sq_tile_off)
			}
		}
		if (shown == "$on $text") return
		shown = "$on $text"
		tile.label = getString(R.string.sq_tile_name)
		tile.subtitle = text
		tile.icon = Icon.createWithResource(this, R.drawable.ic_tile)
		tile.state = if (on) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
		tile.updateTile()
	}

	private fun trackers(): String {
		val count = SlimeQuest.batterySummary.trackers
		return if (count == 0) getString(R.string.sq_tile_on) else resources.getQuantityString(R.plurals.sq_tile_trackers, count, count)
	}

	private companion object {
		const val REFRESH_MS = 1_000L
	}
}
