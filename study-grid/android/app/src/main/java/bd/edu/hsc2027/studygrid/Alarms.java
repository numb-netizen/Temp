package bd.edu.hsc2027.studygrid;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import java.util.Calendar;

/** Timer-end and daily-reminder alarms. Texts come from the web app, so they follow its language. */
final class Alarms {
    static final String ACTION_TIMER = "bd.edu.hsc2027.studygrid.TIMER";
    static final String ACTION_DAILY = "bd.edu.hsc2027.studygrid.DAILY";
    static final String CHANNEL_TIMER = "timer";
    static final String CHANNEL_REMINDER = "reminder";
    private static final String PREFS = "alarms";
    private static final int ID_TIMER = 1;
    private static final int ID_DAILY = 2;

    private Alarms() { }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    private static PendingIntent broadcast(Context c, String action, int id) {
        Intent intent = new Intent(c, AlarmReceiver.class).setAction(action);
        return PendingIntent.getBroadcast(c, id, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Exact when the phone allows it; otherwise Android may deliver it a little late in deep sleep. */
    private static void setAt(Context c, long when, PendingIntent pi) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
        try {
            if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pi);
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pi);
        }
    }

    static void scheduleTimer(Context c, long endsAt, String title, String text) {
        if (endsAt <= System.currentTimeMillis()) return;
        prefs(c).edit().putLong("timerAt", endsAt).putString("timerTitle", clip(title)).putString("timerText", clip(text)).apply();
        setAt(c, endsAt, broadcast(c, ACTION_TIMER, ID_TIMER));
    }

    static void cancelTimer(Context c) {
        prefs(c).edit().remove("timerAt").apply();
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(broadcast(c, ACTION_TIMER, ID_TIMER));
    }

    static void setDaily(Context c, boolean enabled, int hour, int minute, String title, String text) {
        prefs(c).edit().putBoolean("dailyOn", enabled).putInt("dailyHour", hour).putInt("dailyMinute", minute)
                .putString("dailyTitle", clip(title)).putString("dailyText", clip(text)).apply();
        scheduleDaily(c);
    }

    /** Arms the next daily reminder (or cancels it when turned off). */
    static void scheduleDaily(Context c) {
        SharedPreferences p = prefs(c);
        PendingIntent pi = broadcast(c, ACTION_DAILY, ID_DAILY);
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        am.cancel(pi);
        if (!p.getBoolean("dailyOn", false)) return;
        Calendar next = Calendar.getInstance();
        next.set(Calendar.HOUR_OF_DAY, p.getInt("dailyHour", 19));
        next.set(Calendar.MINUTE, p.getInt("dailyMinute", 0));
        next.set(Calendar.SECOND, 0);
        next.set(Calendar.MILLISECOND, 0);
        if (next.getTimeInMillis() <= System.currentTimeMillis() + 1000) next.add(Calendar.DAY_OF_YEAR, 1);
        setAt(c, next.getTimeInMillis(), pi);
    }

    /** After a restart or update: alarms are lost, so arm them again. */
    static void restore(Context c) {
        scheduleDaily(c);
        long at = prefs(c).getLong("timerAt", 0);
        if (at > System.currentTimeMillis()) setAt(c, at, broadcast(c, ACTION_TIMER, ID_TIMER));
    }

    static void fire(Context c, String action) {
        SharedPreferences p = prefs(c);
        if (ACTION_TIMER.equals(action)) {
            p.edit().remove("timerAt").apply();
            if (!MainActivity.isVisible()) {
                notify(c, ID_TIMER, CHANNEL_TIMER, p.getString("timerTitle", c.getString(R.string.default_timer_title)), p.getString("timerText", ""));
            }
        } else if (ACTION_DAILY.equals(action)) {
            if (!MainActivity.isVisible()) {
                notify(c, ID_DAILY, CHANNEL_REMINDER, p.getString("dailyTitle", c.getString(R.string.default_reminder_title)),
                        p.getString("dailyText", c.getString(R.string.default_reminder_text)));
            }
            scheduleDaily(c);
        }
    }

    static void createChannels(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel timer = new NotificationChannel(CHANNEL_TIMER, c.getString(R.string.channel_timer), NotificationManager.IMPORTANCE_HIGH);
        timer.setDescription(c.getString(R.string.channel_timer_desc));
        timer.enableVibration(true);
        NotificationChannel reminder = new NotificationChannel(CHANNEL_REMINDER, c.getString(R.string.channel_reminder), NotificationManager.IMPORTANCE_DEFAULT);
        reminder.setDescription(c.getString(R.string.channel_reminder_desc));
        nm.createNotificationChannel(timer);
        nm.createNotificationChannel(reminder);
    }

    @SuppressWarnings("deprecation")
    private static void notify(Context c, int id, String channel, String title, String text) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        createChannels(c);
        Intent open = new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent content = PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, channel) : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_stat_studygrid)
                .setColor(0xFF3B82F6)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setContentIntent(content)
                .setAutoCancel(true)
                .setCategory(ID_TIMER == id ? Notification.CATEGORY_ALARM : Notification.CATEGORY_REMINDER);
        if (Build.VERSION.SDK_INT < 26) {
            b.setDefaults(Notification.DEFAULT_ALL);
            b.setPriority(ID_TIMER == id ? Notification.PRIORITY_HIGH : Notification.PRIORITY_DEFAULT);
        }
        try { nm.notify(id, b.build()); } catch (SecurityException ignored) { /* notifications not allowed */ }
    }

    private static String clip(String s) { return s == null ? "" : (s.length() > 200 ? s.substring(0, 200) : s); }
}
