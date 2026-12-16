package com.rolika.slimequest.root

import java.io.InputStream
import java.util.concurrent.TimeUnit

/**
 * Runs shell commands as root through `su`.
 *
 * Root comes from an app on the headset and can appear only some time after boot, so callers poll
 * [isAvailable]. The first `su` call makes the root manager ask the user whether SlimeQuest may have
 * root, which can take a while; [ROOT_CHECK_TIMEOUT_MS] leaves time for that. Never call from the main
 * or JS bridge threads: `su` can block.
 */
object RootShell {
	data class Result(val exitCode: Int, val stdout: String, val stderr: String) {
		val ok: Boolean get() = exitCode == 0
	}

	private const val DEFAULT_TIMEOUT_MS = 15_000L

	/** Long enough for the user to answer the root manager's prompt. */
	private const val ROOT_CHECK_TIMEOUT_MS = 60_000L

	@Volatile
	private var cachedAvailable: Boolean? = null

	/** True when `su` works and gives uid 0. The result is cached; pass [refresh] to check again. */
	fun isAvailable(refresh: Boolean = false): Boolean {
		if (!refresh) cachedAvailable?.let { return it }
		val available = run("id -u", timeoutMs = ROOT_CHECK_TIMEOUT_MS).let { it.ok && it.stdout.trim() == "0" }
		cachedAvailable = available
		return available
	}

	/**
	 * Runs [command] with `su -c`. A missing `su` or a timeout gives exit code -1.
	 * [stdin] is written to the command's input (use it for secrets, which then never appear in argv).
	 * [wholeSystem]: see files as the system does. By default `su` keeps the app's own view, where the
	 * data folders of other apps are missing.
	 */
	fun run(
		command: String,
		timeoutMs: Long = DEFAULT_TIMEOUT_MS,
		stdin: String? = null,
		wholeSystem: Boolean = false,
	): Result {
		val process = try {
			ProcessBuilder(listOf("su") + (if (wholeSystem) listOf("-M") else emptyList()) + listOf("-c", command)).start()
		} catch (e: Exception) {
			return Result(-1, "", "su is not available: ${e.message}")
		}
		try {
			process.outputStream.use { out -> if (stdin != null) out.write(stdin.toByteArray(Charsets.UTF_8)) }
		} catch (_: Exception) {
			// The command may exit without reading its input.
		}
		// Read both streams on their own threads so a full pipe cannot block the process. Reads fail with
		// an IOException when the process is killed on timeout; that must not crash the app.
		val out = StreamReader(process.inputStream)
		val err = StreamReader(process.errorStream)
		return try {
			if (!process.waitFor(timeoutMs, TimeUnit.MILLISECONDS)) {
				process.destroyForcibly()
				return Result(-1, out.text(), "timed out after $timeoutMs ms")
			}
			Result(process.exitValue(), out.text(), err.text())
		} catch (e: Exception) {
			process.destroyForcibly()
			Result(-1, out.text(), e.toString())
		}
	}

	/** Quotes [value] as a single shell word. */
	fun quote(value: String): String = "'" + value.replace("'", "'\\''") + "'"

	private class StreamReader(stream: InputStream) {
		@Volatile
		private var result = ""
		private val thread = Thread {
			result = try {
				stream.bufferedReader().readText()
			} catch (_: Exception) {
				""
			}
		}.apply {
			isDaemon = true
			start()
		}

		fun text(): String {
			thread.join(1_000)
			return result
		}
	}
}
