package com.openkey.studio;

import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Enumeration;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

@CapacitorPlugin(name = "DeviceApps")
public class DeviceAppsPlugin extends Plugin {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private String drawableToBase64(Drawable drawable) {
        try {
            int size = 72;
            Bitmap bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(bitmap);
            if (drawable instanceof BitmapDrawable && ((BitmapDrawable) drawable).getBitmap() != null) {
                drawable.setBounds(0, 0, size, size);
                drawable.draw(canvas);
            } else {
                drawable.setBounds(0, 0, size, size);
                drawable.draw(canvas);
            }
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            bitmap.compress(Bitmap.CompressFormat.PNG, 90, baos);
            return "data:image/png;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
        } catch (Exception e) {
            return "";
        }
    }

    @PluginMethod
    public void listInstalledApps(PluginCall call) {
        executor.execute(() -> {
            try {
                PackageManager pm = getContext().getPackageManager();
                List<ApplicationInfo> installed = pm.getInstalledApplications(PackageManager.GET_META_DATA);
                List<JSObject> items = new ArrayList<>();

                for (ApplicationInfo info : installed) {
                    boolean isSystem = (info.flags & ApplicationInfo.FLAG_SYSTEM) != 0;
                    if (isSystem) continue;
                    if (info.publicSourceDir == null) continue;

                    String label = pm.getApplicationLabel(info).toString();
                    String versionName = "";
                    try {
                        PackageInfo pkgInfo = pm.getPackageInfo(info.packageName, 0);
                        if (pkgInfo.versionName != null) {
                            versionName = pkgInfo.versionName;
                        }
                    } catch (Exception ignored) {
                    }

                    long sizeBytes = new File(info.publicSourceDir).length();
                    String icon = drawableToBase64(pm.getApplicationIcon(info));

                    JSObject obj = new JSObject();
                    obj.put("appName", label);
                    obj.put("packageName", info.packageName);
                    obj.put("versionName", versionName);
                    obj.put("sizeBytes", sizeBytes);
                    obj.put("iconBase64", icon);
                    items.add(obj);
                }

                Collections.sort(items, Comparator.comparing(o -> o.getString("appName", "").toLowerCase()));
                JSArray arr = new JSArray();
                for (JSObject item : items) {
                    arr.put(item);
                }
                JSObject ret = new JSObject();
                ret.put("apps", arr);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Failed to list installed apps: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void listApkEntries(PluginCall call) {
        String packageName = call.getString("packageName");
        if (packageName == null || packageName.isEmpty()) {
            call.reject("packageName is required");
            return;
        }
        executor.execute(() -> {
            try {
                PackageManager pm = getContext().getPackageManager();
                ApplicationInfo info = pm.getApplicationInfo(packageName, 0);
                if (info.publicSourceDir == null) {
                    call.reject("APK path unavailable for " + packageName);
                    return;
                }
                JSArray arr = new JSArray();
                try (ZipFile zipFile = new ZipFile(info.publicSourceDir)) {
                    Enumeration<? extends ZipEntry> entries = zipFile.entries();
                    int count = 0;
                    while (entries.hasMoreElements() && count < 1500) {
                        ZipEntry entry = entries.nextElement();
                        if (entry.isDirectory()) continue;
                        JSObject item = new JSObject();
                        item.put("path", entry.getName());
                        item.put("size", entry.getSize());
                        arr.put(item);
                        count++;
                    }
                }
                JSObject ret = new JSObject();
                ret.put("entries", arr);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Failed to read APK entries: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void readApkEntry(PluginCall call) {
        String packageName = call.getString("packageName");
        String entryPath = call.getString("entryPath");
        if (packageName == null || entryPath == null) {
            call.reject("packageName and entryPath are required");
            return;
        }
        executor.execute(() -> {
            try {
                PackageManager pm = getContext().getPackageManager();
                ApplicationInfo info = pm.getApplicationInfo(packageName, 0);
                try (ZipFile zipFile = new ZipFile(info.publicSourceDir)) {
                    ZipEntry entry = zipFile.getEntry(entryPath);
                    if (entry == null) {
                        call.reject("Entry not found: " + entryPath);
                        return;
                    }
                    long maxBytes = 15L * 1024L * 1024L;
                    if (entry.getSize() > maxBytes) {
                        call.reject("Entry exceeds 15MB transfer limit: " + entryPath);
                        return;
                    }
                    ByteArrayOutputStream baos = new ByteArrayOutputStream();
                    try (InputStream is = zipFile.getInputStream(entry)) {
                        byte[] buf = new byte[16384];
                        int read;
                        long total = 0;
                        while ((read = is.read(buf)) != -1) {
                            total += read;
                            if (total > maxBytes) {
                                call.reject("Entry exceeds 15MB transfer limit: " + entryPath);
                                return;
                            }
                            baos.write(buf, 0, read);
                        }
                    }
                    String base64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
                    JSObject ret = new JSObject();
                    ret.put("base64", base64);
                    ret.put("size", baos.size());
                    call.resolve(ret);
                }
            } catch (Exception e) {
                call.reject("Failed to read APK entry: " + e.getMessage(), e);
            }
        });
    }
}
