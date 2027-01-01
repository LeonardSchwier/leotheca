package com.leonardschwier.leotheca;

import android.content.Intent;
import android.content.UriPermission;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Base64;
import android.util.Log;
import androidx.activity.result.ActivityResult;
import androidx.documentfile.provider.DocumentFile;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Storage Access Framework bridge for the Android workspace folder. There is
 * no mature, current Capacitor plugin for persistable SAF folder access as
 * of this writing (Capacitor's own Filesystem plugin explicitly does not
 * support it since Android 11), so this is a small purpose-built plugin
 * rather than a third-party dependency. Every method operates on
 * content:// URIs (opaque strings from the caller's point of view); the
 * TypeScript side, src/workspace/capacitorBridgeImpl.ts, is responsible for
 * mapping those onto the plain path strings the rest of the app uses.
 */
@CapacitorPlugin(name = "FolderAccess")
public class FolderAccessPlugin extends Plugin {
    private static final String TAG = "LeothecaFolderAccess";

    private SaveJournal saveJournal;

    @Override
    public void load() {
        getBridge().execute(() -> {
            for (String uri : journal().keys()) recoverInterruptedSave(Uri.parse(uri));
        });
    }

    private synchronized SaveJournal journal() {
        if (saveJournal == null) saveJournal = new SaveJournal(new File(getContext().getFilesDir(), "save-journal"));
        return saveJournal;
    }

    void notifyShareReceived() {
        notifyListeners("shareReceived", new JSObject(), true);
    }

    boolean isGranted(Uri uri) {
        for (UriPermission permission : getContext().getContentResolver().getPersistedUriPermissions()) {
            Uri granted = permission.getUri();
            if (GrantedTrees.isInside(
                    uri.getScheme(), uri.getAuthority(), uri.getPathSegments(),
                    granted.getAuthority(), granted.getPathSegments())) {
                return true;
            }
        }
        return false;
    }

    private boolean rejectUnlessGranted(PluginCall call, String... uris) {
        for (String uri : uris) {
            if (!isGranted(Uri.parse(uri))) {
                call.reject("permission_denied: uri is outside the granted folder");
                return true;
            }
        }
        return false;
    }

    private void writeDocument(Uri target, byte[] bytes) throws IOException {
        String key = target.toString();
        boolean journaled = false;
        try {
            journal().record(key, bytes);
            journaled = true;
        } catch (IOException e) {
            Log.w(TAG, "Saving without a journal (" + e.getClass().getSimpleName() + ")");
        }
        OutputStream opened = null;
        try {
            opened = getContext().getContentResolver().openOutputStream(target, "wt");
        } finally {
            if (opened == null && journaled) journal().clear(key);
        }
        if (opened == null) throw new IOException("Could not open " + target + " for writing");
        try (OutputStream out = opened) {
            out.write(bytes);
            out.flush();
            syncIfPossible(out);
        }
        journal().clear(key);
    }

    private static void syncIfPossible(OutputStream out) {
        if (!(out instanceof FileOutputStream)) return;
        try {
            ((FileOutputStream) out).getFD().sync();
        } catch (IOException e) {
            Log.w(TAG, "This provider cannot sync (" + e.getClass().getSimpleName() + ")");
        }
    }

    private void recoverInterruptedSave(Uri uri) {
        String key = uri.toString();
        byte[] intended = journal().find(key, System.currentTimeMillis());
        if (intended == null || !isGranted(uri)) return;
        try {
            byte[] current;
            try (InputStream input = getContext().getContentResolver().openInputStream(uri)) {
                if (input == null) return;
                current = readAtMost(input, intended.length);
            }
            if (SaveJournal.wasCutShort(current, intended)) {
                writeDocument(uri, intended);
            } else {
                journal().clear(key);
            }
        } catch (Exception e) {
            Log.w(TAG, "Could not recover an interrupted save (" + e.getClass().getSimpleName() + ")");
        }
    }

    private static byte[] readAtMost(InputStream input, int limit) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        byte[] chunk = new byte[8192];
        int read;
        while (buffer.size() <= limit && (read = input.read(chunk)) != -1) {
            buffer.write(chunk, 0, read);
        }
        return buffer.toByteArray();
    }

    @PluginMethod
    public void consumeTrustedLaunch(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("trusted", TrustedLaunch.consume(call.getString("url")));
        call.resolve(ret);
    }

    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
        );
        // A device without a document-tree picker throws ActivityNotFoundException
        // here; Capacitor rethrows anything that escapes a plugin method and the
        // app terminates, so reject the call instead.
        NativeBoundaryPolicy.runOrReject(
            () -> startActivityForResult(call, intent, "pickFolderResult"),
            call::reject,
            "No folder picker is available on this device"
        );
    }

    @ActivityCallback
    private void pickFolderResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject ret = new JSObject();
        if (result.getResultCode() != android.app.Activity.RESULT_OK || result.getData() == null) {
            ret.put("uri", JSObject.NULL);
            call.resolve(ret);
            return;
        }
        Uri treeUri = result.getData().getData();
        if (treeUri == null) {
            ret.put("uri", JSObject.NULL);
            call.resolve(ret);
            return;
        }
        try {
            // Unlike every other method here, this wasn't wrapped in a
            // try/catch: a handful of storage providers return a tree URI
            // that doesn't support persistable permissions, and this call
            // throws a SecurityException for those. Uncaught, that crashed
            // the app outright on folder selection instead of surfacing a
            // clear "couldn't use that folder" error back to the caller.
            getContext()
                .getContentResolver()
                .takePersistableUriPermission(
                    treeUri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                );
            ret.put("uri", treeUri.toString());
            // The picked tree's real display name (e.g. "MyNotes"), not the
            // synthetic "/workspace" path this plugin otherwise exposes to
            // the shared frontend: DocumentFile.getName() resolves the SAF
            // tree's own document metadata, so a null here (a provider that
            // doesn't expose a name for its root) is a real "unknown," not
            // a bug, and the caller falls back to a generic default the
            // same way it already does for any other unnamed folder.
            DocumentFile treeDoc = DocumentFile.fromTreeUri(getContext(), treeUri);
            String treeName = treeDoc != null ? treeDoc.getName() : null;
            ret.put("name", treeName != null ? treeName : JSObject.NULL);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage(), e);
        }
    }

    @PluginMethod
    public void listDir(PluginCall call) {
        String uriStr = call.getString("uri");
        if (uriStr == null) {
            call.reject("uri is required");
            return;
        }
        if (rejectUnlessGranted(call, uriStr)) return;
        try {
            DocumentFile dir = DocumentFile.fromTreeUri(getContext(), Uri.parse(uriStr));
            if (dir == null || !dir.isDirectory()) {
                dir = DocumentFile.fromSingleUri(getContext(), Uri.parse(uriStr));
            }
            if (dir == null || !dir.isDirectory()) {
                call.reject("Not a directory");
                return;
            }
            JSArray entries = new JSArray();
            for (SafChildren child : SafChildren.list(getContext(), dir.getUri())) {
                JSObject entry = new JSObject();
                entry.put("name", child.name);
                entry.put("uri", child.uri.toString());
                boolean isDir = child.isDirectory;
                entry.put("isDir", isDir);
                if (!isDir) {
                    // 0 means "not supported by this provider" per
                    // DocumentFile's own contract, not a real timestamp;
                    // only include a value the mtime-cache logic in
                    // linking/store.ts can actually trust.
                    long mtime = child.lastModified;
                    if (mtime > 0) {
                        entry.put("mtime", mtime);
                    }
                }
                entries.put(entry);
            }
            JSObject ret = new JSObject();
            ret.put("entries", entries);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage(), e);
        }
    }

    /**
     * A shared depth cap for the recursive walk below, matching
     * MAX_WALK_DEPTH in src/workspace/types.ts and commands.rs (a constant
     * can't cross the Capacitor bridge any more than it can cross Tauri's
     * IPC boundary, hence three separate copies). Guards against a symlink
     * inside a workspace pointing back at one of its own ancestors; SAF
     * exposes no canonical-path/cycle-detection primitive to do better than
     * a plain depth cap here either.
     */
    private static final int MAX_WALK_DEPTH = 40;

    /**
     * Cross-language cap for a single-file content read: one file's bytes
     * must not be buffered past this into a ByteArrayOutputStream, the same
     * ceiling as SEARCH_BATCH_MAX_BYTES in src/workspace/fileTreeStore.ts
     * (which bounds a content-read *batch*). The TS side keeps any one file
     * under SEARCH_BATCH_MAX_BYTES (a lone file over the batch cap but under
     * MAX_SEARCHABLE_FILE_BYTES is read alone), so a read that gets here is
     * expected to fit within this value. Enforced again here so a direct
     * caller of readTextFile/readOneFileOrNull/readFileAsDataUrl — the three
     * single-file paths the search batch never uses — can no longer buffer a
     * multi-hundred-MB attachment into heap and OutOfMemory the app, the same
     * failure the sibling readTextFilesBatch/findAllFiles paths were
     * instrumented against (2026-08-28, on-device).
     */
    static final long MAX_READ_FILE_BYTES = 8 * 1024 * 1024;

    private static boolean isImageName(String name) {
        String lower = name.toLowerCase(Locale.ROOT);
        return lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg")
            || lower.endsWith(".gif") || lower.endsWith(".webp") || lower.endsWith(".svg")
            || lower.endsWith(".bmp") || lower.endsWith(".ico");
    }

    private void walkForMarkdownFiles(
        List<SafChildren> children,
        String relativePrefix,
        int depth,
        JSArray markdownFiles,
        int[] folderCount,
        int[] imageCount
    ) {
        for (SafChildren child : children) {
            String name = child.name;
            if (name.startsWith(".")) continue;

            if (child.isDirectory) {
                folderCount[0]++;
                if (depth < MAX_WALK_DEPTH) {
                    walkForMarkdownFiles(
                        SafChildren.listOrEmpty(getContext(), child.uri),
                        relativePrefix.isEmpty() ? name : relativePrefix + "/" + name,
                        depth + 1,
                        markdownFiles,
                        folderCount,
                        imageCount
                    );
                }
            } else if (name.toLowerCase(Locale.ROOT).endsWith(".md")) {
                JSObject entry = new JSObject();
                entry.put("relativePath", relativePrefix.isEmpty() ? name : relativePrefix + "/" + name);
                entry.put("uri", child.uri.toString());
                long mtime = child.lastModified;
                if (mtime > 0) {
                    entry.put("mtime", mtime);
                }
                // For the link index's mtime-plus-size cache identity check
                // (audit follow-up F-012): a coarse or colliding mtime alone
                // can hide changed content, so linking/store.ts's
                // rebuildLinkIndex also compares size. child.size is
                // already a cheap DocumentFile field, not an extra query,
                // the same as walkForAllFiles's own size below.
                entry.put("size", child.size);
                markdownFiles.put(entry);
            } else if (isImageName(name)) {
                imageCount[0]++;
            }
        }
    }

    /**
     * Recursively finds every markdown file under `uri`, plus the folder
     * and image counts along the way, in a single plugin call, instead of
     * one `listDir` bridge round trip per directory. The JS/native
     * Capacitor bridge call itself is the dominant cost of a naive
     * recursive walk (confirmed on a real ~580-note SAF-backed vault,
     * session 53: 90+ seconds for the old per-directory approach), not the
     * underlying SAF queries, so batching the whole recursion into one
     * native call removes that overhead. Backs both
     * capacitorBridgeImpl.ts's findMarkdownFiles (used by
     * linking/store.ts's rebuildLinkIndex) and its getWorkspaceStats.
     */
    @PluginMethod
    public void findMarkdownFiles(PluginCall call) {
        String uriStr = call.getString("uri");
        if (uriStr == null) {
            call.reject("uri is required");
            return;
        }
        if (rejectUnlessGranted(call, uriStr)) return;
        try {
            DocumentFile dir = DocumentFile.fromTreeUri(getContext(), Uri.parse(uriStr));
            if (dir == null || !dir.isDirectory()) {
                dir = DocumentFile.fromSingleUri(getContext(), Uri.parse(uriStr));
            }
            if (dir == null || !dir.isDirectory()) {
                call.reject("Not a directory");
                return;
            }
            JSArray markdownFiles = new JSArray();
            int[] folderCount = { 0 };
            int[] imageCount = { 0 };
            walkForMarkdownFiles(SafChildren.list(getContext(), dir.getUri()), "", 0, markdownFiles, folderCount, imageCount);

            JSObject ret = new JSObject();
            ret.put("markdownFiles", markdownFiles);
            ret.put("folderCount", folderCount[0]);
            ret.put("imageCount", imageCount[0]);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage(), e);
        }
    }

    private void walkForAllFiles(
        List<SafChildren> children,
        String relativePrefix,
        int depth,
        JSArray files
    ) {
        for (SafChildren child : children) {
            String name = child.name;
            if (name.startsWith(".")) continue;

            if (child.isDirectory) {
                if (depth < MAX_WALK_DEPTH) {
                    walkForAllFiles(
                        SafChildren.listOrEmpty(getContext(), child.uri),
                        relativePrefix.isEmpty() ? name : relativePrefix + "/" + name,
                        depth + 1,
                        files
                    );
                }
            } else {
                JSObject entry = new JSObject();
                entry.put("relativePath", relativePrefix.isEmpty() ? name : relativePrefix + "/" + name);
                entry.put("uri", child.uri.toString());
                long mtime = child.lastModified;
                if (mtime > 0) {
                    entry.put("mtime", mtime);
                }
                // For runSearch's content-read batching (see
                // fileTreeStore.ts's SEARCH_BATCH_MAX_BYTES): a batch bounded
                // only by file count still let a handful of unusually large
                // files produce one native call's JSON response too large to
                // allocate, confirmed by a real on-device OutOfMemoryError,
                // 2026-08-28. child.size is already a cheap DocumentFile
                // field, not an extra query.
                entry.put("size", child.size);
                files.put(entry);
            }
        }
    }

    /**
     * Same one-native-call recursive walk as findMarkdownFiles above, but
     * with no ".md" filter: every non-hidden file of any extension, for
     * full-text search (fileTreeStore.ts's runSearch), which needs to match
     * images and other attachments by name too, not just notes. Before this
     * existed, runSearch did its own recursive walk via repeated listDir
     * plugin calls, one per directory: on a real ~500-note SAF-backed
     * vault this didn't just run slowly (the same per-directory IPC cost
     * findMarkdownFiles's doc comment above measured), it actually crashed
     * the app with an OutOfMemoryError partway through (confirmed
     * on-device, 2026-08-28), which a single-call native walk avoids the
     * same way findMarkdownFiles already does for the link index.
     */
    @PluginMethod
    public void findAllFiles(PluginCall call) {
        String uriStr = call.getString("uri");
        if (uriStr == null) {
            call.reject("uri is required");
            return;
        }
        if (rejectUnlessGranted(call, uriStr)) return;
        try {
            DocumentFile dir = DocumentFile.fromTreeUri(getContext(), Uri.parse(uriStr));
            if (dir == null || !dir.isDirectory()) {
                dir = DocumentFile.fromSingleUri(getContext(), Uri.parse(uriStr));
            }
            if (dir == null || !dir.isDirectory()) {
                call.reject("Not a directory");
                return;
            }
            JSArray files = new JSArray();
            walkForAllFiles(SafChildren.list(getContext(), dir.getUri()), "", 0, files);

            JSObject ret = new JSObject();
            ret.put("files", files);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage(), e);
        }
    }

    /**
     * Same one-native-call recursive walk as walkForAllFiles above, but
     * also reports directory entries instead of silently walking through
     * them, for fileTreeStore.ts's expandAll ("Expand All" in the file
     * tree). findAllFiles cannot back that: it deliberately omits every
     * directory entry (its only caller, runSearch, only needs files), so a
     * directory with nothing directly inside it, or nested only under
     * other empty directories, never appears in its output at all, and
     * expandAll needs to expand and know about exactly those directories
     * too, not just ones containing a file somewhere in their subtree.
     */
    private void walkForAllEntries(
        List<SafChildren> children,
        String relativePrefix,
        int depth,
        JSArray entries
    ) {
        for (SafChildren child : children) {
            String name = child.name;
            if (name.startsWith(".")) continue;

            String childRelativePath = relativePrefix.isEmpty() ? name : relativePrefix + "/" + name;
            boolean isDir = child.isDirectory;
            JSObject entry = new JSObject();
            entry.put("relativePath", childRelativePath);
            entry.put("uri", child.uri.toString());
            entry.put("isDir", isDir);
            if (!isDir) {
                long mtime = child.lastModified;
                if (mtime > 0) {
                    entry.put("mtime", mtime);
                }
            }
            entries.put(entry);

            if (isDir && depth < MAX_WALK_DEPTH) {
                walkForAllEntries(SafChildren.listOrEmpty(getContext(), child.uri), childRelativePath, depth + 1, entries);
            }
        }
    }

    /**
     * Backs capacitorBridgeImpl.ts's findAllEntries, used by
     * fileTreeStore.ts's expandAll. See walkForAllEntries above for why
     * this is a separate native call from findAllFiles rather than an
     * "include directories" option on it.
     */
    @PluginMethod
    public void findAllEntries(PluginCall call) {
        String uriStr = call.getString("uri");
        if (uriStr == null) {
            call.reject("uri is required");
            return;
        }
        if (rejectUnlessGranted(call, uriStr)) return;
        try {
            DocumentFile dir = DocumentFile.fromTreeUri(getContext(), Uri.parse(uriStr));
            if (dir == null || !dir.isDirectory()) {
                dir = DocumentFile.fromSingleUri(getContext(), Uri.parse(uriStr));
            }
            if (dir == null || !dir.isDirectory()) {
                call.reject("Not a directory");
                return;
            }
            JSArray entries = new JSArray();
            walkForAllEntries(SafChildren.list(getContext(), dir.getUri()), "", 0, entries);

            JSObject ret = new JSObject();
            ret.put("entries", entries);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage(), e);
        }
    }

    /**
     * Reads a single file's bytes into a buffer bounded by
     * MAX_READ_FILE_BYTES, throwing IllegalStateException (not
     * OutOfMemoryError) once the cap is exceeded so the caller can surface a
     * clean, bounded error instead of allocating an unbounded
     * ByteArrayOutputStream. Shared by readTextFile (reject on overflow),
     * readOneFileOrNull (return null on overflow) and readFileAsDataUrl
     * (reject on overflow), the three single-file read paths that bypass the
     * already-bounded readTextFilesBatch.
     */
    private byte[] readBoundedBytes(String uriStr) throws Exception {
        Uri uri = Uri.parse(uriStr);
        if (!isGranted(uri)) throw new SecurityException("uri is outside the granted folder");
        recoverInterruptedSave(uri);
        try (InputStream input = getContext().getContentResolver().openInputStream(uri)) {
            if (input == null) {
                throw new IllegalStateException("Could not open file");
            }
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] chunk = new byte[8192];
            int read;
            while ((read = input.read(chunk)) != -1) {
                buffer.write(chunk, 0, read);
                if (buffer.size() > MAX_READ_FILE_BYTES) {
                    throw new IllegalStateException(
                        "File exceeds the maximum readable size of " + MAX_READ_FILE_BYTES + " bytes");
                }
            }
            return buffer.toByteArray();
        }
    }

    @PluginMethod
    public void readTextFile(PluginCall call) {
        String uriStr = call.getString("uri");
        if (uriStr == null) {
            call.reject("uri is required");
            return;
        }
        try {
            byte[] bytes = readBoundedBytes(uriStr);
            JSObject ret = new JSObject();
            ret.put("content", NativeBoundaryPolicy.decodeUtf8Strict(bytes));
            call.resolve(ret);
        } catch (CharacterCodingException e) {
            call.reject("File is not valid UTF-8", e);
        } catch (Exception e) {
            call.reject(e.getMessage(), e);
        }
    }

    /** Reads one file's content, or returns null instead of throwing on any
     * failure (unreadable, deleted mid-batch, not valid UTF-8): shared by
     * readTextFilesBatch below, where one bad file in a batch of many can't
     * reasonably fail the whole batch, the same tolerance readTextFile's own
     * callers already apply per-file one call at a time. */
    private String readOneFileOrNull(String uriStr) {
        try {
            return NativeBoundaryPolicy.decodeUtf8Strict(readBoundedBytes(uriStr));
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * Reads multiple files' contents in one native call, for full-text
     * search's content-fallback (fileTreeStore.ts's runSearch), which
     * otherwise needs one native call per file whose name doesn't match
     * the query. On a real ~500-note vault this call-per-file pattern
     * exhausted the app's Java heap with an OutOfMemoryError after
     * roughly 1700 sequential Capacitor plugin calls, confirmed
     * on-device 2026-08-28, even after the separate directory-walk crash
     * (findAllFiles, added the same day) was fixed: fewer, larger native
     * calls bound the total call count regardless of vault size, the
     * same reasoning as findAllFiles itself, just applied to content
     * reads instead of the walk.
     */
    @PluginMethod
    public void readTextFilesBatch(PluginCall call) {
        JSArray uris = call.getArray("uris");
        if (uris == null) {
            call.reject("uris is required");
            return;
        }
        try {
            JSArray contents = new JSArray();
            for (int i = 0; i < uris.length(); i++) {
                String content = readOneFileOrNull(uris.getString(i));
                contents.put(content == null ? JSONObject.NULL : content);
            }
            JSObject ret = new JSObject();
            ret.put("contents", contents);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage(), e);
        }
    }

    private Uri requireGrantedUri(String uriStr) {
        Uri uri = Uri.parse(uriStr);
        if (!isGranted(uri)) throw new SecurityException("uri is outside the granted folder");
        return uri;
    }

    /**
     * Resolves the target URI for a write call: either the `uri` param
     * directly (an existing file already known to the caller), or, given
     * `parentUri` and `name`, an existing child with that name or a newly
     * created one. Shared by writeTextFile and writeBinaryFile, which
     * only differ in what bytes they write once they have this target.
     */
    private Uri resolveOrCreateTargetUri(PluginCall call) throws Exception {
        String uriStr = call.getString("uri");
        if (uriStr != null) {
            return requireGrantedUri(uriStr);
        }
        String parentUriStr = call.getString("parentUri");
        String name = call.getString("name");
        if (parentUriStr == null || name == null) {
            throw new IllegalArgumentException("uri, or parentUri and name, is required");
        }
        DocumentFile parent = DocumentFile.fromTreeUri(getContext(), requireGrantedUri(parentUriStr));
        if (parent == null) {
            throw new IllegalArgumentException("Invalid parentUri: " + parentUriStr);
        }
        DocumentFile existing = parent.findFile(name);
        // "application/octet-stream" is deliberate, not a placeholder: SAF
        // providers resolve a canonical extension from the given mime type
        // and silently append it to the display name if missing. That was
        // "text/markdown" here, harmless for note names (already end in
        // .md) but silently turned this app's own "settings.json" and
        // "bookmarks.json" into "settings.json.md" on disk, and since a
        // later write's findFile("settings.json") then never matched that,
        // every save created a fresh duplicate instead of overwriting.
        // octet-stream has no canonical extension, so the name we pass is
        // created verbatim.
        DocumentFile file = existing != null ? existing : parent.createFile("application/octet-stream", name);
        if (file == null) {
            throw new IllegalArgumentException("Could not create file: " + name);
        }
        return file.getUri();
    }

    @PluginMethod
    public void writeTextFile(PluginCall call) {
        String contents = call.getString("contents");
        if (contents == null) {
            call.reject("contents is required");
            return;
        }
        try {
            Uri targetUri = resolveOrCreateTargetUri(call);
            writeDocument(targetUri, contents.getBytes(StandardCharsets.UTF_8));
            JSObject ret = new JSObject();
            ret.put("uri", targetUri.toString());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage(), e);
        }
    }

    /**
     * Same as writeTextFile, but for binary content (a pasted or dropped
     * image attachment): the frontend base64-encodes the bytes to cross
     * the Capacitor plugin call boundary (see
     * src/workspace/capacitorBridgeImpl.ts's writeBinaryFile), and this
     * decodes them back before writing, the same convention
     * readFileAsDataUrl already uses in the opposite direction below.
     */
    @PluginMethod
    public void writeBinaryFile(PluginCall call) {
        String base64Data = call.getString("base64Data");
        if (base64Data == null) {
            call.reject("base64Data is required");
            return;
        }
        try {
            byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
            Uri targetUri = resolveOrCreateTargetUri(call);
            writeDocument(targetUri, bytes);
            JSObject ret = new JSObject();
            ret.put("uri", targetUri.toString());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage(), e);
        }
    }

    @PluginMethod
    public void createDir(PluginCall call) {
        String parentUriStr = call.getString("parentUri");
        String name = call.getString("name");
        if (parentUriStr == null || name == null) {
            call.reject("parentUri and name are required");
            return;
        }
        if (rejectUnlessGranted(call, parentUriStr)) return;
        try {
            DocumentFile parent = DocumentFile.fromTreeUri(getContext(), Uri.parse(parentUriStr));
            if (parent == null) {
                call.reject("Invalid parentUri: " + parentUriStr);
                return;
            }
            DocumentFile existing = parent.findFile(name);
            DocumentFile dir = existing != null ? existing : parent.createDirectory(name);
            if (dir == null) {
                call.reject("Could not create directory: " + name);
                return;
            }
            JSObject ret = new JSObject();
            ret.put("uri", dir.getUri().toString());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage(), e);
        }
    }

    @PluginMethod
    public void renamePath(PluginCall call) {
        String uriStr = call.getString("uri");
        String newName = call.getString("newName");
        if (uriStr == null || newName == null) {
            call.reject("uri and newName are required");
            return;
        }
        if (rejectUnlessGranted(call, uriStr)) return;
        try {
            recoverInterruptedSave(Uri.parse(uriStr));
            journal().clear(uriStr);
            Uri newUri = DocumentsContract.renameDocument(getContext().getContentResolver(), Uri.parse(uriStr), newName);
            if (newUri == null) {
                call.reject("Rename failed for " + uriStr);
                return;
            }
            JSObject ret = new JSObject();
            ret.put("uri", newUri.toString());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage(), e);
        }
    }

    @PluginMethod
    public void movePath(PluginCall call) {
        String uriStr = call.getString("uri");
        String fromParentUriStr = call.getString("fromParentUri");
        String toParentUriStr = call.getString("toParentUri");
        if (uriStr == null || fromParentUriStr == null || toParentUriStr == null) {
            call.reject("uri, fromParentUri, and toParentUri are required");
            return;
        }
        if (rejectUnlessGranted(call, uriStr, fromParentUriStr, toParentUriStr)) return;
        try {
            recoverInterruptedSave(Uri.parse(uriStr));
            journal().clear(uriStr);
            Uri newUri = DocumentsContract.moveDocument(
                getContext().getContentResolver(),
                Uri.parse(uriStr),
                Uri.parse(fromParentUriStr),
                Uri.parse(toParentUriStr)
            );
            if (newUri == null) {
                call.reject("Move failed for " + uriStr);
                return;
            }
            JSObject ret = new JSObject();
            ret.put("uri", newUri.toString());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage(), e);
        }
    }

    @PluginMethod
    public void deletePath(PluginCall call) {
        String uriStr = call.getString("uri");
        if (uriStr == null) {
            call.reject("uri is required");
            return;
        }
        if (rejectUnlessGranted(call, uriStr)) return;
        try {
            journal().clear(uriStr);
            boolean deleted = DocumentsContract.deleteDocument(getContext().getContentResolver(), Uri.parse(uriStr));
            if (!deleted) {
                call.reject("Delete failed for " + uriStr);
                return;
            }
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage(), e);
        }
    }

    @PluginMethod
    public void readFileAsDataUrl(PluginCall call) {
        String uriStr = call.getString("uri");
        if (uriStr == null) {
            call.reject("uri is required");
            return;
        }
        try {
            byte[] bytes = readBoundedBytes(uriStr);
            Uri uri = Uri.parse(uriStr);
            String mime = getContext().getContentResolver().getType(uri);
            if (mime == null) mime = "application/octet-stream";
            String base64 = Base64.encodeToString(bytes, Base64.NO_WRAP);
            JSObject ret = new JSObject();
            ret.put("dataUrl", "data:" + mime + ";base64," + base64);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage(), e);
        }
    }

    /**
     * F05: Retrieve pending share data from Android shared preferences.
     * Called by TypeScript during app initialization to transfer Android
     * share intent data to the pending captures queue.
     */
    @PluginMethod
    public void getPendingShareData(PluginCall call) {
        try {
            android.content.SharedPreferences prefs = getContext().getSharedPreferences(ShareQueue.PREFS_NAME, android.content.Context.MODE_PRIVATE);
            String key = ShareQueue.oldestKey(prefs.getAll().keySet());
            JSObject ret = new JSObject();
            if (key == null) {
                ret.put("data", JSONObject.NULL);
                ret.put("timestamp", 0);
                ret.put("remaining", 0);
            } else {
                String stored = prefs.getString(key, "");
                long legacyTimestamp = prefs.getLong("shareTimestamp", 1);
                prefs.edit().remove(key).apply();
                JSONObject data = new JSONObject(stored);
                ret.put("data", data);
                ret.put("timestamp", data.optLong("timestamp", legacyTimestamp));
                ret.put("remaining", ShareQueue.size(prefs.getAll().keySet()));
            }
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to retrieve pending share data", e);
        }
    }

    /**
     * F05: Check if there is pending share data available.
     */
    @PluginMethod
    public void hasPendingShareData(PluginCall call) {
        try {
            android.content.SharedPreferences prefs = getContext().getSharedPreferences(ShareQueue.PREFS_NAME, android.content.Context.MODE_PRIVATE);

            JSObject ret = new JSObject();
            ret.put("hasData", ShareQueue.oldestKey(prefs.getAll().keySet()) != null);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to check pending share data", e);
        }
    }

    /**
     * Android home-screen favorites-list widget: stores the already-resolved
     * list of favorited notes (label + workspace-absolute path, computed on
     * the TypeScript side by bookmarks/store.ts) for
     * LeothecaFavoritesListWidgetFactory's RemoteViewsService to render,
     * then nudges every placed instance of that widget to re-read it. This
     * plugin never itself walks bookmarks.json or resolves a SAF path: the
     * caller already did that, the same "TypeScript side maps onto plain
     * values, this file is a thin native boundary" division this class's
     * own top-of-file doc comment describes for every other method here.
     */
    @PluginMethod
    public void updateFavoritesWidget(PluginCall call) {
        JSArray entries = call.getArray("entries");
        if (entries == null) {
            call.reject("entries is required");
            return;
        }
        try {
            JSONArray stored = new JSONArray();
            // Same practical cap as bookmarks/store.ts's own
            // MAX_WIDGET_FAVORITES; enforced again here so a future caller
            // of this native method can't bypass it.
            int max = Math.min(entries.length(), 25);
            for (int i = 0; i < max; i++) {
                JSONObject entry = entries.getJSONObject(i);
                String path = entry.optString("path", "");
                if (path.isEmpty()) continue;
                String label = entry.optString("label", "");
                JSONObject storedEntry = new JSONObject();
                storedEntry.put("label", label.isEmpty() ? path : label);
                storedEntry.put("path", path);
                stored.put(storedEntry);
            }
            getContext()
                .getSharedPreferences(
                    LeothecaFavoritesListWidgetFactory.PREFS_NAME,
                    android.content.Context.MODE_PRIVATE
                )
                .edit()
                .putString(LeothecaFavoritesListWidgetFactory.FAVORITES_KEY, stored.toString())
                .apply();
            refreshFavoritesListWidgets();
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage(), e);
        }
    }

    private void refreshFavoritesListWidgets() {
        android.content.Context context = getContext();
        android.appwidget.AppWidgetManager manager = android.appwidget.AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(
            new android.content.ComponentName(context, LeothecaFavoritesListWidgetProvider.class)
        );
        if (ids.length > 0) {
            manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_favorites_list);
        }
    }

    // Cross-language contract: RECENT_NOTES_WIDGET_MAX must stay in sync
    // with RECENT_NOTES_WIDGET_MAX in src/workspace/fileTreeStore.ts.
    // Enforced by WidgetResourcesUnitTest.java.
    static final int RECENT_NOTES_WIDGET_MAX = 10;

    /**
     * Android home-screen recent-notes widget: stores the already-resolved
     * list of most-recently-edited notes (label + workspace-absolute path,
     * computed on the TypeScript side by fileTreeStore.ts) for
     * LeothecaRecentNotesWidgetFactory's RemoteViewsService to render,
     * then nudges every placed instance of that widget to re-read it.
     * Same "TypeScript side maps onto plain values, this file is a thin
     * native boundary" division as updateFavoritesWidget above.
     */
    @PluginMethod
    public void updateRecentNotesWidget(PluginCall call) {
        JSArray entries = call.getArray("entries");
        if (entries == null) {
            call.reject("entries is required");
            return;
        }
        try {
            JSONArray stored = new JSONArray();
            int max = Math.min(entries.length(), RECENT_NOTES_WIDGET_MAX);
            for (int i = 0; i < max; i++) {
                JSONObject entry = entries.getJSONObject(i);
                String path = entry.optString("path", "");
                if (path.isEmpty()) continue;
                String label = entry.optString("label", "");
                JSONObject storedEntry = new JSONObject();
                storedEntry.put("label", label.isEmpty() ? path : label);
                storedEntry.put("path", path);
                // Persist the note's mtime and size too, not just label/path:
                // the factory re-reads this blob on every refresh and can then
                // render a relative-time suffix ("5 min ago") or any other
                // metadata without a second sync pass over the workspace,
                // which is the whole point of the "TypeScript side resolves,
                // native side renders" division this method documents. mtime
                // is milliseconds-since-epoch (the same unit the TS
                // selectRecentNotes and the walkForAllFiles entries above use)
                // and size is bytes; both are optional on the wire, so an
                // entry lacking them still stores cleanly as label+path.
                if (entry.has("mtime") && !entry.isNull("mtime")) {
                    storedEntry.put("mtime", entry.getLong("mtime"));
                }
                if (entry.has("size") && !entry.isNull("size")) {
                    storedEntry.put("size", entry.getLong("size"));
                }
                stored.put(storedEntry);
            }
            getContext()
                .getSharedPreferences(
                    LeothecaRecentNotesWidgetFactory.PREFS_NAME,
                    android.content.Context.MODE_PRIVATE
                )
                .edit()
                .putString(LeothecaRecentNotesWidgetFactory.RECENT_KEY, stored.toString())
                .apply();
            refreshRecentNotesWidgets();
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage(), e);
        }
    }

    private void refreshRecentNotesWidgets() {
        android.content.Context context = getContext();
        android.appwidget.AppWidgetManager manager = android.appwidget.AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(
            new android.content.ComponentName(context, LeothecaRecentNotesWidgetProvider.class)
        );
        if (ids.length > 0) {
            manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_recent_notes_list);
        }
    }
}
