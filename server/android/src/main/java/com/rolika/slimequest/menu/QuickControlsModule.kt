package com.rolika.slimequest.menu

import android.app.Activity
import android.app.Application
import android.app.Instrumentation
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.os.Bundle
import android.util.Log
import android.view.PixelCopy
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import io.github.libxposed.api.XposedModule
import io.github.libxposed.api.XposedModuleInterface

/**
 * SlimeQuest as a Vector (libxposed API 102) module: the trackers' battery in Quick controls, the system menu
 * with the controllers and their battery. Vector finds it by META-INF/xposed and runs it only in Quick
 * controls' app (scope.list).
 *
 * It runs inside Quick controls, not inside SlimeQuest: nothing here may use the rest of the app, only talk
 * to it over SQ Feed. Quick controls is drawn with Compose and its class names change with every system
 * version, so none are used: it only puts a view of its own over the menu, at a place found in MenuLayout.
 */
class QuickControlsModule : XposedModule() {
	private var processName = ""

	override fun onModuleLoaded(param: XposedModuleInterface.ModuleLoadedParam) {
		processName = param.processName
	}

	override fun onPackageReady(param: XposedModuleInterface.PackageReadyParam) {
		// The same app also draws the Settings panel, in another process.
		if (param.packageName != PACKAGE || processName != PROCESS || !param.isFirstPackage) return
		safely { MenuTiles(this, moduleApplicationInfo.packageName).start(param.applicationInfo, param.classLoader) }
		try {
			val onCreate = Instrumentation::class.java.getMethod("callApplicationOnCreate", Application::class.java)
			hook(onCreate).intercept { chain ->
				(chain.getArg(0) as Application).registerActivityLifecycleCallbacks(Menus())
				chain.proceed()
			}
		} catch (t: Throwable) {
			Log.e(TAG, "Quick controls: can't start", t)
		}
	}

	private inner class Menus : Application.ActivityLifecycleCallbacks {
		private val open = HashMap<Activity, Menu>()

		override fun onActivityResumed(activity: Activity) = safely { open.getOrPut(activity) { Menu(activity) }.start() }
		override fun onActivityPaused(activity: Activity) = safely { open[activity]?.stop() }
		override fun onActivityDestroyed(activity: Activity) = safely { open.remove(activity)?.stop() }
		override fun onActivityCreated(activity: Activity, state: Bundle?) = Unit
		override fun onActivityStarted(activity: Activity) = Unit
		override fun onActivityStopped(activity: Activity) = Unit
		override fun onActivitySaveInstanceState(activity: Activity, state: Bundle) = Unit
	}

	/** The menu must work whatever happens here. */
	private inline fun safely(block: () -> Unit) {
		try {
			block()
		} catch (t: Throwable) {
			Log.e(TAG, "Quick controls: failed", t)
		}
	}

	/** The trackers' battery in one window of the menu. */
	private inner class Menu(private val activity: Activity) {
		private val root: View = activity.window.decorView
		private val view = TrackerBatteryView(activity).apply { visibility = View.GONE }
		private val status = TrackerStatus { charge -> root.post { safely { view.charge = charge; place() } } }
		private var running = false
		private var colorsKnown = false

		private val again = object : Runnable {
			override fun run() {
				if (!running) return
				safely { place() }
				root.postDelayed(this, 500)
			}
		}

		fun start() {
			if (running) return
			running = true
			colorsKnown = false
			if (view.parent == null) {
				activity.findViewById<ViewGroup>(android.R.id.content)
					.addView(view, FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT))
			}
			status.start()
			root.post(again)
		}

		fun stop() {
			running = false
			status.stop()
			root.removeCallbacks(again)
		}

		/** After the last thing in the first row, or nowhere when there is no room. */
		private fun place() {
			val row = if (view.charge != null) MenuLayout.statusRow(root) else emptyList()
			val texts = row.filter { it.text != null && !it.isButton }
			val sample = texts.firstOrNull()
			if (sample == null) {
				view.visibility = View.GONE
				return
			}
			view.textSize = textSize(texts.maxBy { it.text!!.length })
			view.measure(View.MeasureSpec.UNSPECIFIED, View.MeasureSpec.UNSPECIFIED)
			val gap = sample.place.height()
			val left = texts.maxOf { it.place.right } + gap
			val end = row.filter { it.isButton && it.place.left >= left }.minOfOrNull { it.place.left } ?: root.width
			val fits = left + view.measuredWidth + gap <= end
			val parent = IntArray(2).also { (view.parent as View).getLocationInWindow(it) }
			view.translationX = (left - parent[0]).toFloat()
			view.translationY = sample.place.exactCenterY() - view.measuredHeight / 2f - parent[1]
			view.visibility = if (fits) View.VISIBLE else View.GONE
			if (!colorsKnown) copyColor(sample.place)
		}

		/** The size at which [sample]'s text is as wide as in the menu. */
		private fun textSize(sample: MenuLayout.Element): Float {
			val paint = Paint().apply {
				typeface = TrackerBatteryView.FONT
				textSize = 100f
			}
			// Measured large: at the menu's own size every letter's width is rounded.
			val byHeight = sample.place.height() / paint.fontSpacing * 100
			val width = paint.measureText(sample.text)
			return if (width > 0) (sample.place.width() / width * 100).coerceIn(byHeight * 0.85f, byHeight * 1.15f) else byHeight
		}

		/** The colour of a text of the menu: its most solid pixel, as the window itself has no background. */
		private fun copyColor(place: Rect) {
			val bitmap = Bitmap.createBitmap(place.width(), place.height(), Bitmap.Config.ARGB_8888)
			PixelCopy.request(activity.window, place, bitmap, { result ->
				safely {
					if (result != PixelCopy.SUCCESS) return@safely
					val pixels = IntArray(bitmap.width * bitmap.height)
					bitmap.getPixels(pixels, 0, bitmap.width, 0, 0, bitmap.width, bitmap.height)
					val color = pixels.maxBy { Color.alpha(it) }
					if (Color.alpha(color) < 200) return@safely // the menu is still fading in
					colorsKnown = true
					// A menu with a background of its own: this can't tell the text from it, so it stays as it is.
					if (pixels.count { Color.alpha(it) > 200 } > pixels.size / 2) return@safely
					view.color = color or 0xFF000000.toInt()
				}
			}, root.handler)
		}
	}

	companion object {
		const val PACKAGE = "com.oculus.panelapp.settings"
		private const val PROCESS = "com.oculus.panelapp.settings:QuickControls"
		private const val TAG = "SlimeQuest"
	}
}
