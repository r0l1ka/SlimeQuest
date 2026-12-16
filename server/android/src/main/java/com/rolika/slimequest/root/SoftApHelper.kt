package com.rolika.slimequest.root

import android.os.IBinder

/**
 * Root helper that starts the hotspot through the system Wi-Fi service with a full SoftApConfiguration:
 * hidden SSID, client limit, channel and no idle shutdown, none of which `cmd wifi start-softap` offers.
 *
 * It is not part of the app's UI process: [HotspotController] runs it as root with `app_process`, using
 * the SlimeQuest APK as the class path. Root (uid 0) passes the system's permission checks for the
 * Wi-Fi service, the same way `cmd wifi` does from the shell.
 *
 * Arguments: `security=wpa2|wpa2_wpa3|open channel=0..13 hidden=true|false max=1..32 autoShutdown=true|false`.
 * The SSID and the password come on stdin, one per line, so the password never shows up in a process list.
 * Prints `OK`, or `ERROR <reason>` (never the password).
 *
 * Everything is reflection: SoftApConfiguration.Builder and IWifiManager are system APIs that are not in
 * the public SDK this app compiles against.
 */
object SoftApHelper {
	// SoftApConfiguration constants (system API).
	private const val SECURITY_TYPE_OPEN = 0
	private const val SECURITY_TYPE_WPA2_PSK = 1
	private const val SECURITY_TYPE_WPA3_SAE_TRANSITION = 2
	private const val BAND_2GHZ = 1

	@JvmStatic
	fun main(args: Array<String>) {
		try {
			val opts = args.associate { it.substringBefore('=') to it.substringAfter('=', "") }
			val input = System.`in`.bufferedReader()
			val ssid = input.readLine()?.takeIf { it.isNotEmpty() } ?: throw IllegalArgumentException("no SSID on stdin")
			val passphrase = input.readLine() ?: ""

			val config = buildConfig(
				ssid = ssid,
				passphrase = passphrase,
				security = opts["security"] ?: "wpa2",
				channel = opts["channel"]?.toIntOrNull() ?: 0,
				hidden = opts["hidden"] == "true",
				maxClients = opts["max"]?.toIntOrNull() ?: 0,
				autoShutdown = opts["autoShutdown"] == "true",
			)

			val binder = Class.forName("android.os.ServiceManager")
				.getMethod("getService", String::class.java)
				.invoke(null, "wifi") as? IBinder ?: throw IllegalStateException("wifi service not found")
			val wifi = Class.forName("android.net.wifi.IWifiManager\$Stub")
				.getMethod("asInterface", IBinder::class.java)
				.invoke(null, binder)!!
			val start = wifi.javaClass.methods.firstOrNull { it.name == "startTetheredHotspot" }
				?: throw IllegalStateException("startTetheredHotspot not found")
			// Android 12+ takes the caller's package; "root" is the package name the system maps to uid 0.
			val ok = when (start.parameterTypes.size) {
				1 -> start.invoke(wifi, config)
				2 -> start.invoke(wifi, config, "root")
				else -> throw IllegalStateException("unexpected startTetheredHotspot signature")
			}
			println(if (ok == true) "OK" else "ERROR startTetheredHotspot returned $ok")
		} catch (t: Throwable) {
			val cause = (t as? java.lang.reflect.InvocationTargetException)?.targetException ?: t
			println("ERROR ${cause.javaClass.simpleName}: ${cause.message}")
		}
	}

	private fun buildConfig(
		ssid: String,
		passphrase: String,
		security: String,
		channel: Int,
		hidden: Boolean,
		maxClients: Int,
		autoShutdown: Boolean,
	): Any {
		val builderClass = Class.forName("android.net.wifi.SoftApConfiguration\$Builder")
		val builder = builderClass.getConstructor().newInstance()

		fun call(name: String, vararg values: Any?) {
			val method = builderClass.methods.firstOrNull { it.name == name && it.parameterTypes.size == values.size }
				?: throw IllegalStateException("SoftApConfiguration.Builder.$name not found")
			method.invoke(builder, *values)
		}

		call("setSsid", ssid)
		when (security) {
			"open" -> call("setPassphrase", null, SECURITY_TYPE_OPEN)
			"wpa2_wpa3" -> call("setPassphrase", passphrase, SECURITY_TYPE_WPA3_SAE_TRANSITION)
			else -> call("setPassphrase", passphrase, SECURITY_TYPE_WPA2_PSK)
		}
		if (channel in 1..13) call("setChannel", channel, BAND_2GHZ) else call("setBand", BAND_2GHZ)
		call("setHiddenSsid", hidden)
		if (maxClients > 0) call("setMaxNumberOfClients", maxClients)
		call("setAutoShutdownEnabled", autoShutdown)
		return builderClass.getMethod("build").invoke(builder)!!
	}
}
