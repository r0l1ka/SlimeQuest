package com.rolika.slimequest.menu

import android.graphics.Rect
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityNodeProvider

/**
 * Where things are in Quick controls, as Compose tells screen readers: the only description of the menu that
 * depends neither on its class names nor on the system's language.
 */
object MenuLayout {
	/** [place] in the window's pixels; [text] when it is a text. */
	class Element(val place: Rect, val isButton: Boolean, val text: String?)

	/**
	 * The menu's first row: the batteries of the headset and the controllers, the date, the settings button.
	 * From left to right; empty when there is no such row now.
	 */
	fun statusRow(root: View): List<Element> {
		val elements = ArrayList<Element>()
		for (view in all(root)) {
			val provider = view.accessibilityNodeProvider ?: continue
			collect(provider, View.NO_ID, 0, elements)
		}
		val onScreen = IntArray(2).also { root.getLocationOnScreen(it) }
		elements.forEach { it.place.offset(-onScreen[0], -onScreen[1]) }
		val first = elements.filter { it.text != null }.minByOrNull { it.place.top } ?: return emptyList()
		// The headset's charge: a menu without it on top is some other one.
		if (first.text?.any { it.isDigit() } != true) return emptyList()
		return elements.filter { it.place.contains(it.place.centerX(), first.place.centerY()) }.sortedBy { it.place.left }
	}

	private fun collect(provider: AccessibilityNodeProvider, id: Int, depth: Int, to: MutableList<Element>) {
		if (depth > MAX_DEPTH || to.size > MAX_ELEMENTS) return
		val node = provider.createAccessibilityNodeInfo(id) ?: return
		val text = node.text?.toString()?.takeIf { it.isNotBlank() }
		val isButton = node.className?.endsWith("Button") == true
		if (text != null || isButton) {
			to += Element(Rect().also { node.getBoundsInScreen(it) }, isButton, text)
		}
		for (i in 0 until node.childCount) collect(provider, childId(node, i), depth + 1, to)
	}

	private fun all(view: View): Sequence<View> = sequence {
		yield(view)
		if (view is ViewGroup) for (i in 0 until view.childCount) yieldAll(all(view.getChildAt(i)))
	}

	/** Android keeps a child as window and virtual id in one number; the virtual one is its upper half. */
	private fun childId(node: AccessibilityNodeInfo, index: Int): Int = (getChildId.invoke(node, index) as Long shr 32).toInt()

	private val getChildId by lazy {
		AccessibilityNodeInfo::class.java.getDeclaredMethod("getChildId", Int::class.javaPrimitiveType).apply { isAccessible = true }
	}

	private const val MAX_DEPTH = 40
	private const val MAX_ELEMENTS = 300
}
