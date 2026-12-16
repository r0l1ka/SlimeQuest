package com.rolika.slimequest.feed

import com.rolika.slimequest.battery.BatterySummary
import dev.slimevr.VRServer
import dev.slimevr.tracking.processor.skeleton.HumanSkeleton
import io.eiren.util.logging.LogManager
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.SocketAddress
import java.net.SocketException
import java.nio.ByteBuffer
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread

/**
 * Local server for SlimeQuest's parts in other apps: the one in Home gets what to show, the one in Quick
 * controls the trackers' battery. Listens on 127.0.0.1 only; a part is forgotten when it says nothing for
 * [SqFeed.SUBSCRIBER_TIMEOUT_MS].
 */
class ModuleFeedServer(
	private val server: VRServer,
	private val version: String,
	private val batterySummary: () -> BatterySummary,
	/** What Home shows now (trackers, skeleton), for modules that want objects; asked on every tick. */
	private val scene: (HumanSkeleton) -> SqFeed.Scene? = { null },
	/** Whether the user wants the trackers' battery in Quick controls; if not, that module is told of no trackers. */
	private val showInMenu: () -> Boolean = { true },
	/** Called with a module's name when it subscribes. */
	private val onModule: (String) -> Unit = {},
) {
	data class Subscriber(
		val address: SocketAddress,
		val name: String,
		val app: String,
		val pid: Int,
		val caps: Int,
		@Volatile var lastSeenMs: Long,
	)

	private val subscribers = ConcurrentHashMap<SocketAddress, Subscriber>()
	private val seq = AtomicInteger(0)

	@Volatile
	private var socket: DatagramSocket? = null

	/** SlimeVR's current skeleton. Only used on the VRServer thread. */
	private var skeleton: HumanSkeleton? = null

	private var lastObjectsNs = 0L

	fun start() {
		if (socket != null) return
		val s = try {
			// Not getLoopbackAddress(): on Android that is ::1, where modules on 127.0.0.1 are not heard.
			DatagramSocket(InetSocketAddress(InetAddress.getByAddress(byteArrayOf(127, 0, 0, 1)), SqFeed.PORT))
		} catch (e: SocketException) {
			LogManager.severe("[SlimeQuest] Feed: cannot bind 127.0.0.1:${SqFeed.PORT}", e)
			return
		}
		socket = s
		// The callback only tells which skeleton object is current (it comes when one is made, not on every
		// update), so the skeleton is read on every tick.
		server.addSkeletonUpdatedCallback { skeleton = it }
		server.addOnTick { skeleton?.let { onTick(it) } }
		thread(name = "SlimeQuest-Feed-Rx", isDaemon = true) { receiveLoop(s) }
		thread(name = "SlimeQuest-Feed-Status", isDaemon = true) { statusLoop() }
		LogManager.info("[SlimeQuest] Feed: listening on 127.0.0.1:${SqFeed.PORT}")
	}

	private fun receiveLoop(s: DatagramSocket) {
		val buf = ByteArray(SqFeed.MAX_PACKET)
		while (!s.isClosed) {
			val packet = DatagramPacket(buf, buf.size)
			try {
				s.receive(packet)
				handle(packet.socketAddress, ByteBuffer.wrap(packet.data, 0, packet.length))
			} catch (e: SocketException) {
				if (s.isClosed) return
				LogManager.warning("[SlimeQuest] Feed: receive failed: $e")
			} catch (e: Exception) {
				// A malformed packet from one module must not stop the feed for the others.
				LogManager.warning("[SlimeQuest] Feed: bad packet from ${packet.socketAddress}: $e")
			}
		}
	}

	private fun handle(from: SocketAddress, b: ByteBuffer) {
		val type = SqFeed.readHeader(b)
		if (type < 0) return
		val now = System.currentTimeMillis()
		when (type) {
			SqFeed.TYPE_HELLO -> {
				val proto = b.getShort().toInt() and 0xFFFF
				val caps = b.getShort().toInt() and 0xFFFF
				val pid = b.getInt()
				val name = SqFeed.readShortString(b)
				val app = SqFeed.readShortString(b)
				val isNew = !subscribers.containsKey(from)
				subscribers[from] = Subscriber(from, name, app, pid, caps, now)
				if (isNew) {
					LogManager.info("[SlimeQuest] Feed: module '$name' (proto $proto) in $app, pid $pid")
					onModule(name)
				}
				sendHelloAck(from)
				sendStatus(subscribers[from]!!)
			}

			SqFeed.TYPE_PING -> subscribers[from]?.lastSeenMs = now
		}
	}

	private fun sendHelloAck(to: SocketAddress) {
		val b = SqFeed.newPacket(SqFeed.TYPE_HELLO_ACK, seq.incrementAndGet())
		b.putShort(SqFeed.PROTO_VERSION.toShort())
		b.putShort(0)
		SqFeed.writeShortString(b, version)
		send(to, b)
	}

	/** Runs on the VRServer thread. */
	private fun onTick(skeleton: HumanSkeleton) {
		val now = scene(skeleton)
		val nowNs = System.nanoTime()
		if (nowNs - lastObjectsNs < OBJECTS_MIN_INTERVAL_NS) return
		val all = subscribers.values
		if (all.isEmpty()) return
		lastObjectsNs = nowNs
		val showing = all.filter { it.caps and SqFeed.CAP_WANTS_OBJECTS != 0 }
		if (showing.isNotEmpty() && now != null) sendObjects(showing, now)
	}

	private fun sendObjects(targets: List<Subscriber>, scene: SqFeed.Scene) {
		val b = SqFeed.newPacket(SqFeed.TYPE_OBJECTS, seq.incrementAndGet(), SqFeed.MAX_OBJECTS_PACKET)
		b.putLong(scene.headTimeNs)
		b.putFloat(scene.headPosition.x)
		b.putFloat(scene.headPosition.y)
		b.putFloat(scene.headPosition.z)
		b.putFloat(scene.headRotation.x)
		b.putFloat(scene.headRotation.y)
		b.putFloat(scene.headRotation.z)
		b.putFloat(scene.headRotation.w)
		val sent = scene.objects().take((b.remaining() - 4) / SqFeed.OBJECT_SIZE)
		b.putShort(sent.size.toShort())
		b.putShort(0)
		for (o in sent) {
			b.putInt(o.id)
			b.putLong(o.model)
			b.putFloat(o.position.x)
			b.putFloat(o.position.y)
			b.putFloat(o.position.z)
			b.putFloat(o.rotation.x)
			b.putFloat(o.rotation.y)
			b.putFloat(o.rotation.z)
			b.putFloat(o.rotation.w)
			b.putFloat(o.scale.x)
			b.putFloat(o.scale.y)
			b.putFloat(o.scale.z)
			b.putFloat(o.battery)
		}
		for (t in targets) send(t.address, b)
	}

	private fun statusLoop() {
		while (socket?.isClosed == false) {
			try {
				Thread.sleep(STATUS_INTERVAL_MS)
				val now = System.currentTimeMillis()
				subscribers.values.removeIf { sub ->
					(now - sub.lastSeenMs > SqFeed.SUBSCRIBER_TIMEOUT_MS).also {
						if (it) LogManager.info("[SlimeQuest] Feed: module '${sub.name}' timed out")
					}
				}
				for (sub in subscribers.values) {
					if (sub.caps and SqFeed.CAP_WANTS_STATUS != 0) sendStatus(sub)
				}
			} catch (_: InterruptedException) {
				return
			} catch (e: Exception) {
				LogManager.warning("[SlimeQuest] Feed: status loop: $e")
			}
		}
	}

	private fun sendStatus(to: Subscriber) {
		val s = if (to.name == SqFeed.MODULE_MENU && !showInMenu()) BatterySummary.EMPTY else batterySummary()
		val b = SqFeed.newPacket(SqFeed.TYPE_STATUS, seq.incrementAndGet())
		b.putShort(s.trackers.toShort())
		b.putShort(s.withBattery.toShort())
		b.putFloat(s.average ?: -1f)
		b.putFloat(s.lowest ?: -1f)
		b.putShort((s.lowestTrackerId ?: SqFeed.NO_TRACKER_ID).toShort())
		val maxEntries = (b.remaining() - 2) / SqFeed.STATUS_ENTRY_SIZE
		val entries = s.entries.take(maxEntries)
		b.putShort(entries.size.toShort())
		for (e in entries) {
			b.putShort(e.trackerId.toShort())
			b.put(e.positionId.toByte())
			b.put(e.statusId.toByte())
			b.putFloat(e.battery ?: -1f)
			b.putFloat(0f)
		}
		send(to.address, b)
	}

	private fun send(to: SocketAddress, b: ByteBuffer) {
		val s = socket ?: return
		try {
			s.send(DatagramPacket(b.array(), b.position(), to))
		} catch (e: Exception) {
			LogManager.warning("[SlimeQuest] Feed: send to $to failed: $e")
		}
	}

	fun stop() {
		socket?.close()
		socket = null
		subscribers.clear()
	}

	companion object {
		/** A little under one turn of the server loop (8 ms), so that none is left out. */
		private const val OBJECTS_MIN_INTERVAL_NS = 6_000_000L
		private const val STATUS_INTERVAL_MS = 1_000L
	}
}
