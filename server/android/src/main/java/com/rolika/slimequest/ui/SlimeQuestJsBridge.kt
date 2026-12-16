package com.rolika.slimequest.ui

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.content.res.Resources
import android.os.Build
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.rolika.slimequest.SlimeQuest
import com.rolika.slimequest.hotspot.HotspotController
import com.rolika.slimequest.hotspot.HotspotDevice
import com.rolika.slimequest.root.HeadsetDevices
import com.rolika.slimequest.root.MagiskModule
import com.rolika.slimequest.root.VectorStatus
import dev.slimevr.VRServer
import dev.slimevr.tracking.trackers.TrackerPosition
import org.json.JSONArray
import org.json.JSONObject

/**
 * `window.__ANDROID__` for the SlimeVR GUI: upstream's `isThere()` plus the `sq*` calls of the SlimeQuest
 * tab (gui/src/components/slimequest/bridge.ts). Keep the two in sync.
 *
 * Methods run on the WebView's JavaBridge thread: they must return fast, so root work goes to
 * [SlimeQuest.worker].
 */
class SlimeQuestJsBridge {
	/** Upstream: lets the GUI know it runs in the Android app. */
	@JavascriptInterface
	fun isThere(): Boolean = true

	@JavascriptInterface
	fun sqStatus(): String {
		val hotspot = SlimeQuest.hotspot
		val config = hotspot?.loadConfig()
		val devices = hotspot?.devices ?: emptyList()
		return JSONObject()
			.put("device", Build.MODEL)
			.put("root", SlimeQuest.root.web)
			.put(
				"hotspot",
				JSONObject()
					.put("state", hotspot?.state?.web ?: "unknown")
					.put("ssid", config?.ssid ?: "")
					.put("hasPassword", !config?.passphrase.isNullOrEmpty())
					.put("clients", devices.size)
					.put("devices", hotspotDevices(devices))
					.put("error", hotspot?.error ?: JSONObject.NULL)
					.put("errorDetail", hotspot?.errorDetail ?: ""),
			)
			.put("magisk", JSONObject().put("state", MagiskModule.state.web).put("app", MagiskModule.hasApp))
			.put("systemMenu", SlimeQuest.systemMenuState())
			.toString()
	}

	private fun hotspotDevices(devices: List<HotspotDevice>) = JSONArray().apply {
		devices.forEach {
			put(
				JSONObject()
					.put("mac", it.mac)
					.put("ip", it.ip ?: JSONObject.NULL)
					.put("signal", it.signal ?: JSONObject.NULL)
					.put("seconds", it.seconds ?: JSONObject.NULL)
					.put("security", it.security ?: JSONObject.NULL)
					.put("host", it.host ?: JSONObject.NULL)
					.put("saved", savedTrackers(it.mac)),
			)
		}
	}

	/**
	 * What the settings know about the trackers of a device: so a tracker has its name on the hotspot page
	 * even when it hasn't reached the server since SlimeQuest started.
	 */
	private fun savedTrackers(mac: String): JSONArray {
		val saved = JSONArray()
		// The server may change this list meanwhile; the page asks again a second later.
		runCatching {
			VRServer.instance.configManager.vrConfig.getTrackers()
				.filterKeys { it.startsWith("udp://$mac/", ignoreCase = true) }
				.toSortedMap()
				.values
				.map { JSONObject().put("name", it.customName ?: "").put("bodyPart", it.designation?.let(TrackerPosition::getByDesignation)?.bodyPart ?: 0) }
		}.getOrDefault(emptyList()).forEach { saved.put(it) }
		return saved
	}

	/** Details for the Information & Status page (/slimequest/status), as JSON. Fast: only reads saved values. */
	@JavascriptInterface
	fun sqDetails(): String {
		val controllers = JSONArray()
		HeadsetDevices.controllers.forEach { controllers.put(JSONObject().put("hand", it.hand).put("model", it.model)) }
		return JSONObject()
			.put("app", JSONObject().put("version", SlimeQuest.version))
			.put(
				"system",
				JSONObject()
					.put("headset", JSONObject().put("model", Build.MODEL).put("codename", Build.DEVICE))
					.put("controllers", controllers),
			)
			.put(
				"magisk",
				JSONObject()
					.put("installedVersion", MagiskModule.installedVersion ?: JSONObject.NULL)
					.put("bundledVersion", MagiskModule.bundledVersion ?: JSONObject.NULL)
					.put("path", MagiskModule.PATH),
			)
			.put(
				"vector",
				JSONObject()
					.put("appVersion", VectorStatus.appVersion ?: JSONObject.NULL)
					.put("canOpen", VectorStatus.canOpen)
					.put("module", VectorStatus.module.web)
					.put("moduleVersion", VectorStatus.moduleVersion ?: JSONObject.NULL),
			)
			.put(
				"systemTracking",
				JSONObject()
					.put("state", SlimeQuest.systemTracking?.state?.web ?: "off")
					.put("rate", SlimeQuest.systemTracking?.rate ?: 0)
					.put("controllers", SlimeQuest.systemTracking?.controllers ?: 0)
					.put(
						"zone",
						SlimeQuest.systemTracking?.zone?.let {
							JSONObject()
								.put("width", it.width.toDouble())
								.put("depth", it.depth.toDouble())
								.put("floor", it.position.y.toDouble())
						} ?: JSONObject.NULL,
					),
			)
			.toString()
	}

	/**
	 * The left controller's 3D model as the system keeps it (GLB, base64), for the texture of its battery
	 * indicator; "" when there is none. It is read from the system here, never shipped with the app.
	 */
	@JavascriptInterface
	fun sqControllerModel(): String = controllerModel

	/** Names of the models for Home that the app already has, as a JSON list (gui: homeModels.ts). */
	@JavascriptInterface
	fun sqHomeModelFiles(): String = JSONArray(SlimeQuest.homeModels?.files() ?: emptyList<String>()).toString()

	/** Keeps a model made for Home: [glb] is base64, [name] 16 hex digits. Used once [sqSetHomeModels] names it. */
	@JavascriptInterface
	fun sqPutHomeModel(name: String, glb: String) {
		SlimeQuest.homeModels?.put(name, Base64.decode(glb, Base64.DEFAULT))
	}

	/** Which model every tracker is shown with, as JSON (HomeModelTable in homeModels.ts). */
	@JavascriptInterface
	fun sqSetHomeModels(json: String) {
		SlimeQuest.homeModels?.set(json)
	}

	/** The Information & Status page was opened: check the Magisk module, Vector and the controllers again now. */
	@JavascriptInterface
	fun sqRefreshDetails() {
		SlimeQuest.refreshDetails()
	}

	/** Opens the Vector app; false when it can't be opened. */
	@JavascriptInterface
	fun sqVectorOpen(): Boolean = SlimeQuest.openVector()

	/** The saved hotspot password, shown in the app's own GUI (tracker setup, hotspot settings). */
	@JavascriptInterface
	fun sqHotspotPassword(): String = SlimeQuest.hotspot?.loadConfig()?.passphrase ?: ""

	/** A new network name and password as JSON `{ssid, password}`; not saved until [sqHotspotSave]. */
	@JavascriptInterface
	fun sqHotspotGenerate(): String {
		val config = HotspotController.generateConfig()
		return JSONObject().put("ssid", config.ssid).put("password", config.passphrase).toString()
	}

	@JavascriptInterface
	fun sqHotspotSave(ssid: String, password: String) {
		SlimeQuest.hotspot?.saveConfig(ssid, password)
	}

	@JavascriptInterface
	fun sqHotspotStart() {
		val hotspot = SlimeQuest.hotspot ?: return
		SlimeQuest.worker.execute { hotspot.start() }
	}

	/** Disconnects a device from the hotspot; it may join again at once. */
	@JavascriptInterface
	fun sqHotspotDisconnect(mac: String) {
		val hotspot = SlimeQuest.hotspot ?: return
		SlimeQuest.worker.execute { hotspot.disconnect(mac) }
	}

	/** Save & Apply on the hotspot page: restarts the hotspot with the saved settings. */
	@JavascriptInterface
	fun sqHotspotRestart() {
		val hotspot = SlimeQuest.hotspot ?: return
		SlimeQuest.worker.execute { hotspot.restart() }
	}

	@JavascriptInterface
	fun sqHotspotStop() {
		val hotspot = SlimeQuest.hotspot ?: return
		SlimeQuest.worker.execute { hotspot.stop() }
	}

	@JavascriptInterface
	fun sqSetOption(key: String, value: String) {
		SlimeQuest.options?.set(key, value)
	}

	@JavascriptInterface
	fun sqRequestRoot() {
		SlimeQuest.requestRoot()
	}

	/** Installs the SlimeQuest Magisk module again (it is installed by itself once root is there). */
	@JavascriptInterface
	fun sqMagiskInstall() {
		SlimeQuest.installMagiskModule()
	}

	/** Deletes the SlimeQuest Magisk module (it is installed again the next time SlimeQuest starts). */
	@JavascriptInterface
	fun sqMagiskUninstall() {
		SlimeQuest.uninstallMagiskModule()
	}

	/** Opens the Magisk app (to turn the module back on); false when there is none. */
	@JavascriptInterface
	fun sqMagiskOpen(): Boolean = SlimeQuest.openMagiskApp()

	/* ---- QuestFBT (gui/src/components/slimequest/questfbt.ts) ---------------------------------------- */

	/** The QuestFBT page's state as JSON (FbtState); a kept copy, so it is fast. */
	@JavascriptInterface
	fun sqFbtState(): String = SlimeQuest.questFbt?.stateJson() ?: "null"

	@JavascriptInterface
	fun sqFbtSetEnabled(on: Boolean) {
		SlimeQuest.questFbt?.setEnabled(on)
	}

	@JavascriptInterface
	fun sqFbtSetModuleEnabled(id: String, on: Boolean) {
		SlimeQuest.questFbt?.setModuleEnabled(id, on)
	}

	@JavascriptInterface
	fun sqFbtSetAppEnabled(pkg: String, on: Boolean) {
		SlimeQuest.questFbt?.setAppEnabled(pkg, on)
	}

	/** A module setting; an empty [value] with [reset] puts it back to the module's default. */
	@JavascriptInterface
	fun sqFbtSetSetting(id: String, key: String, value: String, reset: Boolean) {
		SlimeQuest.questFbt?.setSetting(id, key, if (reset) null else value)
	}

	/** "Try again" when installing QuestFBT failed. */
	@JavascriptInterface
	fun sqFbtRetry() {
		SlimeQuest.questFbt?.retry()
	}

	companion object {
		private const val NOTIFICATION_PERMISSION_REQUEST = 7301

		/** Called from MainActivity instead of upstream's `addJavascriptInterface(AndroidJsObject(), ...)`. */
		fun attach(activity: Activity, webView: WebView) {
			webView.addJavascriptInterface(SlimeQuestJsBridge(), "__ANDROID__")

			// The battery summary also goes to the notification; Android 13+ asks for permission once.
			if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
				ContextCompat.checkSelfPermission(activity, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
			) {
				ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.POST_NOTIFICATIONS), NOTIFICATION_PERMISSION_REQUEST)
			}
		}
	}

	private val controllerModel: String by lazy {
		val system = Resources.getSystem()
		// Touch Plus, Touch Pro, Touch (Quest 2): the files of other headsets' controllers are there but empty.
		listOf("ruby", "rubyse", "starlet", "jedi").firstNotNullOfOrNull { name ->
			runCatching {
				val id = system.getIdentifier("${name}_left_controller_glb", "raw", "android")
				if (id == 0) return@runCatching null
				val bytes = system.openRawResource(id).use { it.readBytes() }
				if (bytes.isEmpty()) null else Base64.encodeToString(bytes, Base64.NO_WRAP)
			}.getOrNull()
		} ?: ""
	}
}
