package com.leonardschwier.leotheca;

import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

final class SafChildren {
    private static final String[] PROJECTION = {
        Document.COLUMN_DOCUMENT_ID,
        Document.COLUMN_DISPLAY_NAME,
        Document.COLUMN_MIME_TYPE,
        Document.COLUMN_LAST_MODIFIED,
        Document.COLUMN_SIZE
    };

    final Uri uri;
    final String name;
    final boolean isDirectory;
    final long lastModified;
    final long size;

    private SafChildren(Uri uri, String name, boolean isDirectory, long lastModified, long size) {
        this.uri = uri;
        this.name = name;
        this.isDirectory = isDirectory;
        this.lastModified = lastModified;
        this.size = size;
    }

    static List<SafChildren> list(Context context, Uri dirUri) {
        String parentId = DocumentsContract.isDocumentUri(context, dirUri)
            ? DocumentsContract.getDocumentId(dirUri)
            : DocumentsContract.getTreeDocumentId(dirUri);
        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(dirUri, parentId);
        try (Cursor cursor = context.getContentResolver().query(childrenUri, PROJECTION, null, null, null)) {
            if (cursor == null) throw new IllegalStateException("Could not list the folder");
            List<SafChildren> children = new ArrayList<>();
            while (cursor.moveToNext()) {
                String name = cursor.getString(1);
                if (name == null) continue;
                children.add(new SafChildren(
                    DocumentsContract.buildDocumentUriUsingTree(dirUri, cursor.getString(0)),
                    name,
                    Document.MIME_TYPE_DIR.equals(cursor.getString(2)),
                    cursor.isNull(3) ? 0 : cursor.getLong(3),
                    cursor.isNull(4) ? 0 : cursor.getLong(4)
                ));
            }
            return children;
        }
    }

    static List<SafChildren> listOrEmpty(Context context, Uri dirUri) {
        try {
            return list(context, dirUri);
        } catch (Exception e) {
            return Collections.emptyList();
        }
    }
}
