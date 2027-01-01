package com.syntaxboybe.terminote;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;

public class ApkUpdateProvider extends ContentProvider {
    public static final String AUTHORITY = "com.syntaxboybe.terminote.apkprovider";
    public static final String UPDATE_FILE_NAME = "terminote-update.apk";
    public static final String APK_MIME = "application/vnd.android.package-archive";

    public static File getUpdateFile(Context context) {
        File dir = new File(context.getCacheDir(), "updates");
        if (!dir.exists()) dir.mkdirs();
        return new File(dir, UPDATE_FILE_NAME);
    }

    public static Uri getUpdateUri() {
        return new Uri.Builder()
                .scheme("content")
                .authority(AUTHORITY)
                .appendPath(UPDATE_FILE_NAME)
                .build();
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    private boolean isValidUri(Uri uri) {
        return uri != null && UPDATE_FILE_NAME.equals(uri.getLastPathSegment());
    }

    @Override
    public String getType(Uri uri) {
        return isValidUri(uri) ? APK_MIME : null;
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        if (!isValidUri(uri) || getContext() == null) return null;
        File file = getUpdateFile(getContext());
        if (!file.exists()) return null;

        String[] cols = projection != null && projection.length > 0
                ? projection
                : new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor cursor = new MatrixCursor(cols, 1);
        Object[] row = new Object[cols.length];
        for (int i = 0; i < cols.length; i++) {
            if (OpenableColumns.DISPLAY_NAME.equals(cols[i])) {
                row[i] = "terminote-android.apk";
            } else if (OpenableColumns.SIZE.equals(cols[i])) {
                row[i] = file.length();
            }
        }
        cursor.addRow(row);
        return cursor;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!isValidUri(uri) || getContext() == null || !"r".equals(mode)) {
            throw new FileNotFoundException("Invalid update APK URI");
        }
        File file = getUpdateFile(getContext());
        if (!file.exists()) {
            throw new FileNotFoundException("Update APK not downloaded");
        }
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        return null;
    }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) {
        return 0;
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
        return 0;
    }
}
