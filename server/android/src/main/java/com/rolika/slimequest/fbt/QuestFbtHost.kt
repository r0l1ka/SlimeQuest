package com.rolika.slimequest.fbt

import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import com.rolika.slimequest.root.RootShell
import dev.slimevr.VRServer
import io.eiren.util.logging.LogManager
import io.questfbt.host.Module
import io.questfbt.host.QuestFbt
import io.questfbt.host.QuestFbtException
import io.questfbt.host.Status
import org.json.JSONArray
import org.json.JSONObject
import java.io.InputStream
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import java.util.zip.ZipInputStream

/**
 * SlimeQuest as a QuestFBT host (QuestFBT-SQ): installs QuestFBT from the app's assets
 * (server/android/questfbt), keeps its state for the QuestFBT page of the SlimeQuest tab and changes its
 * settings from there, and gives it the SlimeVR trackers ([QuestFbtFeed]).
 *
 * All root work runs on [worker]. The GUI reads [stateJson], a copy kept here, so its calls return at once.
 */
class QuestFbtHost(
	private val context: Context,
	private val server: VRServer,
	private val worker: ScheduledExecutorService,
) {
	enum class Phase(val web: String) {
		/** Not checked yet, or no root. */
		NO_ROOT("noroot"),
		INSTALLING("installing"),

		/** The last install failed; [error] says why. */
		FAILED("failed"),

		/** Another QuestFBT host app manages QuestFBT ([conflictHost]); the user has to keep one of the two. */
		CONFLICT("conflict"),
		READY("ready"),
	}

	private val qfbt = QuestFbt(context, SqRoot)

	@Volatile
	var phase = Phase.NO_ROOT
		private set

	@Volatile
	private var status: Status? = null

	@Volatile
	private var conflictHost: String? = null

	@Volatile
	private var error: String? = null

	@Volatile
	private var apps: List<AppInfo> = emptyList()
	private var appsReadMs = 0L

	private val feed = QuestFbtFeed(server)

	/** Version of the QuestFBT module this app carries (module.prop in the asset). */
	val bundledVersion: String? by lazy { runCatching { readBundledVersion() }.getOrNull() }

	private data class AppInfo(val packageName: String, val name: String, val supported: Boolean)

	/** Root has appeared (or come back): check, install or update, then keep the state fresh. */
	fun onRoot() {
		worker.execute { refresh(install = true) }
	}

	fun start() {
		worker.scheduleWithFixedDelay({ if (phase != Phase.NO_ROOT) refresh(install = false) }, 5, REFRESH_S, TimeUnit.SECONDS)
	}

	/** Reads the state; with [install], installs or updates QuestFBT when needed. Worker thread only. */
	private fun refresh(install: Boolean) {
		try {
			when (val s = qfbt.check()) {
				QuestFbt.Installation.NoRoot -> setPhase(Phase.NO_ROOT)
				QuestFbt.Installation.Missing -> if (install) install() else setPhase(Phase.FAILED, "QuestFBT is not installed")
				is QuestFbt.Installation.Broken -> if (install) install() else setPhase(Phase.FAILED, s.error)
				is QuestFbt.Installation.Conflict -> {
					conflictHost = s.host
					setPhase(Phase.CONFLICT)
				}
				is QuestFbt.Installation.Installed -> {
					if (install && bundledVersion != null && s.status.version != bundledVersion) {
						LogManager.info("[SlimeQuest] QuestFBT ${s.status.version} installed, updating to $bundledVersion")
						install()
						return
					}
					status = s.status
					if (install) installModules()
					setPhase(Phase.READY)
				}
			}
		} catch (e: Exception) {
			LogManager.warning("[SlimeQuest] QuestFBT: refresh failed", e)
		}
		readApps()
		if (phase == Phase.READY) feed.start(qfbt) else feed.stop()
	}

	private fun install() {
		setPhase(Phase.INSTALLING)
		try {
			context.assets.open(ASSET).use { qfbt.install(it) }
			LogManager.info("[SlimeQuest] QuestFBT $bundledVersion installed")
			status = qfbt.status()
			installModules()
			setPhase(Phase.READY)
		} catch (e: Exception) {
			LogManager.warning("[SlimeQuest] QuestFBT install failed: ${e.message}")
			setPhase(Phase.FAILED, e.message)
		}
	}

	/**
	 * The FBT modules this app carries ([MODULES]): installs the missing ones and updates the others. A module
	 * is turned on once, when it is first installed; after that it stays as the user leaves it.
	 */
	private fun installModules() {
		val known = context.getSharedPreferences("questfbt", Context.MODE_PRIVATE)
		for (name in context.assets.list(MODULES).orEmpty()) {
			try {
				val carried = context.assets.open("$MODULES/$name").use { readManifest(it) } ?: continue
				val id = carried.getString("id")
				val there = status?.modules?.firstOrNull { it.id == id }
				if (there?.manifest?.version != carried.getString("version")) {
					context.assets.open("$MODULES/$name").use { qfbt.installModule(it) }
					LogManager.info("[SlimeQuest] QuestFBT: module $id ${carried.getString("version")} installed")
				}
				if (id !in known.getStringSet("modules", null).orEmpty()) {
					if (there == null) qfbt.setModule(id, true)
					known.edit().putStringSet("modules", known.getStringSet("modules", null).orEmpty() + id).apply()
				}
			} catch (e: Exception) {
				LogManager.warning("[SlimeQuest] QuestFBT: module $name not installed", e)
			}
		}
		status = qfbt.status()
	}

	private fun readManifest(zip: InputStream): JSONObject? = ZipInputStream(zip).use { z ->
		generateSequence { z.nextEntry }.firstOrNull { it.name == "module.json" }?.let { JSONObject(z.readBytes().decodeToString()) }
	}

	private fun setPhase(next: Phase, message: String? = null) {
		if (next != phase) LogManager.info("[SlimeQuest] QuestFBT: ${next.web}${message?.let { " ($it)" } ?: ""}")
		phase = next
		error = message
		if (next != Phase.CONFLICT) conflictHost = null
	}

	/** Installed apps for the page: own-support apps (marked in their manifest) and user apps. Every minute. */
	private fun readApps() {
		val now = System.currentTimeMillis()
		if (now - appsReadMs < APPS_INTERVAL_MS && apps.isNotEmpty()) return
		appsReadMs = now
		val pm = context.packageManager
		apps = runCatching {
			pm.getInstalledApplications(PackageManager.GET_META_DATA)
				.filter { it.packageName != context.packageName }
				.mapNotNull { info ->
					val supported = info.metaData?.containsKey(QuestFbt.SUPPORT_META_DATA) == true
					val user = info.flags and ApplicationInfo.FLAG_SYSTEM == 0
					if (!supported && !user) return@mapNotNull null
					AppInfo(info.packageName, pm.getApplicationLabel(info).toString(), supported)
				}
				.sortedBy { it.name.lowercase() }
		}.getOrElse {
			LogManager.warning("[SlimeQuest] QuestFBT: can't list apps: $it")
			emptyList()
		}
	}

	/* ---- The page's changes: applied to the copy at once, then done as root ------------------------- */

	fun setEnabled(on: Boolean) {
		status = status?.copy(enabled = on)
		change { qfbt.setEnabled(on) }
	}

	fun setAppEnabled(pkg: String, on: Boolean) {
		status = status?.let { s -> s.copy(apps = if (on) s.apps + pkg else s.apps - pkg) }
		change { qfbt.setAppSupport(pkg, on) }
	}

	fun setModuleEnabled(id: String, on: Boolean) {
		status = status?.let { s ->
			val app = s.modules.firstOrNull { it.id == id }?.packageName
			s.copy(modules = s.modules.map { m -> if (m.id == id) m.copy(on = on) else if (on && m.packageName == app) m.copy(on = false) else m })
		}
		change { qfbt.setModule(id, on) }
	}

	/** [value] null = back to the module's default. */
	fun setSetting(id: String, key: String, value: String?) {
		val module = status?.modules?.firstOrNull { it.id == id } ?: return
		val def = module.manifest?.settings?.firstOrNull { it.key == key }
		if (value != null && def?.validate(value) != null) return
		status = status?.let { s ->
			s.copy(modules = s.modules.map { m -> if (m.id == id) m.copy(settings = if (value == null) m.settings - key else m.settings + (key to value)) else m })
		}
		change { qfbt.setSetting(module, key, value) }
	}

	/** "Try again" after a failed install. */
	fun retry() {
		worker.execute { refresh(install = true) }
	}

	private fun change(action: () -> Unit) {
		worker.execute {
			try {
				action()
			} catch (e: QuestFbtException) {
				LogManager.warning("[SlimeQuest] QuestFBT: ${e.message}")
				error = e.message
			}
			refresh(install = false)
		}
	}

	/* ---- For the GUI (gui/src/components/slimequest/questfbt.ts: FbtState) -------------------------- */

	fun stateJson(): String {
		val s = status
		val ready = phase == Phase.READY && s != null
		val appNames = apps.associate { it.packageName to it.name }
		val modules = JSONArray()
		if (ready) s!!.modules.forEach { modules.put(moduleJson(it, appNames)) }
		val appList = JSONArray()
		val listed = apps.map { it.packageName }.toSet()
		apps.forEach { a ->
			appList.put(
				JSONObject()
					.put("package", a.packageName)
					.put("name", a.name)
					.put("supported", a.supported || (s?.apps?.contains(a.packageName) == true))
					.put("enabled", s?.apps?.contains(a.packageName) == true),
			)
		}
		// Apps turned on that are not installed any more still show, so they can be turned off.
		s?.apps?.filter { it !in listed }?.forEach {
			appList.put(JSONObject().put("package", it).put("name", it).put("supported", true).put("enabled", true))
		}
		return JSONObject()
			.put("phase", phase.web)
			.put("error", error ?: JSONObject.NULL)
			.put("conflictHost", conflictHost ?: JSONObject.NULL)
			.put("conflictHostName", conflictHost?.let { appLabel(it) } ?: JSONObject.NULL)
			.put("needsReboot", ready && s!!.needsReboot)
			.put("enabled", s?.enabled ?: false)
			.put("version", s?.version ?: JSONObject.NULL)
			.put("bundledVersion", bundledVersion ?: JSONObject.NULL)
			.put("trackers", feed.trackerCount)
			.put("modules", modules)
			.put("apps", appList)
			.toString()
	}

	private fun moduleJson(m: Module, appNames: Map<String, String>): JSONObject {
		val manifest = m.manifest
		val settings = manifest?.json?.optJSONArray("settings") ?: JSONArray()
		val values = JSONObject()
		m.settings.forEach { (k, v) -> values.put(k, v) }
		return JSONObject()
			.put("id", m.id)
			.put("name", manifest?.name ?: m.id)
			.put("app", m.packageName ?: "")
			.put("appName", m.packageName?.let { appNames[it] ?: appLabel(it) } ?: JSONObject.NULL)
			.put("version", manifest?.version ?: "")
			.put("author", manifest?.author ?: "")
			.put("description", manifest?.description ?: "")
			.put("enabled", m.on)
			.put("hasSettings", settings.length() > 0)
			.put("settings", settings)
			.put("values", values)
	}

	private fun appLabel(pkg: String): String? = runCatching {
		val pm = context.packageManager
		pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
	}.getOrNull()

	private fun readBundledVersion(): String? = ZipInputStream(context.assets.open(ASSET)).use { zip ->
		while (true) {
			val entry = zip.nextEntry ?: break
			if (entry.name == "module.prop") {
				return@use zip.readBytes().toString(Charsets.UTF_8).lines()
					.firstOrNull { it.startsWith("version=") }?.substringAfter('=')?.trim()
			}
		}
		null
	}

	/** QuestFBT's root calls go through SlimeQuest's own root shell. */
	private object SqRoot : io.questfbt.host.RootShell {
		override fun run(command: String, timeoutMs: Long): io.questfbt.host.RootShell.Result {
			val r = RootShell.run(command, timeoutMs)
			return io.questfbt.host.RootShell.Result(r.exitCode, r.stdout, r.stderr)
		}

		override fun start(command: String): Process = io.questfbt.host.RootShell.Su.start(command)
	}

	companion object {
		const val ASSET = "questfbt-magisk.zip"

		/** Asset folder with the FBT modules this app carries, one zip each. */
		const val MODULES = "fbt-modules"
		private const val REFRESH_S = 5L
		private const val APPS_INTERVAL_MS = 60_000L
	}
}
