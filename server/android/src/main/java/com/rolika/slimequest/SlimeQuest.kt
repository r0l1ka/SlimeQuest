package com.rolika.slimequest

import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.content.ContextCompat
import com.rolika.slimequest.battery.BatterySummary
import com.rolika.slimequest.display.HomeModels
import com.rolika.slimequest.display.HomeObjects
import com.rolika.slimequest.fbt.QuestFbtHost
import com.rolika.slimequest.feed.ModuleFeedServer
import com.rolika.slimequest.feed.SqFeed
import com.rolika.slimequest.hotspot.HotspotController
import com.rolika.slimequest.root.HeadsetDevices
import com.rolika.slimequest.root.HomeSettings
import com.rolika.slimequest.root.MagiskModule
import com.rolika.slimequest.root.RootShell
import com.rolika.slimequest.root.TrackingCores
import com.rolika.slimequest.root.VectorStatus
import com.rolika.slimequest.tracking.SystemTracking
import com.rolika.slimequest.tracking.TrackingHealth
import com.rolika.slimequest.ui.StatusNotifier
import dev.slimevr.VRServer
import dev.slimevr.android.ForegroundService
import io.eiren.util.logging.LogManager
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Entry point of the SlimeQuest additions to the SlimeVR Android server.
 *
 * Started once, right after the SlimeVR server, from `dev.slimevr.android.startVRServer`. Everything
 * SlimeQuest adds lives in `com.rolika.slimequest`, so the upstream code stays close to SlimeVR.
 *
 * Root comes from an app on the headset and can appear only some time after boot, so root is polled
 * until it shows up; root features (hotspot auto start, keep-alive) are applied then. SlimeQuest also
 * needs its Magisk module ([MagiskModule]): once root is there, SlimeQuest installs it (or updates it to
 * the one in this app) by itself.
 */
object SlimeQuest {
	enum class Root(val web: String) { UNKNOWN("unknown"), YES("yes"), NO("no") }

	@Volatile
	var batterySummary: BatterySummary = BatterySummary.EMPTY
		private set

	@Volatile
	var root: Root = Root.UNKNOWN
		private set

	@Volatile
	var feed: ModuleFeedServer? = null
		private set

	@Volatile
	var hotspot: HotspotController? = null
		private set

	@Volatile
	var options: SlimeQuestOptions? = null
		private set

	/** SlimeQuest as a QuestFBT host: QuestFBT's install, settings and the trackers given to it. */
	@Volatile
	var questFbt: QuestFbtHost? = null
		private set

	/** Headset and controller poses from the system tracking (SlimeVR's HMD and hands). Starts with the module. */
	@Volatile
	var systemTracking: SystemTracking? = null
		private set

	/** The models Home shows trackers and the skeleton with. */
	@Volatile
	var homeModels: HomeModels? = null
		private set

	private lateinit var appContext: Context

	/** The app's version name, for the logs and the details page. */
	@Volatile
	var version: String = "dev"
		private set

	/** Root commands run here, never on the main, server or JS bridge threads. */
	val worker = Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "SlimeQuest-Worker").apply { isDaemon = true } }

	private val summaryListeners = mutableListOf<(BatterySummary) -> Unit>()
	private var lastSummaryMs = 0L

	@Volatile
	private var started = false

	@Synchronized
	fun start(context: Context, server: VRServer) {
		if (started) return
		started = true
		appContext = context.applicationContext
		version = runCatching { appContext.packageManager.getPackageInfo(appContext.packageName, 0).versionName }.getOrNull() ?: "dev"
		LogManager.info("[SlimeQuest] Starting SlimeQuest $version on ${Build.MODEL}")

		val opts = SlimeQuestOptions(appContext)
		options = opts
		val hs = HotspotController(appContext, opts, worker) { helperReady }
		hotspot = hs

		// Battery summary: computed on the server thread (where the tracker list lives), once a second.
		server.addOnTick {
			val now = System.currentTimeMillis()
			if (now - lastSummaryMs >= SUMMARY_INTERVAL_MS) {
				lastSummaryMs = now
				val summary = BatterySummary.compute(server.allTrackers)
				if (summary != batterySummary) {
					batterySummary = summary
					val copy = synchronized(summaryListeners) { summaryListeners.toList() }
					copy.forEach { it(summary) }
				}
			}
		}

		val health = TrackingHealth(server)
		server.addOnTick { health.onTick() }

		val tracking = SystemTracking(server)
		systemTracking = tracking
		val models = HomeModels(appContext, worker)
		homeModels = models
		val objects = HomeObjects(server, opts, models, tracking)
		feed = ModuleFeedServer(
			server,
			version,
			{ batterySummary },
			objects::now,
			{ opts.showInSystemMenu },
			{ name -> if (name == SqFeed.MODULE_MENU) opts.menuSeen = true },
		).also { it.start() }
		questFbt = QuestFbtHost(appContext, server, worker).also { it.start() }

		StatusNotifier.init(appContext)
		addSummaryListener { if (opts.batteryNotification) StatusNotifier.update(appContext, it) }

		opts.addListener { key -> if (key == "keepAlive" && root == Root.YES) worker.execute { applyKeepAlive() } }
		opts.addListener { key -> if (key in HomeSettings.KEYS && root == Root.YES) worker.execute { HomeSettings.write(opts) } }

		TrackingCores.start { helperReady && root == Root.YES && opts.keepAlive }
		worker.execute { pollRoot() }
		worker.scheduleWithFixedDelay({ hs.refreshClients() }, 5, 5, TimeUnit.SECONDS)
		worker.scheduleWithFixedDelay({ refreshMagisk() }, 2, MAGISK_POLL_S, TimeUnit.SECONDS)
	}

	private var lastMagiskCheckMs = 0L

	/** Set when root appears: the module is then installed or updated once by itself. */
	@Volatile
	private var magiskAutoInstall = false

	/** The installed module has this version's helper: it keeps the tracking threads on fast cores and lists hotspot devices. */
	@Volatile
	private var helperReady = false

	/** Often until the module is installed, then once a minute (the user may turn it off in Magisk). */
	private fun refreshMagisk(force: Boolean = false) {
		val now = System.currentTimeMillis()
		val installed = MagiskModule.state == MagiskModule.State.INSTALLED
		if (!force && installed && now - lastMagiskCheckMs < MAGISK_RECHECK_MS) return
		lastMagiskCheckMs = now
		MagiskModule.refresh(appContext)
		VectorStatus.refresh(appContext)
		if (magiskAutoInstall && MagiskModule.needsInstall()) {
			magiskAutoInstall = false
			MagiskModule.install(appContext)
		}
		// The system tracking helper lives in the module, so it starts once the module is there.
		if (MagiskModule.state == MagiskModule.State.INSTALLED) {
			systemTracking?.start()
			// An older module's helper doesn't know these tasks.
			if (!MagiskModule.needsInstall()) helperReady = true
		}
	}

	/** "Install" / "Try again" in the GUI. */
	fun installMagiskModule() {
		worker.execute { MagiskModule.install(appContext) }
	}

	/** "Delete" on the System status page. It comes back the next time SlimeQuest starts with root. */
	fun uninstallMagiskModule() {
		worker.execute { MagiskModule.uninstall(appContext) }
	}

	/** The Information & Status page was opened: check the Magisk module, Vector and the controllers again now. */
	fun refreshDetails() {
		worker.execute {
			refreshMagisk(force = true)
			HeadsetDevices.refresh()
		}
	}

	fun openMagiskApp(): Boolean = MagiskModule.openMagiskApp(appContext)

	/**
	 * SlimeQuest inside Quick controls, for the GUI. Vector doesn't tell an app whether it is turned on as a
	 * module, so it counts as on once its part in Quick controls has been heard from.
	 */
	fun systemMenuState(): String {
		val vectorOff = VectorStatus.module == VectorStatus.Module.MISSING || VectorStatus.module == VectorStatus.Module.OFF
		return if (!vectorOff && options?.menuSeen == true) "active" else "needs-scope"
	}

	fun openVector(): Boolean = VectorStatus.openApp(appContext)

	/** Checks root every few seconds until it is there, then applies the root features once. */
	private fun pollRoot() {
		val available = checkRoot()
		startAskedHotspot()
		worker.schedule({ pollRoot() }, if (available) ROOT_RECHECK_S else ROOT_POLL_S, TimeUnit.SECONDS)
	}

	/** The tile in Quick controls was tapped and the network isn't up (or failed) yet. */
	@Volatile
	var hotspotAsked = false
		private set

	/** Turns the trackers' network on; without a window, and starts SlimeQuest first if it is closed. */
	fun startHotspot(context: Context) {
		hotspotAsked = true
		ContextCompat.startForegroundService(context, Intent(context, ForegroundService::class.java))
		// Not ready yet: the first root check does it.
		if (hotspot != null) worker.execute { startAskedHotspot() }
	}

	private fun startAskedHotspot() {
		val hs = hotspot ?: return
		if (!hotspotAsked) return
		try {
			hs.start()
		} finally {
			hotspotAsked = false
		}
	}

	/** One root check; applies the root features when root has just appeared. */
	private fun checkRoot(): Boolean {
		val available = RootShell.isAvailable(refresh = true)
		val wasYes = root == Root.YES
		root = if (available) Root.YES else Root.NO
		if (available && !wasYes) onRootAvailable()
		return available
	}

	/** "Ask for root" in the SlimeQuest tab: check again now (the root manager may ask the user). */
	fun requestRoot() {
		if (root == Root.YES) return
		root = Root.UNKNOWN
		worker.execute { checkRoot() }
	}

	private fun onRootAvailable() {
		LogManager.info("[SlimeQuest] Root is available")
		magiskAutoInstall = true
		refreshMagisk(force = true)
		questFbt?.onRoot()
		applyKeepAlive()
		val opts = options ?: return
		HomeSettings.write(opts)
		homeModels?.send()
		val hs = hotspot ?: return
		if (opts.connectionMode == "hotspot" && opts.hotspotAutoStart && hs.state != HotspotController.State.ENABLED) {
			LogManager.info("[SlimeQuest] Hotspot: auto start")
			hs.start()
		}
	}

	/** Keeps the system from putting SlimeQuest to sleep: Doze whitelist and background run permission. */
	private fun applyKeepAlive() {
		val opts = options ?: return
		val pkg = RootShell.quote(appContext.packageName)
		val cmd = if (opts.keepAlive) {
			"dumpsys deviceidle whitelist +$pkg; cmd appops set $pkg RUN_ANY_IN_BACKGROUND allow"
		} else {
			"dumpsys deviceidle whitelist -$pkg"
		}
		val r = RootShell.run(cmd)
		LogManager.info("[SlimeQuest] Keep alive ${if (opts.keepAlive) "on" else "off"}: exit ${r.exitCode}")
	}

	fun addSummaryListener(listener: (BatterySummary) -> Unit) {
		synchronized(summaryListeners) { summaryListeners += listener }
	}

	private const val SUMMARY_INTERVAL_MS = 1_000L
	private const val ROOT_POLL_S = 15L
	private const val ROOT_RECHECK_S = 60L
	private const val MAGISK_POLL_S = 5L
	private const val MAGISK_RECHECK_MS = 60_000L
}
