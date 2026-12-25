package com.leonardschwier.leotheca;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import androidx.documentfile.provider.DocumentFile;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.PluginHandle;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final long NEW_NOTE_POLL_INTERVAL_MS = 200;
    private static final long NEW_NOTE_TIMEOUT_MS = 12_000;
    private static final long NEW_NOTE_SETTLE_DELAY_MS = 150;

    private ExecutorService newNoteTrackerExecutor;
    private View newNoteProgressOverlay;

    private CaptureIntentHandler captureIntentHandler;
    private boolean insideOnCreate;
    private boolean replayingOldIntent;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // WorkspaceMutationPlugin extends FolderAccessPlugin and is registered
        // under the same bridge name, so callers get the established storage
        // methods plus F-004's no-replace mutations from one capability.
        registerPlugin(WorkspaceMutationPlugin.class);

        // ROADMAP.md "Print/export a note on Android": PrintExportPlugin.java
        // (native print + Save-As HTML export) was implemented and already
        // called from capacitorBridgeImpl.ts, but was never registered here.
        // A Capacitor plugin bundled directly in the app (not distributed as
        // a separate npm/native package) is invisible to the bridge until
        // explicitly registered, the same reason WorkspaceMutationPlugin
        // above needs its own call: without this, every printNote/
        // exportNoteHtml call from JS rejected with "plugin is not
        // implemented", surfaced to the user as "Couldn't print/export
        // note: ..." (see App.tsx's print-note/export-note-html command
        // handlers) instead of ever reaching PrintExportPlugin at all.
        registerPlugin(PrintExportPlugin.class);

        // F05: Initialize capture intent handler
        captureIntentHandler = new CaptureIntentHandler(this, () -> runOnUiThread(this::reportStoredShare));

        // F05: Handle Android share intents
        Intent intent = getIntent();
        boolean fromHistory = intent != null && (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        replayingOldIntent = savedInstanceState != null || fromHistory;

        String newNoteWorkspace = null;
        if (
            !replayingOldIntent
                && intent != null
                && isFromOwnEntry(intent)
                && NewNoteColdStartTracker.isNewNoteUrl(intent.getDataString())
        ) {
            newNoteWorkspace = readWorkspaceToken();
        }
        if (newNoteWorkspace != null) trackNewNoteCreation(newNoteWorkspace);
        // Only on a fresh launch: after process-death restore the same intent is
        // still attached and would be captured a second time.
        if (intent != null && !fromHistory && NativeBoundaryPolicy.shouldProcessShareAtCreate(savedInstanceState != null, intent.getAction())) {
            captureIntentHandler.processShareIntent(intent);
        }

        insideOnCreate = true;
        super.onCreate(savedInstanceState);
        insideOnCreate = false;

        if (newNoteWorkspace != null) showNewNoteProgress();
    }

    @Override
    public void onDestroy() {
        if (newNoteTrackerExecutor != null) {
            newNoteTrackerExecutor.shutdownNow();
            newNoteTrackerExecutor = null;
        }
        
        // F05: Clean up capture intent handler
        if (captureIntentHandler != null) {
            captureIntentHandler.shutdown();
            captureIntentHandler = null;
        }
        
        super.onDestroy();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        if (intent != null && Intent.ACTION_VIEW.equals(intent.getAction())) {
            boolean replayed = insideOnCreate && replayingOldIntent;
            TrustedLaunch.record(!replayed && isFromOwnEntry(intent) ? intent.getDataString() : null);
            if (replayed) return;
        }
        super.onNewIntent(intent);
        setIntent(intent);
        
        // F05: Handle Android share intents when app is already running
        // captureIntentHandler is null after onDestroy.
        if (!insideOnCreate && intent != null && captureIntentHandler != null && NativeBoundaryPolicy.isShareAction(intent.getAction())) {
            captureIntentHandler.processShareIntent(intent);
        }
    }

    // F05: Android share target handling is now done by CaptureIntentHandler
    // The old handleShareIntent and storePendingShareData methods have been replaced

    private static boolean isFromOwnEntry(Intent intent) {
        return intent.getComponent() != null && TrustedLaunch.isOwnEntry(intent.getComponent().getClassName());
    }

    private void reportStoredShare() {
        if (getBridge() == null) return;
        PluginHandle handle = getBridge().getPlugin("FolderAccess");
        if (handle != null && handle.getInstance() instanceof FolderAccessPlugin) {
            ((FolderAccessPlugin) handle.getInstance()).notifyShareReceived();
        }
    }

    private String readWorkspaceToken() {
        File configFile = new File(getFilesDir(), "config.json");
        if (!configFile.isFile()) return null;

        try (FileInputStream input = new FileInputStream(configFile); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096];
            int count;
            while ((count = input.read(buffer, 0, buffer.length)) != -1) {
                output.write(buffer, 0, count);
            }
            JSONObject config = new JSONObject(output.toString(StandardCharsets.UTF_8.name()));
            if (!"/workspace".equals(config.optString("lastWorkspacePath", null))) return null;
            String token = config.optString("workspaceToken", null);
            return token == null || token.isEmpty() ? null : token;
        } catch (Exception ignored) {
            return null;
        }
    }

    private void showNewNoteProgress() {
        FrameLayout overlay = new FrameLayout(this);
        overlay.setClickable(true);
        overlay.setFocusable(true);
        overlay.setBackgroundColor(resolveThemeColor(android.R.attr.colorBackground));

        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setGravity(Gravity.CENTER_HORIZONTAL);

        ProgressBar progress = new ProgressBar(this);
        content.addView(progress, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        TextView label = new TextView(this);
        label.setText(R.string.creating_note);
        label.setTextColor(resolveThemeColor(android.R.attr.textColorPrimary));
        label.setTextSize(16);
        int spacing = Math.round(12 * getResources().getDisplayMetrics().density);
        label.setPadding(0, spacing, 0, 0);
        content.addView(label, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        FrameLayout.LayoutParams contentParams = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.CENTER
        );
        overlay.addView(content, contentParams);

        addContentView(overlay, new ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
        newNoteProgressOverlay = overlay;
    }

    private int resolveThemeColor(int attribute) {
        TypedValue value = new TypedValue();
        if (!getTheme().resolveAttribute(attribute, value, true)) return 0;
        if (value.resourceId != 0) return getColor(value.resourceId);
        return value.data;
    }

    private void trackNewNoteCreation(String workspaceToken) {
        newNoteTrackerExecutor = Executors.newSingleThreadExecutor();
        newNoteTrackerExecutor.execute(() -> {
            long deadline = SystemClock.elapsedRealtime() + NEW_NOTE_TIMEOUT_MS;
            boolean created = false;
            try {
                Uri root = DocumentFile.fromTreeUri(this, Uri.parse(workspaceToken)).getUri();
                List<String> existingNames = new ArrayList<>();
                for (SafChildren child : SafChildren.list(this, root)) existingNames.add(child.name);
                String expectedName = NewNoteColdStartTracker.expectedQuickNoteName(existingNames);
                while (!Thread.currentThread().isInterrupted() && SystemClock.elapsedRealtime() < deadline) {
                    for (SafChildren child : SafChildren.list(this, root)) {
                        if (!child.isDirectory && expectedName.equals(child.name)) created = true;
                    }
                    if (created) break;
                    Thread.sleep(NEW_NOTE_POLL_INTERVAL_MS);
                }
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                return;
            } catch (Exception e) {
                Log.w("Leotheca", "Could not watch for the new note (" + e.getClass().getSimpleName() + ")");
            }

            if (isFinishing() || isDestroyed()) return;
            long delay = created ? NEW_NOTE_SETTLE_DELAY_MS : 0;
            runOnUiThread(() -> {
                View overlay = newNoteProgressOverlay;
                if (overlay != null) overlay.postDelayed(this::hideNewNoteProgress, delay);
            });
        });
    }

    private void hideNewNoteProgress() {
        View overlay = newNoteProgressOverlay;
        if (overlay == null) return;
        ViewGroup parent = (ViewGroup) overlay.getParent();
        if (parent != null) parent.removeView(overlay);
        newNoteProgressOverlay = null;
    }
}
