package bd.edu.hsc2027.studygrid;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Serves the bundled web app (assets copied from study-grid/web) under a fixed https origin, so
 * localStorage keeps working like a normal site. Every other request gets an empty 404: nothing
 * can reach the network (the app also has no INTERNET permission).
 */
final class AssetServer {
    static final String ORIGIN = "https://appassets.androidplatform.net";
    static final String HOME = ORIGIN + "/index.html";
    // Only plain file names from our own folder; no "..", no framework assets.
    private static final Pattern SAFE_PATH = Pattern.compile("^/(fonts/)?[A-Za-z0-9_-]+(\\.[A-Za-z0-9_-]+)*\\.(html|js|css|svg|woff2|png|json)$");
    private static final Map<String, String> TYPES = new HashMap<>();
    static {
        TYPES.put("html", "text/html");
        TYPES.put("js", "text/javascript");
        TYPES.put("css", "text/css");
        TYPES.put("svg", "image/svg+xml");
        TYPES.put("woff2", "font/woff2");
        TYPES.put("png", "image/png");
        TYPES.put("json", "application/json");
    }

    private final AssetManager assets;

    AssetServer(AssetManager assets) { this.assets = assets; }

    static boolean isOurs(Uri uri) {
        return uri != null && "https".equals(uri.getScheme()) && "appassets.androidplatform.net".equals(uri.getHost()) && uri.getPort() == -1;
    }

    /** Path that should be served for this URL, or null when it is not one of our files. */
    static String assetPath(Uri uri) {
        if (!isOurs(uri)) return null;
        String path = uri.getPath();
        if (path == null || path.equals("/")) path = "/index.html";
        return SAFE_PATH.matcher(path).matches() ? path.substring(1) : null;
    }

    WebResourceResponse respond(Uri uri, String method) {
        String path = assetPath(uri);
        if (path == null || !("GET".equals(method) || "HEAD".equals(method))) return blocked();
        try {
            InputStream in = assets.open(path, AssetManager.ACCESS_STREAMING);
            String ext = path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
            String type = TYPES.get(ext);
            boolean text = type.startsWith("text/") || ext.equals("svg") || ext.equals("json");
            WebResourceResponse response = new WebResourceResponse(type, text ? "utf-8" : null, in);
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-cache");
            headers.put("X-Content-Type-Options", "nosniff");
            if (ext.equals("html")) {
                headers.put("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
                headers.put("Referrer-Policy", "no-referrer");
            }
            response.setResponseHeaders(headers);
            return response;
        } catch (IOException e) {
            return blocked();
        }
    }

    static WebResourceResponse blocked() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<>(), new ByteArrayInputStream(new byte[0]));
    }
}
