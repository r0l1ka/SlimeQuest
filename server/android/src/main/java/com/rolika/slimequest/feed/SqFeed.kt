package com.rolika.slimequest.feed

import dev.slimevr.tracking.processor.BoneType
import io.github.axisangles.ktmath.Quaternion
import io.github.axisangles.ktmath.Vector3
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Constants and framing helpers for SQ Feed v1, the local protocol (UDP on 127.0.0.1, little-endian) between
 * the SlimeQuest app and its parts in Home and Quick controls. The other end in Home is
 * slimequest/native/src/shell/feed.cpp: keep the two in sync.
 */
object SqFeed {
	const val PROTO_VERSION = 1
	const val PORT = 21300
	const val HEADER_SIZE = 12
	const val MAX_PACKET = 1400

	/** OBJECTS can be bigger: the loopback interface takes packets of up to 64 KB whole. */
	const val MAX_OBJECTS_PACKET = 8192
	const val SUBSCRIBER_TIMEOUT_MS = 3000L

	/** Name of the part inside Quick controls (menu/QuickControlsModule.kt) in HELLO. */
	const val MODULE_MENU = "menu"

	private val MAGIC = byteArrayOf(0x53, 0x51, 0x46, 0x31) // "SQF1"

	// Module -> SlimeQuest
	const val TYPE_HELLO = 0x01
	const val TYPE_PING = 0x03

	// SlimeQuest -> module
	const val TYPE_STATUS = 0x11
	const val TYPE_OBJECTS = 0x12
	const val TYPE_HELLO_ACK = 0x81

	// HELLO caps
	const val CAP_WANTS_STATUS = 4
	const val CAP_WANTS_OBJECTS = 8

	const val STATUS_ENTRY_SIZE = 12
	const val OBJECT_SIZE = 56
	const val NO_TRACKER_ID = 0xFFFF

	/**
	 * Something for Home to show: [model] is the model's name as a number, [position] its middle, [scale]
	 * along its own X, Y and Z; [battery] 0..1 for its dots, or -1 when unknown.
	 */
	class Object(
		val id: Int,
		val model: Long,
		val position: Vector3,
		val rotation: Quaternion,
		val scale: Vector3,
		val battery: Float,
	)

	/** What Home shows, with the headset pose [headPosition], [headRotation] at [headTimeNs] it was worked out from. */
	class Scene(val headTimeNs: Long, val headPosition: Vector3, val headRotation: Quaternion, val objects: () -> List<Object>)

	/** The bones the skeleton in Home is made of; the index in this list is the bone's id. */
	val BONES: List<BoneType> = listOf(
		BoneType.HEAD,
		BoneType.NECK,
		BoneType.UPPER_CHEST,
		BoneType.CHEST,
		BoneType.WAIST,
		BoneType.HIP,
		BoneType.LEFT_HIP,
		BoneType.RIGHT_HIP,
		BoneType.LEFT_UPPER_LEG,
		BoneType.RIGHT_UPPER_LEG,
		BoneType.LEFT_LOWER_LEG,
		BoneType.RIGHT_LOWER_LEG,
		BoneType.LEFT_FOOT,
		BoneType.RIGHT_FOOT,
		BoneType.LEFT_SHOULDER,
		BoneType.RIGHT_SHOULDER,
		BoneType.LEFT_UPPER_ARM,
		BoneType.RIGHT_UPPER_ARM,
		BoneType.LEFT_LOWER_ARM,
		BoneType.RIGHT_LOWER_ARM,
		BoneType.LEFT_HAND,
		BoneType.RIGHT_HAND,
	)

	/** Starts a packet: writes the 12-byte header and leaves the buffer positioned at the body. */
	fun newPacket(type: Int, seq: Int, capacity: Int = MAX_PACKET): ByteBuffer {
		val b = ByteBuffer.allocate(capacity).order(ByteOrder.LITTLE_ENDIAN)
		b.put(MAGIC)
		b.put(type.toByte())
		b.put(0) // flags
		b.putShort(0) // reserved
		b.putInt(seq)
		return b
	}

	/**
	 * Reads the header of a received packet. Returns the message type and leaves [b] positioned at the body,
	 * or returns -1 if the data is not an SQ Feed v1 packet.
	 */
	fun readHeader(b: ByteBuffer): Int {
		b.order(ByteOrder.LITTLE_ENDIAN)
		if (b.remaining() < HEADER_SIZE) return -1
		for (m in MAGIC) {
			if (b.get() != m) return -1
		}
		val type = b.get().toInt() and 0xFF
		b.get() // flags
		b.getShort() // reserved
		b.getInt() // seq
		return type
	}

	/** Reads a u8-length-prefixed UTF-8 string. */
	fun readShortString(b: ByteBuffer): String {
		if (!b.hasRemaining()) return ""
		val len = b.get().toInt() and 0xFF
		if (b.remaining() < len) return ""
		val bytes = ByteArray(len)
		b.get(bytes)
		return String(bytes, Charsets.UTF_8)
	}

	/** Writes a u8-length-prefixed UTF-8 string, cut to 255 bytes. */
	fun writeShortString(b: ByteBuffer, s: String) {
		val bytes = s.toByteArray(Charsets.UTF_8).let { if (it.size > 255) it.copyOf(255) else it }
		b.put(bytes.size.toByte())
		b.put(bytes)
	}
}
