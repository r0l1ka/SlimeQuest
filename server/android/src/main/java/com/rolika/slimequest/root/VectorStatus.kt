package com.rolika.slimequest.root

import android.content.Context
import android.content.Intent
import io.eiren.util.logging.LogManager

/**
 * Vector (an Xposed framework, manager app `org.matrix.vector.manager`), for the System status page.
 *
 * SlimeQuest needs Vector for Quick controls: through it SlimeQuest runs inside Navigator, the Quest
 * system UI. This only reads what is there: whether the Vector app is installed and whether its Magisk
 * module is on (found by "vector" in a module's id or name). SlimeQuest does not connect to Vector yet.
 */
object VectorStatus {
	const val MANAGER = "org.matrix.vector.manager"

	enum class Module(val web: String) { UNKNOWN("unknown"), MISSING("missing"), OFF("off"), ON("on") }

	/** Version of the Vector app; null when it is not installed. */
	@Volatile
	var appVersion: String? = null
		private set

	@Volatile
	var canOpen: Boolean = false
		private set

	@Volatile
	var module: Module = Module.UNKNOWN
		private set

	@Volatile
	var moduleVersion: String? = null
		private set

	/** Prints "on|version", "off|version" or "missing". Only reads files. */
	private val CHECK = """
		for p in /data/adb/modules/*/module.prop; do
			[ -f "${'$'}p" ] || continue
			if grep -qi -E '^(id|name)=.*vector' "${'$'}p"; then
				d=${'$'}{p%/module.prop}
				v=${'$'}(grep '^version=' "${'$'}p" | head -n 1 | cut -d= -f2-)
				if [ -f "${'$'}d/disable" ] || [ -f "${'$'}d/remove" ]; then echo "off|${'$'}v"; else echo "on|${'$'}v"; fi
				exit 0
			fi
		done
		echo missing
	""".trimIndent()

	/** Never on the main or JS bridge threads: `su` can block. */
	fun refresh(context: Context) {
		val pm = context.packageManager
		appVersion = runCatching { pm.getPackageInfo(MANAGER, 0).versionName ?: "" }.getOrNull()
		canOpen = pm.getLaunchIntentForPackage(MANAGER) != null
		if (!RootShell.isAvailable()) {
			module = Module.UNKNOWN
			moduleVersion = null
			return
		}
		val line = RootShell.run(CHECK, timeoutMs = 5_000).stdout.trim().lines().lastOrNull().orEmpty()
		module = when (line.substringBefore('|')) {
			"on" -> Module.ON
			"off" -> Module.OFF
			"missing" -> Module.MISSING
			else -> Module.UNKNOWN
		}
		moduleVersion = line.substringAfter('|', "").takeIf { it.isNotBlank() }
	}

	fun openApp(context: Context): Boolean {
		val intent = context.packageManager.getLaunchIntentForPackage(MANAGER) ?: return false
		return try {
			context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
			true
		} catch (e: Exception) {
			LogManager.warning("[SlimeQuest] Could not open Vector", e)
			false
		}
	}
}
