package bd.edu.hsc2027.studygrid;

import android.webkit.JavascriptInterface;

/**
 * The few things the web app needs from Android, exposed as window.StudyGridAndroid.
 * Only our bundled page can call it: the WebView never loads anything else.
 * Called on a WebView background thread, so work is handed to the UI thread.
 */
final class AndroidBridge {
    private final MainActivity activity;

    AndroidBridge(MainActivity activity) { this.activity = activity; }

    private boolean allowed() { return activity.isShowingOurPage(); }

    @JavascriptInterface public String version() { return activity.versionName(); }

    /** Opens Android's "save as" screen for a backup file; the result comes back via sgFileSaved(). */
    @JavascriptInterface public void saveFile(String name, String content) {
        if (!allowed() || name == null || content == null || content.length() > 40_000_000) return;
        activity.runOnUiThread(() -> activity.startSave(name, content));
    }

    @JavascriptInterface public void vibrate() {
        if (allowed()) activity.runOnUiThread(activity::vibrate);
    }

    @JavascriptInterface public void requestNotifications(boolean force) {
        if (allowed()) activity.runOnUiThread(() -> activity.requestNotifications(force));
    }

    @JavascriptInterface public void scheduleTimerAlarm(double endsAt, String title, String text) {
        if (allowed()) Alarms.scheduleTimer(activity.getApplicationContext(), (long) endsAt, title, text);
    }

    @JavascriptInterface public void cancelTimerAlarm() {
        if (allowed()) Alarms.cancelTimer(activity.getApplicationContext());
    }

    @JavascriptInterface public void setDailyReminder(boolean enabled, String time, String title, String text) {
        if (!allowed() || time == null || !time.matches("([01]\\d|2[0-3]):[0-5]\\d")) return;
        int hour = Integer.parseInt(time.substring(0, 2));
        int minute = Integer.parseInt(time.substring(3, 5));
        Alarms.setDaily(activity.getApplicationContext(), enabled, hour, minute, title, text);
    }

    @JavascriptInterface public void setDarkTheme(boolean dark) {
        if (allowed()) activity.runOnUiThread(() -> activity.applySystemBars(dark));
    }
}
