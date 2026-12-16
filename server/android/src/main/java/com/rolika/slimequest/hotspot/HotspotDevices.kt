package com.rolika.slimequest.hotspot

import com.rolika.slimequest.root.RootShell
import com.rolika.slimequest.tracking.SystemTracking

/**
 * A device on the headset's hotspot. Null means unknown. [signal] is in dBm (Quest Pro's Wi-Fi driver never
 * tells it), [seconds] is how long it has been connected, [security] is open, wpa2, wpa3 or other and [host]
 * the name it gave itself in the network (trackers give none).
 */
data class HotspotDevice(
	val mac: String,
	val ip: String?,
	val signal: Int? = null,
	val seconds: Long? = null,
	val security: String? = null,
	val host: String? = null,
)

/**
 * Finds out which devices are connected to the hotspot. Blocking: runs root commands.
 *
 * The access point itself knows it (`sq_tracking stations`, see slimequest/native/src/stations.cpp). The
 * system's neighbour list and the DHCP server's list add the addresses and names; alone they aren't enough,
 * as they keep devices that have left.
 */
object HotspotDevices {
	private const val TIMEOUT_MS = 5_000L
	private const val LEASES = "/data/misc/dhcp/dnsmasq.leases"
	private val STATION = Regex("^([0-9a-fA-F:]{17}) (\\d+) (-?\\d+) (\\w+)$")
	private val MAC = Regex("^([0-9a-f]{2}:){5}[0-9a-f]{2}$")
	private val NEIGHBOUR = Regex("^(\\S+) .*lladdr (\\S+)")

	/** "lease <until> <hardware address> <address> <name or *> <client id>" */
	private val LEASE = Regex("^lease \\d+ ([0-9a-fA-F:]{17}) (\\S+) (\\S+)")

	/** [askAccessPoint]: the installed Magisk module has the helper for it. */
	fun read(iface: String, askAccessPoint: Boolean): List<HotspotDevice> {
		val name = RootShell.quote(iface)
		val stations = if (askAccessPoint) "${SystemTracking.HELPER} stations $name; " else ""
		val command = "${stations}sed 's/^/lease /' $LEASES 2>/dev/null; ip neigh show dev $name"
		return parse(RootShell.run(command, TIMEOUT_MS).stdout.lines().map { it.trim() })
	}

	/** Disconnects a device; it may join again at once. Null when done, otherwise what went wrong. */
	fun disconnect(iface: String, mac: String): String? {
		if (!MAC.matches(mac)) return "not a hardware address"
		val r = RootShell.run("${SystemTracking.HELPER} disconnect ${RootShell.quote(iface)} $mac", TIMEOUT_MS)
		return if (r.ok) null else "disconnect: exit ${r.exitCode} ${r.stderr.trim()}"
	}

	private fun parse(lines: List<String>): List<HotspotDevice> {
		val leases = lines.mapNotNull { LEASE.find(it)?.destructured }
			.associate { (mac, ip, host) -> mac.lowercase() to (ip to host.takeIf { it != "*" }) }
		// A device can have an IPv4 and an IPv6 address; trackers use the first kind.
		val addresses = HashMap<String, String?>()
		for ((ip, mac) in lines.filter { "FAILED" !in it && !it.startsWith("lease ") }.mapNotNull { NEIGHBOUR.find(it)?.destructured }) {
			if (':' !in ip) addresses[mac.lowercase()] = ip else addresses.putIfAbsent(mac.lowercase(), null)
		}

		fun ip(mac: String) = addresses[mac] ?: leases[mac]?.first
		fun host(mac: String) = leases[mac]?.second
		// Without "end" the access point didn't answer: better the neighbours than an empty list.
		if ("end" !in lines) return addresses.keys.map { HotspotDevice(it, ip(it), host = host(it)) }
		return lines.mapNotNull { STATION.find(it)?.destructured }.map { (address, seconds, signal, security) ->
			val mac = address.lowercase()
			HotspotDevice(mac, ip(mac), signal.toInt().takeIf { it < 0 }, seconds.toLong(), security, host(mac))
		}
	}
}
