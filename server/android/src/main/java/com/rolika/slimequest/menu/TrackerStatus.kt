package com.rolika.slimequest.menu

import com.rolika.slimequest.feed.SqFeed
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.SocketTimeoutException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.concurrent.thread

/**
 * The trackers' charge from the SlimeQuest app, over SQ Feed ([SqFeed]), while the menu is
 * open. [onChange] is called on another thread, with null when there is nothing to show: the app isn't
 * running, no tracker tells its charge, or the user doesn't want it in the menu.
 */
class TrackerStatus(private val onChange: (Charge?) -> Unit) {
	/** Both 0..1. [average] is of all trackers, [lowest] of the one with the least. */
	data class Charge(val average: Float, val lowest: Float)

	/** The thread that listens now; another one ends by itself. */
	@Volatile
	private var listener: Thread? = null

	fun start() {
		if (listener != null) return
		val next = thread(name = "SlimeQuest-Menu", isDaemon = true, start = false) {
			while (isCurrent()) {
				try {
					listen()
				} catch (_: Exception) {
					// Nobody listens there: the app isn't running.
					if (isCurrent()) onChange(null)
					Thread.sleep(1_000)
				}
			}
		}
		listener = next
		next.start()
	}

	fun stop() {
		listener = null
	}

	private fun isCurrent() = listener === Thread.currentThread()

	private fun listen() = DatagramSocket().use { socket ->
		socket.connect(InetAddress.getByAddress(byteArrayOf(127, 0, 0, 1)), SqFeed.PORT)
		socket.soTimeout = 1_000
		val hello = hello()
		val packet = DatagramPacket(ByteArray(SqFeed.MAX_PACKET), SqFeed.MAX_PACKET)
		var helloAt = 0L
		var heardAt = System.currentTimeMillis()
		while (isCurrent()) {
			val now = System.currentTimeMillis()
			if (now - helloAt >= 1_000) {
				socket.send(DatagramPacket(hello, hello.size))
				helloAt = now
			}
			try {
				packet.length = SqFeed.MAX_PACKET
				socket.receive(packet)
				val b = ByteBuffer.wrap(packet.data, 0, packet.length).order(ByteOrder.LITTLE_ENDIAN)
				if (packet.length < SqFeed.HEADER_SIZE + 12 || b.getInt(0) != MAGIC || b.get(4).toInt() != SqFeed.TYPE_STATUS) continue
				heardAt = now
				val average = b.getFloat(SqFeed.HEADER_SIZE + 4)
				val lowest = b.getFloat(SqFeed.HEADER_SIZE + 8)
				onChange(if (average >= 0 && lowest >= 0) Charge(average, lowest) else null)
			} catch (_: SocketTimeoutException) {
				if (now - heardAt > 3_000) onChange(null)
			}
		}
	}

	private fun hello(): ByteArray {
		val b = ByteBuffer.allocate(128).order(ByteOrder.LITTLE_ENDIAN)
		b.putInt(MAGIC).put(SqFeed.TYPE_HELLO.toByte()).put(0).putShort(0).putInt(0)
		b.putShort(SqFeed.PROTO_VERSION.toShort()).putShort(SqFeed.CAP_WANTS_STATUS.toShort())
		b.putInt(android.os.Process.myPid())
		for (text in listOf(SqFeed.MODULE_MENU, QuickControlsModule.PACKAGE)) {
			val bytes = text.toByteArray()
			b.put(bytes.size.toByte()).put(bytes)
		}
		return b.array().copyOf(b.position())
	}

	private companion object {
		const val MAGIC = 0x31465153 // "SQF1"
	}
}
