package com.rolika.slimequest.menu

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Typeface
import android.view.View
import kotlin.math.ceil
import kotlin.math.roundToInt

/**
 * The trackers' charge in the menu's first row, in the row's own text size and colour: a tracker with a dot
 * and the charge of all of them together, then a tracker with an arrow down and the lowest charge.
 */
class TrackerBatteryView(context: Context) : View(context) {
	private enum class Badge { DOT, ARROW_DOWN }

	private val text = Paint(Paint.ANTI_ALIAS_FLAG).apply { typeface = FONT }
	private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
		style = Paint.Style.STROKE
		strokeCap = Paint.Cap.ROUND
		strokeJoin = Paint.Join.ROUND
	}
	private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
	private val eraser = Paint(Paint.ANTI_ALIAS_FLAG).apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR) }
	private val arrow = Path()

	private var overall = ""
	private var lowest = ""

	/** The row's text colour. */
	var color: Int = Color.WHITE
		set(value) {
			field = value
			invalidate()
		}

	var charge: TrackerStatus.Charge? = null
		set(value) {
			field = value
			if (value != null) {
				overall = "${percent(value.average)}%"
				lowest = "${percent(value.lowest)}%"
				contentDescription = "SlimeQuest: $overall, ↓ $lowest"
			}
			requestLayout()
			invalidate()
		}

	var textSize: Float = 20f
		set(value) {
			field = value
			text.textSize = value
			line.strokeWidth = value * 0.1f
			requestLayout()
		}

	init {
		textSize = 20f
	}

	private fun percent(level: Float) = (level * 100).roundToInt()

	/** The same steps as the dots on the trackers themselves. */
	private fun lowestColor(): Int {
		val level = charge?.let { percent(it.lowest) } ?: 100
		return when {
			level <= 10 -> Color.rgb(255, 89, 89)
			level <= 20 -> Color.rgb(255, 158, 102)
			else -> color
		}
	}

	private val icon get() = textSize * 1.4f
	private val gap get() = textSize * 0.4f

	override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
		val width = 2 * (icon + gap) + text.measureText(overall) + text.measureText(lowest) + textSize
		setMeasuredDimension(ceil(width).toInt(), ceil(textSize * 1.6f).toInt())
	}

	override fun onDraw(canvas: Canvas) {
		if (charge == null) return
		val end = drawCharge(canvas, 0f, Badge.DOT, overall, color)
		drawCharge(canvas, end + textSize, Badge.ARROW_DOWN, lowest, lowestColor())
	}

	/** Draws one charge from [left]; returns where it ends. */
	private fun drawCharge(canvas: Canvas, left: Float, badge: Badge, value: String, valueColor: Int): Float {
		drawTracker(canvas, left, badge, valueColor)
		text.color = valueColor
		val start = left + icon + gap
		canvas.drawText(value, start, height / 2f - (text.ascent() + text.descent()) / 2, text)
		return start + text.measureText(value)
	}

	/** A tracker on its strap, with [badge] in the bottom right corner, cut out of it. */
	private fun drawTracker(canvas: Canvas, left: Float, badge: Badge, badgeColor: Int) {
		val middle = height / 2f
		val side = textSize * 0.2f
		val half = textSize * 0.36f
		val round = textSize * 0.2f
		val inset = line.strokeWidth / 2
		val layer = canvas.saveLayer(left, 0f, left + icon + gap / 2, height.toFloat(), null)
		line.color = color
		canvas.drawRoundRect(left + side + inset, middle - half, left + icon - side - inset, middle + half, round, round, line)
		for (y in listOf(middle - half * 0.45f, middle + half * 0.45f)) {
			canvas.drawLine(left + inset, y, left + side, y, line)
			canvas.drawLine(left + icon - side, y, left + icon - inset, y, line)
		}
		val x = left + icon - side - inset
		val y = middle + half * 0.8f
		line.color = badgeColor
		when (badge) {
			Badge.DOT -> {
				canvas.drawCircle(x, y, textSize * 0.31f, eraser)
				fill.color = badgeColor
				canvas.drawCircle(x, y, textSize * 0.19f, fill)
			}

			Badge.ARROW_DOWN -> {
				canvas.drawCircle(x, y, textSize * 0.38f, eraser)
				val reach = textSize * 0.25f
				val wing = textSize * 0.18f
				arrow.rewind()
				arrow.moveTo(x, y - reach)
				arrow.lineTo(x, y + reach)
				arrow.moveTo(x - wing, y + reach - wing)
				arrow.lineTo(x, y + reach)
				arrow.lineTo(x + wing, y + reach - wing)
				canvas.drawPath(arrow, line)
			}
		}
		canvas.restoreToCount(layer)
	}

	companion object {
		/** Meta's own font, which the menu is written in; Android's usual one where the system has none. */
		val FONT: Typeface = Typeface.create("optimistic", Typeface.NORMAL)
	}
}
