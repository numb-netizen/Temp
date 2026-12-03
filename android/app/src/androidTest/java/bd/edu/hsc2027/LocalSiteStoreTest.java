package bd.edu.hsc2027;

import android.content.Context;
import android.content.ContextWrapper;
import android.content.SharedPreferences;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class LocalSiteStoreTest {
    @Test public void updateIsCompleteVerifiedAndOnlyActivatedByUser() throws Exception {
        Context base = InstrumentationRegistry.getInstrumentation().getTargetContext();
        String id = UUID.randomUUID().toString();
        File root = new File(base.getCacheDir(), "offline-test-" + id);
        assertTrue(root.mkdirs());
        Context isolated = new ContextWrapper(base) {
            @Override public File getFilesDir() { return root; }
            @Override public SharedPreferences getSharedPreferences(String name, int mode) {
                return base.getSharedPreferences("test-" + id + "-" + name, mode);
            }
        };
        try {
            Map<String, byte[]> remote = new HashMap<>();
            remote.put("index.html", bytes("new home"));
            remote.put("assets/style.css", bytes("new css"));
            remote.put("assets/app.js", bytes("new js"));
            remote.put("offline-manifest.json", createManifest(remote));
            LocalSiteStore.Source source = path -> {
                byte[] value = remote.get(path);
                if (value == null) throw new IOException("offline");
                return new ByteArrayInputStream(value);
            };
            LocalSiteStore store = new LocalSiteStore(isolated, source);
            String original = read(store.response("/", "GET").getData());
            assertTrue("Fresh install should contain the bundled homepage", original.contains("HSC 2027"));
            assertEquals(404, store.response("/../index.html", "GET").getStatusCode());
            File staged = store.checkForUpdate(); assertNotNull(staged);
            assertEquals("Staging must not interrupt current content", original, read(store.response("/", "GET").getData()));
            store.activate(staged);
            assertEquals("new home", read(store.response("/", "GET").getData()));
            assertEquals("Bundled resources remain available", 200, store.response("/routine.html", "GET").getStatusCode());
            LocalSiteStore reloaded = new LocalSiteStore(isolated, source);
            assertEquals("Activated update survives restart", "new home", read(reloaded.response("/", "GET").getData()));
            assertNull("Identical update must not prompt repeatedly", reloaded.checkForUpdate());
            remote.put("index.html", bytes("second home"));
            remote.put("offline-manifest.json", createManifest(remote));
            remote.put("index.html", bytes("tampered content"));
            try { reloaded.checkForUpdate(); fail("Tampered download accepted"); }
            catch (IOException expected) { }
            assertEquals("Failed update must not replace good snapshot", "new home", read(reloaded.response("/", "GET").getData()));
            remote.clear();
            try { reloaded.checkForUpdate(); fail("Missing network accepted"); }
            catch (IOException expected) { }
            assertEquals("Offline snapshot remains usable", "new home", read(reloaded.response("/", "GET").getData()));

            // Only changed files are downloaded; a staged update is applied at the next start without a tap.
            remote.put("index.html", bytes("third home"));
            remote.put("assets/style.css", bytes("new css"));
            remote.put("assets/app.js", bytes("new js"));
            remote.put("offline-manifest.json", createManifest(remote));
            java.util.List<String> requested = new java.util.ArrayList<>();
            LocalSiteStore.Source counting = path -> { requested.add(path); return source.open(path); };
            LocalSiteStore later = new LocalSiteStore(isolated, counting);
            assertNotNull(later.checkForUpdate());
            assertEquals(java.util.Arrays.asList("offline-manifest.json", "index.html"), requested);
            assertEquals("Not applied while the page is open", "new home", read(later.response("/", "GET").getData()));
            LocalSiteStore restarted = new LocalSiteStore(isolated, source);
            assertEquals("third home", read(restarted.response("/", "GET").getData()));
            int snapshots = 0;
            for (File f : new File(root, "site-snapshots").listFiles()) if (f.isDirectory()) snapshots++;
            assertEquals("Old snapshots are removed", 1, snapshots);

            // A CDN that changes HTML (Cloudflare's analytics script) must not block updates:
            // the exact GitHub copy is used instead, still checked against the manifest.
            remote.put("index.html", bytes("fourth home"));
            remote.put("offline-manifest.json", createManifest(remote));
            java.util.List<String> fromMain = new java.util.ArrayList<>(), fromMirror = new java.util.ArrayList<>();
            LocalSiteStore.Source injecting = path -> {
                fromMain.add(path);
                byte[] value = remote.get(path);
                if (value == null) throw new IOException("offline");
                if (path.endsWith(".html")) value = bytes(new String(value, StandardCharsets.UTF_8) + "<script src=beacon.js></script>");
                return new ByteArrayInputStream(value);
            };
            LocalSiteStore.Source exact = path -> { fromMirror.add(path); return source.open(path); };
            LocalSiteStore cdn = new LocalSiteStore(isolated, injecting, exact);
            File viaMirror = cdn.checkForUpdate();
            assertNotNull("Update must arrive through the exact copy", viaMirror);
            assertEquals(java.util.Arrays.asList("index.html"), fromMirror);
            cdn.activate(viaMirror);
            assertEquals("fourth home", read(cdn.response("/", "GET").getData()));
            remote.put("index.html", bytes("fifth home"));
            remote.put("offline-manifest.json", createManifest(remote));
            remote.put("index.html", bytes("tampered everywhere"));
            try { cdn.checkForUpdate(); fail("Tampered mirror accepted"); }
            catch (IOException expected) { }
            assertEquals("fourth home", read(cdn.response("/", "GET").getData()));
        } finally { delete(root); }
    }
    @Test public void cleanUrlsAndStreamedMedia() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        LocalSiteStore store = new LocalSiteStore(context, path -> { throw new IOException("offline"); });
        String page = read(store.response("/study-timer.html", "GET").getData());
        assertEquals("Clean URL serves the same bundled page", page, read(store.response("/study-timer", "GET").getData()));
        assertNull("Video streams from the website", store.response("/assets/hadis-special-speech.mp4", "GET"));
        assertEquals(404, store.response("/../assets/x.mp4", "GET").getStatusCode());
        assertEquals(404, store.response("/data.json", "GET").getStatusCode());
        assertEquals(404, store.response("/missing-page", "GET").getStatusCode());
        assertEquals(404, store.response("/index.html", "POST").getStatusCode());
    }

    private static byte[] createManifest(Map<String, byte[]> files) throws Exception {
        JSONArray entries = new JSONArray();
        for (String path : new String[]{"index.html", "assets/style.css", "assets/app.js"}) {
            byte[] data = files.get(path);
            entries.put(new JSONObject().put("path", path).put("size", data.length)
                    .put("sha256", OfflineManifest.hex(OfflineManifest.sha256().digest(data))));
        }
        return bytes(new JSONObject().put("version", 1).put("files", entries).toString());
    }
    private static byte[] bytes(String s) { return s.getBytes(StandardCharsets.UTF_8); }
    private static String read(InputStream in) throws IOException {
        try (InputStream input = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[4096]; int n;
            while ((n = input.read(buf)) != -1) out.write(buf, 0, n);
            return out.toString("UTF-8");
        }
    }
    private static void delete(File file) {
        File[] children = file.listFiles(); if (children != null) for (File child : children) delete(child); file.delete();
    }
}
