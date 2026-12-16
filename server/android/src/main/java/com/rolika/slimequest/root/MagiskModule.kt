package com.rolika.slimequest.root

import android.content.Context
import android.content.Intent
import io.eiren.util.logging.LogManager
import java.io.File
import java.util.zip.ZipInputStream

/**
 * The SlimeQuest Magisk module, which SlimeQuest needs (source: server/android/magisk; Gradle packs it
 * into the app's assets as [ASSET]).
 *
 * The module holds the system parts of SlimeQuest: the Zygisk library (zygisk/arm64-v8a.so) and the
 * helpers it runs as root (bin/, for example the head pose from the system tracking). As soon as
 * root is there, SlimeQuest installs or updates it itself ([install]). It does that with plain file
 * commands, like Magisk's own installer does, and never runs Magisk's commands: on a
 * temporary root, `magisk --sqlite` can crash the Magisk daemon. The module has no files for the
 * system partitions, so it is put straight into place and needs no restart.
 */
object MagiskModule {
	enum class State(val web: String) {
		/** No root yet, so the module folders can't be read. */
		UNKNOWN("unknown"),
		MISSING("missing"),
		INSTALLING("installing"),

		/** The last [install] failed (see the log). */
		FAILED("failed"),

		/** Installed through the Magisk app; Magisk applies it on its next start. */
		REBOOT("reboot"),

		/** Turned off or marked for removal in the Magisk app: SlimeQuest leaves it alone. */
		DISABLED("disabled"),
		INSTALLED("installed"),
	}

	const val ID = "slimequest"
	const val ASSET = "slimequest-magisk.zip"

	/** Files of the module zip that only the Magisk installer uses; they are not put into place. */
	private val INSTALLER_ONLY = setOf("customize.sh", "README.md")

	/** Magisk app packages, the Quest root app's build first. */
	private val MAGISK_APPS = listOf(
		"com.singularity.magisk",
		"com.topjohnwu.magisk",
		"io.github.huskydg.magisk",
		"io.github.vvb2060.magisk",
	)

	private const val MODULES = "/data/adb/modules"
	private const val MODULE_DIR = "$MODULES/$ID"
	private const val UPDATE_DIR = "/data/adb/modules_update/$ID"

	/** Built next to the module folder, then moved into place in one step. */
	private const val NEW_DIR = "/data/adb/slimequest-module.new"

	/** Prints the state, then the installed module.prop. Only reads files. */
	private val CHECK = """
		if [ -d $UPDATE_DIR ]; then echo reboot
		elif [ -f $MODULE_DIR/remove ] || [ -f $MODULE_DIR/disable ]; then echo disabled
		elif [ -f $MODULE_DIR/update ]; then echo reboot
		elif [ -f $MODULE_DIR/module.prop ]; then echo installed; cat $MODULE_DIR/module.prop
		else echo missing; fi
	""".trimIndent()

	@Volatile
	var state: State = State.UNKNOWN
		private set

	/** True when a Magisk app is installed (some root apps hide it under another name). */
	val hasApp: Boolean get() = appName != null

	/** Name of the installed Magisk app, for the details page; null when none is found. */
	@Volatile
	var appName: String? = null
		private set

	/** Version of the installed module ("version (versionCode)"), null when it is not installed. */
	@Volatile
	var installedVersion: String? = null
		private set

	/** Version of the module this app brings, read once from [ASSET]. */
	@Volatile
	var bundledVersion: String? = null
		private set

	/** Where Magisk keeps the module, for the details page. */
	const val PATH = MODULE_DIR

	/** True when the installed module is older or newer than the one in this app. */
	@Volatile
	private var outdated = false

	/** Reads the module state as root. Never on the main or JS bridge threads: `su` can block. */
	fun refresh(context: Context) {
		appName = magiskAppName(context)
		if (bundledVersion == null) bundledVersion = runCatching { version(bundledProp(context)) }.getOrNull()
		if (state == State.INSTALLING) return
		if (!RootShell.isAvailable()) {
			state = State.UNKNOWN
			return
		}
		val r = RootShell.run(CHECK, timeoutMs = 5_000)
		val lines = r.stdout.lines()
		val next = State.entries.firstOrNull { it.web == lines.firstOrNull()?.trim() } ?: State.UNKNOWN
		val installedProp = lines.drop(1).joinToString("\n")
		installedVersion = if (next == State.INSTALLED) version(installedProp) else null
		outdated = next == State.INSTALLED && props(installedProp) != props(bundledProp(context))
		// A failed install stays visible until the module is there.
		if (state == State.FAILED && next == State.MISSING) return
		if (next != state) LogManager.info("[SlimeQuest] Magisk module: ${next.web}")
		state = next
	}

	/** True when [install] should run: the module is missing or differs from the one in this app. */
	fun needsInstall(): Boolean = state == State.MISSING || (state == State.INSTALLED && outdated)

	/**
	 * Installs or updates the module as root: the module files from [ASSET] go to `/data/adb/modules/slimequest`
	 * with the owner, modes and SELinux label Magisk gives module files. Returns true on success.
	 * Not for a module turned off in the Magisk app (that stays as the user left it).
	 */
	fun install(context: Context): Boolean {
		if (!RootShell.isAvailable() || state == State.DISABLED || state == State.REBOOT) return false
		state = State.INSTALLING
		val staging = File(context.cacheDir, "magisk-module")
		val ok = try {
			unpack(context, staging)
			val src = RootShell.quote(staging.absolutePath)
			val r = RootShell.run(
				"""
				set -e
				rm -rf $NEW_DIR
				mkdir -p $NEW_DIR $MODULES
				cp -r $src/. $NEW_DIR/
				chown -R 0:0 $NEW_DIR
				find $NEW_DIR -type d -exec chmod 755 {} +
				find $NEW_DIR -type f -exec chmod 644 {} +
				if [ -d $NEW_DIR/bin ]; then chmod 755 $NEW_DIR/bin/*; fi
				chcon -R u:object_r:system_file:s0 $NEW_DIR
				rm -rf $MODULE_DIR
				mv $NEW_DIR $MODULE_DIR
				""".trimIndent(),
				timeoutMs = 15_000,
			)
			if (!r.ok) LogManager.warning("[SlimeQuest] Magisk module install failed (exit ${r.exitCode}): ${r.stderr.trim()}")
			r.ok
		} catch (e: Exception) {
			LogManager.warning("[SlimeQuest] Magisk module install failed", e)
			false
		} finally {
			staging.deleteRecursively()
		}
		LogManager.info("[SlimeQuest] Magisk module ${if (ok) "installed" else "not installed"}")
		state = if (ok) State.UNKNOWN else State.FAILED
		if (ok) refresh(context)
		return ok
	}

	/**
	 * Deletes the module ("Delete" on the System status page), as root with plain file commands. It has no
	 * files for the system partitions, so it can go right away. SlimeQuest installs it again the next
	 * time it starts with root, since it needs the module.
	 */
	fun uninstall(context: Context): Boolean {
		if (!RootShell.isAvailable() || state == State.INSTALLING) return false
		val r = RootShell.run("rm -rf $MODULE_DIR $UPDATE_DIR $NEW_DIR", timeoutMs = 10_000)
		LogManager.info("[SlimeQuest] Magisk module deleted: exit ${r.exitCode}")
		if (!r.ok) LogManager.warning("[SlimeQuest] Magisk module delete failed: ${r.stderr.trim()}")
		state = State.UNKNOWN
		refresh(context)
		return r.ok
	}

	/** Opens the Magisk app (to turn the module back on). False when there is none. */
	fun openMagiskApp(context: Context): Boolean {
		val intent = magiskAppIntent(context) ?: return false
		return try {
			context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
			true
		} catch (e: Exception) {
			LogManager.warning("[SlimeQuest] Could not open the Magisk app", e)
			false
		}
	}

	/** Unpacks the module files (without the installer's own files) into [dir]. */
	private fun unpack(context: Context, dir: File) {
		dir.deleteRecursively()
		dir.mkdirs()
		val root = dir.canonicalPath + File.separator
		ZipInputStream(context.assets.open(ASSET)).use { zip ->
			while (true) {
				val entry = zip.nextEntry ?: break
				val name = entry.name
				if (entry.isDirectory || name.startsWith("META-INF/") || name in INSTALLER_ONLY) continue
				val out = File(dir, name).canonicalFile
				require(out.path.startsWith(root)) { "bad path in module zip: $name" }
				out.parentFile?.mkdirs()
				out.outputStream().use { zip.copyTo(it) }
			}
		}
	}

	private fun bundledProp(context: Context): String = ZipInputStream(context.assets.open(ASSET)).use { zip ->
		while (true) {
			val entry = zip.nextEntry ?: break
			if (entry.name == "module.prop") return@use zip.readBytes().toString(Charsets.UTF_8)
		}
		""
	}

	/** module.prop lines without blanks and spacing, to compare two of them. */
	private fun props(text: String): List<String> = text.lines().map { it.trim() }.filter { it.isNotEmpty() }

	/** "version (versionCode)" from a module.prop text, or null when it has no version. */
	private fun version(prop: String): String? {
		val values = props(prop).associate { it.substringBefore('=') to it.substringAfter('=', "") }
		val name = values["version"]?.takeIf { it.isNotEmpty() } ?: return null
		return values["versionCode"]?.takeIf { it.isNotEmpty() }?.let { "$name ($it)" } ?: name
	}

	private fun magiskAppName(context: Context): String? {
		val pm = context.packageManager
		val pkg = MAGISK_APPS.firstOrNull { pm.getLaunchIntentForPackage(it) != null } ?: return null
		return runCatching { pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString() }.getOrDefault(pkg)
	}

	private fun magiskAppIntent(context: Context): Intent? =
		MAGISK_APPS.firstNotNullOfOrNull { context.packageManager.getLaunchIntentForPackage(it) }
}
