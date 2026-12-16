package com.rolika.slimequest.root

import com.rolika.slimequest.SlimeQuestOptions
import io.eiren.util.logging.LogManager
import java.io.File

/**
 * SlimeQuest's settings and tracker models for its part inside Home (slimequest/native/src/shell), which
 * reads them from files in Home's own data folder. They stay there, so they also hold while the app is not
 * running. Without settings that part uses the same defaults as [SlimeQuestOptions].
 */
object HomeSettings {
	/** Options that [write] passes on. */
	val KEYS = setOf("onlyOverWindows")

	private const val FILES = "/data/data/com.oculus.vrshell/files"
	private const val DIR = "$FILES/slimequest"

	/* All of these need root. Never on the main or JS bridge threads: `su` can block. */

	fun write(options: SlimeQuestOptions) {
		val settings = "only_windows ${if (options.onlyOverWindows) 1 else 0}"
		run("settings: $settings", put("echo ${RootShell.quote(settings)} >", "settings"))
	}

	/** Makes Home's models the same as the `.glb` files in [from] (the app's own folder). */
	fun sendModels(from: File) {
		val source = RootShell.quote(from.path)
		run(
			"models",
			"""
			mkdir -p $DIR/models
			cd $DIR/models
			for f in *; do [ -f $source/"${'$'}f" ] || rm -f "${'$'}f"; done
			for f in $source/*.glb; do
				name="${'$'}{f##*/}"
				[ -f "${'$'}name" ] && continue
				cat "${'$'}f" > "${'$'}name.new"
				mv "${'$'}name.new" "${'$'}name"
			done
			chmod 700 .
			chown -R "${'$'}owner" .
			chcon -R "${'$'}label" .
			""".trimIndent() + "\n",
		)
	}

	/** Writes a file with [write] (a command up to the file's name). It is moved into place, so it is never half written. */
	private fun put(write: String, name: String) = """
		$write $DIR/$name.new
		chmod 600 $DIR/$name.new
		chown "${'$'}owner" $DIR/$name.new
		chcon "${'$'}label" $DIR/$name.new
		mv $DIR/$name.new $DIR/$name
	""".trimIndent() + "\n"

	private fun run(what: String, commands: String) {
		// The files belong to Home, like the rest of its folder.
		val r = RootShell.run(
			"""
			set -e
			[ -d $FILES ]
			owner="${'$'}(stat -c %u:%g $FILES)"
			label="${'$'}(stat -c %C $FILES)"
			mkdir -p $DIR
			chown "${'$'}owner" $DIR
			chcon "${'$'}label" $DIR
			""".trimIndent() + "\n" + commands,
			timeoutMs = 5_000,
			wholeSystem = true,
		)
		if (r.ok) {
			LogManager.info("[SlimeQuest] Home $what")
		} else {
			LogManager.warning("[SlimeQuest] Home $what: not written (exit ${r.exitCode}) ${r.stderr.trim()}")
		}
	}
}
