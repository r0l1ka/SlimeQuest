package com.rolika.slimequest.hotspot

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import androidx.core.content.ContextCompat
import com.rolika.slimequest.SecretStore
import com.rolika.slimequest.SlimeQuestOptions
import com.rolika.slimequest.root.RootShell
import com.rolika.slimequest.root.SoftApHelper
import io.eiren.util.logging.LogManager
import java.security.SecureRandom
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

/**
 * Wi-Fi hotspot on the headset for the trackers (experimental).
 *
 * The trackers keep the hotspot as their fallback network, so the hotspot must use exactly the SSID and
 * password they were set up with. On the first start SlimeQuest makes up a network ([generateConfig]:
 * "SlimeQuest 1f287a" and a random password); the user can make a new one or type their own in the
 * SlimeQuest tab. They are stored in the app's private preferences only (the password encrypted, see
 * [SecretStore]) and never leave the device. The app's own GUI shows them, so they can be typed into the
 * tracker setup in SlimeQuest-Helper.
 *
 * How it works (checked on Quest Pro, Horizon OS v2.7):
 *  - Start: [SoftApHelper] run as root through `app_process` asks the system Wi-Fi service for a hotspot
 *    with the full configuration (hidden SSID, client limit, channel, no idle shutdown). If that fails,
 *    `cmd wifi start-softap` starts a basic one. Always 2.4 GHz (trackers do not do 5 GHz), no internet
 *    sharing. It runs next to the home Wi-Fi on 5 GHz.
 *  - DHCP: the system gives the hotspot a random subnet (for example 192.168.232.x), but the system
 *    DHCP server (legacy dnsmasq) only serves 192.168.42-49.x, so clients got no address. SlimeQuest adds
 *    an address from one of those subnets to the hotspot interface; dnsmasq then hands out addresses.
 *  - Staying on: Android turns an idle hotspot off after 10 minutes. The helper disables that; with the
 *    fallback start, SlimeQuest starts the hotspot again. "Turn off automatically" is SlimeQuest's own
 *    timer over connected devices.
 *  - Is it on: the hotspot runs when the system's `hostapd` service runs and a soft AP interface is up.
 *    The interface alone is not enough: after Wi-Fi restarted, `swlan0` stayed up with
 *    hostapd stopped, and SlimeQuest showed the hotspot as on, so "Stop" seemed to do nothing.
 *  - Problems go to [error] as codes the GUI shows as "ERROR: ..." (slimequest-hotspot-error-*).
 */
class HotspotController(
	private val context: Context,
	private val options: SlimeQuestOptions,
	private val executor: ScheduledExecutorService,
	/** The installed Magisk module has this version's `sq_tracking`. */
	private val helperReady: () -> Boolean,
) {
	data class Config(val ssid: String, val passphrase: String)

	enum class State(val web: String) {
		UNKNOWN("unknown"),
		DISABLED("off"),
		ENABLING("starting"),
		ENABLED("on"),
		DISABLING("stopping"),
		FAILED("failed"),
	}

	private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

	@Volatile
	var state: State = State.UNKNOWN
		private set

	/** Interface of the running hotspot, for example `swlan0` on Quest Pro. */
	@Volatile
	var interfaceName: String? = null
		private set

	/** Devices connected to the hotspot; refreshed by [refreshClients]. */
	@Volatile
	var devices: List<HotspotDevice> = emptyList()
		private set

	/** What went wrong last, as a code for the GUI (slimequest-hotspot-error-<code>); null when fine. */
	@Volatile
	var error: String? = null
		private set

	/** System text for [error] (English, never the password); may be empty. */
	@Volatile
	var errorDetail: String = ""
		private set

	private fun fail(code: String, detail: String = "") {
		error = code
		errorDetail = detail.trim().take(MAX_DETAIL)
		LogManager.warning("[SlimeQuest] Hotspot: $code${if (detail.isBlank()) "" else ": ${errorDetail}"}")
	}

	private fun clearError() {
		error = null
		errorDetail = ""
	}

	/** True while SlimeQuest wants the hotspot on (started it and nobody asked to stop it). */
	@Volatile
	private var wanted = false
	private var lastClientSeenMs = 0L
	private val restartTimesMs = ArrayDeque<Long>()

	private val receiver = object : BroadcastReceiver() {
		override fun onReceive(c: Context, intent: Intent) = onApState(intent)
	}

	init {
		if (prefs.getString(KEY_SSID, null) == null) {
			val generated = generateConfig()
			saveConfig(generated.ssid, generated.passphrase)
			LogManager.info("[SlimeQuest] Hotspot: made up a network name and password")
		}
		// Protected system broadcast with the hotspot state, sent to holders of ACCESS_WIFI_STATE. It is not
		// sticky on Horizon OS, so the state at start comes from [syncState] once root is there.
		val sticky = ContextCompat.registerReceiver(
			context,
			receiver,
			IntentFilter(ACTION_WIFI_AP_STATE_CHANGED),
			ContextCompat.RECEIVER_NOT_EXPORTED,
		)
		if (sticky != null) onApState(sticky) else state = State.DISABLED
	}

	private fun onApState(intent: Intent) {
		val previous = state
		state = when (intent.getIntExtra(EXTRA_WIFI_AP_STATE, -1)) {
			10 -> State.DISABLING
			11 -> State.DISABLED
			12 -> State.ENABLING
			13 -> State.ENABLED
			14 -> State.FAILED
			else -> State.UNKNOWN
		}
		interfaceName = intent.getStringExtra(EXTRA_WIFI_AP_INTERFACE_NAME) ?: interfaceName
		when (state) {
			State.ENABLED -> {
				lastClientSeenMs = System.currentTimeMillis()
				executor.execute { fixDhcp() }
			}
			State.DISABLED, State.FAILED -> {
				devices = emptyList()
				if (state == State.FAILED && previous != state) fail("start_failed", "the system reported a hotspot failure")
				if (wanted && previous != state) executor.schedule({ restartIfWanted() }, RESTART_DELAY_S, TimeUnit.SECONDS)
			}
			else -> Unit
		}
	}

	fun loadConfig(): Config? {
		val ssid = prefs.getString(KEY_SSID, null) ?: return null
		return Config(ssid, loadPassphrase())
	}

	private fun loadPassphrase(): String {
		prefs.getString(KEY_PASS_ENCRYPTED, null)?.let { return SecretStore.decrypt(it) ?: "" }
		// Saved before passwords were encrypted: encrypt it now.
		val plain = prefs.getString(KEY_PASS, null) ?: return ""
		prefs.edit().putString(KEY_PASS_ENCRYPTED, SecretStore.encrypt(plain)).remove(KEY_PASS).apply()
		return plain
	}

	/** An empty password keeps the saved one (the open network needs none). */
	fun saveConfig(ssid: String, passphrase: String) {
		val edit = prefs.edit().putString(KEY_SSID, ssid)
		if (passphrase.isNotEmpty()) {
			edit.putString(KEY_PASS_ENCRYPTED, SecretStore.encrypt(passphrase)).remove(KEY_PASS)
		}
		edit.apply()
	}

	/** Null when the config is usable with [security], otherwise the problem as an error code. */
	fun problem(config: Config?, security: String): String? = when {
		config == null || config.ssid.isEmpty() -> "no_network"
		config.ssid.toByteArray(Charsets.UTF_8).size > 32 -> "ssid_too_long"
		security == "open" -> null
		config.passphrase.length !in 8..63 -> "password_length"
		config.passphrase.any { it.code !in 0x20..0x7E } -> "password_chars"
		else -> null
	}

	/** Blocking: runs root commands. Call off the main and JS bridge threads. */
	fun start(): Boolean {
		val config = loadConfig()
		val security = options.hotspotSecurity
		problem(config, security)?.let {
			fail(it)
			state = State.FAILED
			return false
		}
		if (!RootShell.isAvailable()) {
			fail("no_root")
			state = State.FAILED
			return false
		}
		clearError()
		wanted = true
		syncState()
		if (state == State.ENABLED) return true
		state = State.ENABLING
		val helperError = startWithHelper(config!!, security)
		val cmdError = if (helperError == null) null else startWithCmd(config, security)
		if (helperError != null && cmdError != null) {
			wanted = false
			state = State.FAILED
			fail("start_failed", cmdError.ifEmpty { helperError })
			return false
		}
		// The system brings the hotspot up a moment after the command returns.
		if (!waitUntil(on = true)) {
			wanted = false
			state = State.FAILED
			fail("not_up")
			return false
		}
		return true
	}

	/** Applies changed settings (Save & Apply): stops the hotspot if it runs, then starts it. Blocking. */
	fun restart(): Boolean {
		syncState()
		if (state == State.ENABLED || state == State.ENABLING) {
			if (!stop()) return false
		}
		return start()
	}

	/** Checks every half second, up to [WAIT_MS], whether the hotspot is on (or off). */
	private fun waitUntil(on: Boolean): Boolean {
		val until = System.currentTimeMillis() + WAIT_MS
		while (true) {
			syncState()
			if ((state == State.ENABLED) == on && state != State.DISABLING) return true
			if (System.currentTimeMillis() >= until) return false
			Thread.sleep(500)
		}
	}

	/** Null when the system took the request, otherwise what it said. */
	private fun startWithHelper(config: Config, security: String): String? {
		val apk = context.applicationInfo.sourceDir
		val channel = options.hotspotChannel.toIntOrNull()?.takeIf { it in 1..13 } ?: 0
		val cmd = "CLASSPATH=${RootShell.quote(apk)} app_process /system/bin ${SoftApHelper::class.java.name}" +
			" security=$security channel=$channel hidden=${options.hotspotHidden}" +
			" max=${options.hotspotMaxClients} autoShutdown=false"
		val r = RootShell.run(cmd, timeoutMs = 20_000, stdin = "${config.ssid}\n${config.passphrase}\n")
		val line = r.stdout.lines().lastOrNull { it.startsWith("OK") || it.startsWith("ERROR") } ?: r.stderr.trim()
		LogManager.info("[SlimeQuest] Hotspot: system API start: $line")
		return if (line == "OK") null else line.removePrefix("ERROR").trim()
	}

	/** Null when the system took the request, otherwise what it said. */
	private fun startWithCmd(config: Config, security: String): String? {
		val cmd = buildString {
			append("cmd wifi start-softap ").append(RootShell.quote(config.ssid)).append(' ')
			when (security) {
				"open" -> append("open")
				"wpa2_wpa3" -> append("wpa3_transition ").append(RootShell.quote(config.passphrase))
				else -> append("wpa2 ").append(RootShell.quote(config.passphrase))
			}
			append(" -b 2")
			// 2.4 GHz channel n is at 2407 + 5n MHz (channel 1 = 2412 MHz).
			options.hotspotChannel.toIntOrNull()?.takeIf { it in 1..13 }?.let { append(" -f ").append(2407 + 5 * it) }
		}
		val r = RootShell.run(cmd)
		// Never log the command itself: it contains the password.
		val last = r.stdout.trim().lines().lastOrNull().orEmpty()
		LogManager.info("[SlimeQuest] Hotspot: fallback start-softap exit ${r.exitCode}: $last")
		return if (r.ok && !r.stdout.contains("fail", ignoreCase = true)) null else last.ifEmpty { r.stderr.trim() }
	}

	/** Blocking: runs root commands. Call off the main and JS bridge threads. */
	fun stop(): Boolean {
		wanted = false
		if (!RootShell.isAvailable()) {
			fail("no_root")
			return false
		}
		clearError()
		state = State.DISABLING
		val r = RootShell.run("cmd wifi stop-softap")
		LogManager.info("[SlimeQuest] Hotspot: stop-softap exit ${r.exitCode}")
		if (!waitUntil(on = false)) {
			fail("stop_failed", r.stderr.ifBlank { r.stdout })
			state = State.ENABLED
			return false
		}
		return true
	}

	/** The hotspot went off without SlimeQuest asking: start it again, but not in a tight loop. */
	private fun restartIfWanted() {
		if (!wanted || state == State.ENABLED || state == State.ENABLING) return
		val now = System.currentTimeMillis()
		while (restartTimesMs.isNotEmpty() && now - restartTimesMs.first() > RESTART_WINDOW_MS) restartTimesMs.removeFirst()
		if (restartTimesMs.size >= MAX_RESTARTS) {
			fail("keeps_stopping", "stopped ${restartTimesMs.size} times in a few minutes")
			wanted = false
			return
		}
		restartTimesMs.addLast(now)
		LogManager.info("[SlimeQuest] Hotspot: went off unexpectedly, starting it again")
		start()
	}

	/**
	 * Adds an address from the legacy DHCP subnets (192.168.42-49.x) to the hotspot interface, so the system
	 * dnsmasq serves its clients, and the route to that subnet the system uses for the interface. Picks a
	 * subnet no other interface uses. Runtime only: gone when the hotspot stops.
	 *
	 * The address alone is not enough: an address left from an earlier hotspot survived a
	 * restart while its route was dropped, so the tracker had an address but the headset could not answer
	 * it. So the route is checked every time, and every [DHCP_CHECK_MS] while the hotspot is on.
	 */
	private fun fixDhcp() {
		lastDhcpCheckMs = System.currentTimeMillis()
		val iface = interfaceName ?: findApInterface()?.also { interfaceName = it } ?: run {
			LogManager.warning("[SlimeQuest] Hotspot: interface not found, DHCP not fixed")
			return
		}
		val r = RootShell.run("ip -4 -o addr show; echo ROUTES; ip route show table local_network", timeoutMs = 5_000)
		if (!r.ok) return
		val lines = r.stdout.lines()
		val split = lines.indexOf("ROUTES").takeIf { it >= 0 } ?: lines.size
		val routeLines = lines.drop(split + 1)
		val addresses = lines.take(split).mapNotNull { line ->
			val parts = line.trim().split(Regex("\\s+"))
			val i = parts.indexOf("inet")
			if (i < 1 || i + 1 >= parts.size) null else parts[1].trimEnd(':') to parts[i + 1].substringBefore('/')
		}
		val legacy = Regex("^192\\.168\\.(4[2-9])\\.")
		// Keep the subnet the interface already has: clients may hold leases in it.
		val current = addresses.firstNotNullOfOrNull { (name, ip) ->
			if (name == iface) legacy.find(ip)?.groupValues?.get(1)?.toInt() else null
		}
		val used = addresses.filter { it.first != iface }.mapNotNull { legacy.find(it.second)?.groupValues?.get(1)?.toInt() }.toSet()
		val subnet = current ?: LEGACY_SUBNETS.firstOrNull { it !in used } ?: run {
			LogManager.warning("[SlimeQuest] Hotspot: no free DHCP subnet for $iface")
			return
		}
		val routed = routeLines.any { it.trim().startsWith("192.168.$subnet.0/24 dev $iface ") }
		if (current != null && routed) {
			dhcpSubnet = "192.168.$subnet.0/24"
			return
		}
		val q = RootShell.quote(iface)
		val fix = RootShell.run(
			"ip addr replace 192.168.$subnet.1/24 dev $q && " +
				"ip route replace 192.168.$subnet.0/24 dev $q table local_network proto static scope link",
			timeoutMs = 5_000,
		)
		val what = if (current != null) "route restored for" else "subnet"
		LogManager.info("[SlimeQuest] Hotspot: DHCP $what 192.168.$subnet.0/24 on $iface, exit ${fix.exitCode}")
		dhcpSubnet = if (fix.ok) "192.168.$subnet.0/24" else null
	}

	/** The subnet the hotspot hands out addresses in; null while it is off. */
	@Volatile
	var dhcpSubnet: String? = null
		private set

	@Volatile
	private var lastDhcpCheckMs = 0L

	/**
	 * Asks the system whether the hotspot runs ([runningInterface]), because the state broadcast is not
	 * sticky: after SlimeQuest restarts it would not know about a hotspot that is already running. While
	 * starting, "not running yet" is not a change. Blocking: runs root commands.
	 */
	fun syncState() {
		val iface = runningInterface()
		if (iface != null) {
			interfaceName = iface
			if (state != State.ENABLED && state != State.DISABLING) {
				state = State.ENABLED
				lastClientSeenMs = System.currentTimeMillis()
				if (options.connectionMode == "hotspot") wanted = true
				fixDhcp()
			}
		} else if (state == State.ENABLED || state == State.DISABLING || state == State.UNKNOWN) {
			val wentOff = state == State.ENABLED
			state = State.DISABLED
			devices = emptyList()
			dhcpSubnet = null
			// Went off without SlimeQuest asking (for example Wi-Fi was restarted): start it again.
			if (wentOff && wanted) executor.schedule({ restartIfWanted() }, RESTART_DELAY_S, TimeUnit.SECONDS)
		}
	}

	/** The interface of the running hotspot, or null when it is off: hostapd runs and the interface is up. */
	private fun runningInterface(): String? {
		val r = RootShell.run(
			"getprop init.svc.hostapd; getprop init.svc.vendor.hostapd; ip -o link show up",
			timeoutMs = 5_000,
		)
		if (!r.ok) return null
		val lines = r.stdout.lines()
		// Devices name the hostapd service differently; with neither name known, the interface decides.
		val service = lines.take(2).map { it.trim() }.firstOrNull { it.isNotEmpty() }
		if (service != null && service != "running") return null
		return apInterface(lines.drop(2))
	}

	/** The interface of a soft AP: the first up interface with a soft AP name. Runs no command. */
	private fun apInterface(links: List<String>): String? = links
		.mapNotNull { Regex("^\\d+: ([^:@ ]+)").find(it.trim())?.groupValues?.get(1) }
		.firstOrNull { it.startsWith("swlan") || it.startsWith("ap") || it == "wlan1" }

	private fun findApInterface(): String? {
		val r = RootShell.run("ip -o link show up", timeoutMs = 5_000)
		return if (r.ok) apInterface(r.stdout.lines()) else null
	}

	/** Blocking: disconnects a device; it may join again at once, as a tracker does by itself. */
	fun disconnect(mac: String) {
		val iface = interfaceName
		if (state != State.ENABLED || iface == null || !helperReady()) return
		val problem = HotspotDevices.disconnect(iface, mac)
		if (problem != null) LogManager.warning("[SlimeQuest] Hotspot: $problem")
		devices = HotspotDevices.read(iface, askAccessPoint = true)
	}

	/** Blocking: counts devices on the hotspot and applies "Turn off automatically". */
	fun refreshClients() {
		if (RootShell.isAvailable()) syncState()
		val iface = interfaceName
		if (state != State.ENABLED || iface == null || !RootShell.isAvailable()) {
			devices = emptyList()
			return
		}
		devices = HotspotDevices.read(iface, helperReady())
		val now = System.currentTimeMillis()
		if (now - lastDhcpCheckMs >= DHCP_CHECK_MS) fixDhcp()
		if (devices.isNotEmpty()) lastClientSeenMs = now
		val autoOffMs = options.hotspotAutoOffMinutes * 60_000L
		if (autoOffMs > 0 && wanted && now - lastClientSeenMs > autoOffMs) {
			LogManager.info("[SlimeQuest] Hotspot: no devices for ${options.hotspotAutoOffMinutes} min, turning off")
			stop()
		}
	}

	companion object {
		/** Password characters: no look-alikes (i, l, 1, o, 0), easy to read off the headset and type. */
		private const val PASSWORD_CHARS = "abcdefghjkmnpqrstuvwxyz23456789"

		/**
		 * A new network: "SlimeQuest " and 6 random hex digits, and a password of 3 groups of 4 characters
		 * (about 59 bits), for example "k7mp-q2xz-9ab4". Not saved.
		 */
		fun generateConfig(): Config {
			val random = SecureRandom()
			val suffix = (1..3).joinToString("") { "%02x".format(random.nextInt(256)) }
			val password = (1..3).joinToString("-") {
				(1..4).map { PASSWORD_CHARS[random.nextInt(PASSWORD_CHARS.length)] }.joinToString("")
			}
			return Config("SlimeQuest $suffix", password)
		}

		private const val PREFS = "slimequest_hotspot"
		private const val KEY_SSID = "ssid"
		/** Plain text, only in old installs; moved to [KEY_PASS_ENCRYPTED] when read. */
		private const val KEY_PASS = "passphrase"
		private const val KEY_PASS_ENCRYPTED = "passphrase_encrypted"

		/** Subnets the legacy DHCP server serves (config_tether_dhcp_range), most common first. */
		private val LEGACY_SUBNETS = listOf(43, 42, 44, 45, 46, 47, 48, 49)

		private const val RESTART_DELAY_S = 3L

		/** How often the DHCP address and route are checked while the hotspot is on. */
		private const val DHCP_CHECK_MS = 30_000L

		/** How long the system gets to turn the hotspot on or off. */
		private const val WAIT_MS = 12_000L
		private const val MAX_DETAIL = 200
		private const val RESTART_WINDOW_MS = 5 * 60_000L
		private const val MAX_RESTARTS = 3

		// WifiManager.WIFI_AP_STATE_CHANGED_ACTION and its extras are @SystemApi, so they are spelled out.
		private const val ACTION_WIFI_AP_STATE_CHANGED = "android.net.wifi.WIFI_AP_STATE_CHANGED"
		private const val EXTRA_WIFI_AP_STATE = "wifi_state"
		private const val EXTRA_WIFI_AP_INTERFACE_NAME = "android.net.wifi.extra.WIFI_AP_INTERFACE_NAME"
	}
}
