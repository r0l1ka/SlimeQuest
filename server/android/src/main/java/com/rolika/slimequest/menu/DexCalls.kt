package com.rolika.slimequest.menu

import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.zip.ZipFile

/**
 * Finds a method in an app's code by a text passed to it. The names of the menu's classes are different in
 * every version, the texts in them stay.
 */
internal object DexCalls {
	data class Method(val className: String, val name: String, val parameters: List<String>, val returns: String)

	data class Call(val caller: Method, val callee: Method)

	/** The calls made right after [text] is loaded, so most likely with it as the argument. */
	fun calledWith(apk: String, text: String): Set<Call> {
		val found = LinkedHashSet<Call>()
		ZipFile(apk).use { zip ->
			for (entry in zip.entries()) {
				if (!DEX_NAME.matches(entry.name)) continue
				val bytes = zip.getInputStream(entry).use { it.readBytes() }
				found += Dex(ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)).calledWith(text)
			}
		}
		return found
	}

	/** https://source.android.com/docs/core/runtime/dex-format */
	private class Dex(private val b: ByteBuffer) {
		private val strings = b.getInt(0x3C)
		private val types = b.getInt(0x44)
		private val protos = b.getInt(0x4C)
		private val methodCount = b.getInt(0x58)
		private val methods = b.getInt(0x5C)
		private val classCount = b.getInt(0x60)
		private val classes = b.getInt(0x64)
		private val data = b.getInt(0x6C)

		fun calledWith(text: String): Set<Call> {
			val index = indexOf(text)
			val found = LinkedHashSet<Call>()
			if (index < 0) return found
			val wide = index > 0xFFFF
			val length = if (wide) 6 else 4
			// Every instruction starts at an even address. Other data can look like one, so the call after
			// it must be one to a real method.
			var at = data
			val end = b.limit() - length - 6
			while (at < end) {
				val op = b.get(at).toInt()
				val loads = if (wide) op == CONST_STRING_JUMBO && b.getInt(at + 2) == index else op == CONST_STRING && u2(at + 2) == index
				if (loads) {
					val call = at + length
					val method = u2(call + 2)
					if (b.get(call).toInt() in INVOKES && method < methodCount) methodAt(call)?.let { found += Call(method(it), method(method)) }
				}
				at += 2
			}
			return found
		}

		/** The method whose code is at [address], or null. */
		private fun methodAt(address: Int): Int? {
			val p = Reader()
			for (i in 0 until classCount) {
				p.at = b.getInt(classes + i * 32 + 24)
				if (p.at == 0) continue
				val fields = p.next() + p.next()
				val methodLists = intArrayOf(p.next(), p.next()) // direct and virtual
				repeat(fields * 2) { p.next() }
				for (count in methodLists) {
					var method = 0
					repeat(count) {
						method += p.next()
						p.next() // access flags
						val code = p.next()
						if (code != 0 && address >= code + 16 && address < code + 16 + b.getInt(code + 12) * 2) return method
					}
				}
			}
			return null
		}

		/** Reads numbers of 7 bits a byte (ULEB128). */
		private inner class Reader {
			var at = 0

			fun next(): Int {
				var value = 0
				var shift = 0
				while (true) {
					val byte = b.get(at++).toInt()
					value = value or ((byte and 0x7F) shl shift)
					if (byte >= 0) return value
					shift += 7
				}
			}
		}

		private fun u2(at: Int) = b.getShort(at).toInt() and 0xFFFF

		/** The texts are sorted; the ones asked for are plain ASCII, so comparing characters is enough. */
		private fun indexOf(text: String): Int {
			var low = 0
			var high = b.getInt(0x38) - 1
			while (low <= high) {
				val middle = (low + high) ushr 1
				val order = string(middle).compareTo(text)
				if (order == 0) return middle
				if (order < 0) low = middle + 1 else high = middle - 1
			}
			return -1
		}

		private fun string(index: Int): String {
			var at = b.getInt(strings + index * 4)
			while (b.get(at++) < 0) Unit // the length, 7 bits a byte
			var end = at
			while (b.get(end).toInt() != 0) end++
			return String(b.array(), at, end - at, Charsets.UTF_8)
		}

		private fun type(index: Int) = string(b.getInt(types + index * 4))

		private fun method(index: Int): Method {
			val at = methods + index * 8
			val proto = protos + u2(at + 2) * 12
			val list = b.getInt(proto + 8)
			val parameters = if (list == 0) emptyList() else List(b.getInt(list)) { type(u2(list + 4 + it * 2)) }
			return Method(type(u2(at)).removeSurrounding("L", ";").replace('/', '.'), string(b.getInt(at + 4)), parameters, type(b.getInt(proto + 4)))
		}
	}

	private val DEX_NAME = Regex("classes\\d*\\.dex")
	private const val CONST_STRING = 0x1A
	private const val CONST_STRING_JUMBO = 0x1B

	/** invoke-virtual, super, direct, static, interface. */
	private val INVOKES = 0x6E..0x72
}
