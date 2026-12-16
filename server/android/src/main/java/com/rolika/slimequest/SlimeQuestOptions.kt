package com.rolika.slimequest

import android.content.Context
import android.content.SharedPreferences

/**
 * SlimeQuest options as set in the SlimeQuest tab (gui/src/components/slimequest/options.ts).
 * The tab sends every option through the JS bridge as a string; this reads them back with the same
 * defaults as the tab.
 */
class SlimeQuestOptions(context: Context) {
	private val prefs: SharedPreferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
	private val listeners = mutableListOf<(String) -> Unit>()

	fun set(key: String, value: String) {
		if (prefs.getString(key, null) == value) return
		prefs.edit().putString(key, value).apply()
		val copy = synchronized(listeners) { listeners.toList() }
		copy.forEach { it(key) }
	}

	fun addListener(listener: (key: String) -> Unit) {
		synchronized(listeners) { listeners += listener }
	}

	private fun string(key: String, default: String) = prefs.getString(key, null) ?: default
	private fun bool(key: String, default: Boolean) = prefs.getString(key, null)?.toBooleanStrictOrNull() ?: default
	private fun int(key: String, default: Int) = prefs.getString(key, null)?.toIntOrNull() ?: default

	val connectionMode get() = string("connectionMode", "router")
	val hotspotSecurity get() = string("hotspotSecurity", "wpa2")
	val hotspotHidden get() = bool("hotspotHidden", false)
	val hotspotMaxClients get() = int("hotspotMaxClients", 16)
	val hotspotChannel get() = string("hotspotChannel", "auto")
	val hotspotAutoStart get() = bool("hotspotAutoStart", true)
	val hotspotAutoOffMinutes get() = int("hotspotAutoOffMinutes", 0)
	val showInSystemMenu get() = bool("showInSystemMenu", true)
	val showTrackersInSystem get() = bool("showTrackersInSystem", true)
	val showSkeleton get() = bool("showSkeleton", false)
	val onlyOverWindows get() = bool("onlyOverWindows", false)
	val keepAlive get() = bool("keepAlive", true)
	val batteryNotification get() = bool("batteryNotification", true)

	/** SlimeQuest's part in Quick controls has run at least once. Not an option: the app sets it itself. */
	var menuSeen: Boolean
		get() = bool("menuSeen", false)
		set(value) = set("menuSeen", value.toString())

	companion object {
		private const val PREFS = "slimequest_options"
	}
}
