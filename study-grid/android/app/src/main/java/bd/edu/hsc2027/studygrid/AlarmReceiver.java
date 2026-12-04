package bd.edu.hsc2027.studygrid;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Shows the timer or daily reminder notification. */
public final class AlarmReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (intent != null) Alarms.fire(context, intent.getAction());
    }
}
