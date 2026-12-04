# Methods called from JavaScript through addJavascriptInterface must keep their names.
-keepclassmembers class bd.edu.hsc2027.studygrid.AndroidBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface
