package com.rolika.slimequest.menu

import android.content.ComponentName
import android.content.Intent
import android.content.ServiceConnection
import android.content.pm.ApplicationInfo
import android.content.pm.ResolveInfo
import android.content.pm.ServiceInfo
import android.service.quicksettings.TileService
import android.util.Log
import io.github.libxposed.api.XposedModule

/**
 * Lets SlimeQuest's own tile into Quick controls.
 *
 * The menu can show tiles of other apps, but only with a flag of Meta on, and only of apps on a list in its
 * code. So the flag is on here, and our tile goes by the name of the app on that list: the menu gets it
 * under that name, and Android gets the real one when the menu connects to it. Tiles of other apps stay out.
 */
internal class MenuTiles(private val module: XposedModule, private val ourPackage: String) {
	private val tile = NetworkTileService::class.java.name

	/** Before any code of the menu runs: the flag is read very early. */
	fun start(app: ApplicationInfo, classes: ClassLoader) {
		if (!openFlag(app.sourceDir, classes)) return
		openList()
		openConnection()
	}

	private fun openFlag(apk: String, classes: ClassLoader): Boolean {
		val calls = DexCalls.calledWith(apk, FLAG)
		val found = calls.filter { it.callee.parameters == listOf("Ljava/lang/String;") && it.callee.returns == "Z" }
		for (call in found) {
			// Without this the hook below is never reached: most likely Android copied the short method into
			// its caller when it compiled the app. On v2.7 it takes both, one without the other didn't help.
			val caller = classes.loadClass(call.caller.className)
			val places = if (call.caller.name == "<init>") caller.declaredConstructors.asList() else caller.declaredMethods.filter { it.name == call.caller.name }
			places.forEach { place ->
				module.deoptimize(place)
				module.hook(place).intercept { it.proceed() }
			}
		}
		for (call in found.map { it.callee }.distinct()) {
			val method = classes.loadClass(call.className).getDeclaredMethod(call.name, String::class.java)
			module.hook(method).intercept { chain ->
				if (chain.getArg(0) == FLAG) true else chain.proceed()
			}
		}
		if (found.isEmpty()) Log.w(TAG, "Quick controls: no flag for tiles in this version: $calls")
		return found.isNotEmpty()
	}

	private fun openList() {
		val query = Class.forName("android.app.ApplicationPackageManager").getMethod("queryIntentServices", Intent::class.java, Int::class.java)
		module.hook(query).intercept { chain ->
			val intent = chain.getArg(0) as? Intent
			if (intent?.action != TileService.ACTION_QS_TILE) return@intercept chain.proceed()
			// Also when SlimeQuest was stopped by hand: the tile is there to start it.
			intent.addFlags(Intent.FLAG_INCLUDE_STOPPED_PACKAGES)
			val result = chain.proceed()
			@Suppress("UNCHECKED_CAST")
			val services = (result as? List<ResolveInfo>).orEmpty()
			val ours = services.firstOrNull { it.serviceInfo?.packageName == ourPackage && it.serviceInfo.name == tile }
			if (ours == null) return@intercept result
			services - ours + ResolveInfo(ours).apply { serviceInfo = ServiceInfo(ours.serviceInfo).apply { packageName = ALLOWED } }
		}
	}

	private fun openConnection() {
		val bind = Class.forName("android.app.ContextImpl").getMethod("bindService", Intent::class.java, ServiceConnection::class.java, Int::class.java)
		module.hook(bind).intercept { chain ->
			val intent = chain.getArg(0) as? Intent
			if (intent?.component == ComponentName(ALLOWED, tile)) {
				intent.component = ComponentName(ourPackage, tile)
			}
			chain.proceed()
		}
	}

	private companion object {
		const val TAG = "SlimeQuest"
		const val FLAG = "oculus_settings:quick_controls_external_customization_enabled"

		/** Meta's own example app: on the list, but not on the headset. */
		const val ALLOWED = "com.meta.sample.settingscustomization"
	}
}
