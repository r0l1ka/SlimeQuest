package com.rolika.slimequest.ui

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.rolika.slimequest.battery.BatterySummary
import dev.slimevr.android.ForegroundService
import dev.slimevr.android.R

/**
 * Keeps the foreground-service notification up to date with the tracker battery summary,
 * for example "5 trackers · avg 72% · lowest 41% (left foot)".
 */
object StatusNotifier {
	@Volatile
	private var appContext: Context? = null

	fun init(context: Context) {
		appContext = context.applicationContext
	}

	fun text(context: Context, s: BatterySummary): String {
		if (s.trackers == 0) return context.getString(R.string.sq_status_no_trackers)
		val count = context.resources.getQuantityString(R.plurals.sq_trackers_count, s.trackers, s.trackers)
		if (s.average == null || s.lowest == null) return context.getString(R.string.sq_status_no_battery, count)
		val lowestName = s.lowestTrackerName ?: "?"
		return context.getString(
			R.string.sq_status_battery,
			count,
			percent(s.average),
			percent(s.lowest),
			lowestName,
		)
	}

	fun percent(level: Float): Int = (level * 100f).toInt().coerceIn(0, 100)

	@SuppressLint("MissingPermission") // checked below
	fun update(context: Context, s: BatterySummary) {
		if (ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
			return
		}
		val notification = NotificationCompat.Builder(context, ForegroundService.CHANNEL_ID)
			.setContentTitle(context.getString(R.string.sq_notification_title))
			.setContentText(text(context, s))
			.setSmallIcon(R.drawable.ic_launcher_monochrome)
			.setOngoing(true)
			.setOnlyAlertOnce(true)
			.build()
		NotificationManagerCompat.from(context).notify(ForegroundService.NOTIFICATION_ID, notification)
	}
}
