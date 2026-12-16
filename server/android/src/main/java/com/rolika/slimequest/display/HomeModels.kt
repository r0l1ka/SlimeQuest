package com.rolika.slimequest.display

import android.content.Context
import com.rolika.slimequest.root.HomeSettings
import dev.slimevr.tracking.trackers.Tracker
import io.eiren.util.logging.LogManager
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executor

/**
 * The models the headset shows: which model every tracker has, and the models' files in the form Home
 * wants them. The GUI makes both (gui: homeModels.ts) whenever something about them changes; they are kept
 * here, so trackers show up without the GUI being open, and copied to Home's own folder.
 *
 * A file is named after what it was made from (16 hex digits), so one name always means the same model.
 */
class HomeModels(private val context: Context, private val worker: Executor) {
	/** [file]: the model's name as a number; [scale]: 1 = its own size; [depth]: its thickness along Z at that size, metres. */
	data class Model(val file: Long, val scale: Float, val depth: Float)

	private class Table(
		val main: Model?,
		val extension: Model?,
		val bone: Model?,
		val trackers: Map<String, Model>,
	) {
		val all get() = listOfNotNull(main, extension, bone) + trackers.values
	}

	private val dir = File(context.filesDir, "home-models")
	private val tableFile = File(dir, "models.json")

	@Volatile
	private var table = Table(null, null, null, emptyMap())

	init {
		runCatching { if (tableFile.exists()) table = read(tableFile.readText()) }
			.onFailure { LogManager.warning("[SlimeQuest] Home models: can't read the saved list: $it") }
	}

	val bone get() = table.bone

	/** The tracker's own model, else the one for its kind: the same rule as in the GUI (store.ts). */
	fun of(tracker: Tracker): Model? {
		val now = table
		return now.trackers[key(tracker)] ?: if (tracker.trackerNum > 0) now.extension else now.main
	}

	/** Like trackerKey in the GUI: the board's MAC address (or the tracker's name) and the IMU's number. */
	private fun key(tracker: Tracker): String {
		val board = tracker.device?.hardwareIdentifier?.takeIf { it.isNotEmpty() } ?: "name:${tracker.customName}"
		return "$board#${tracker.trackerNum}"
	}

	/** Names of the models that are already here: the GUI doesn't make these again. */
	fun files(): List<String> = dir.listFiles { f -> f.name.endsWith(GLB) }?.map { it.name.removeSuffix(GLB) } ?: emptyList()

	fun put(name: String, glb: ByteArray) {
		require(NAME.matches(name)) { "bad model name" }
		dir.mkdirs()
		val part = File(dir, "$name.new")
		part.writeBytes(glb)
		part.renameTo(File(dir, name + GLB))
	}

	/** The GUI's new list, once every file in it was [put]. */
	fun set(json: String) {
		val next = read(json)
		dir.mkdirs()
		tableFile.writeText(json)
		table = next
		worker.execute {
			val used = next.all.map { it.file }.toSet()
			for (name in files()) if (name.toULong(16).toLong() !in used) File(dir, name + GLB).delete()
			send()
		}
	}

	/** Copies the files to Home. On the worker, needs root. */
	fun send() {
		if (files().isNotEmpty()) HomeSettings.sendModels(dir)
	}

	private fun read(json: String): Table {
		val o = JSONObject(json)
		fun model(m: JSONObject?) = m?.let {
			Model(it.getString("file").toULong(16).toLong(), it.getDouble("scale").toFloat(), it.getDouble("depth").toFloat())
		}
		val trackers = o.optJSONObject("trackers") ?: JSONObject()
		return Table(
			main = model(o.optJSONObject("main")),
			extension = model(o.optJSONObject("extension")),
			bone = model(o.optJSONObject("bone")),
			trackers = trackers.keys().asSequence().associateWith { model(trackers.getJSONObject(it))!! },
		)
	}

	private companion object {
		const val GLB = ".glb"
		val NAME = Regex("[0-9a-f]{16}")
	}
}
