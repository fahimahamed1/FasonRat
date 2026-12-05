package com.fason.app.engine.contacts;

import android.content.Context;
import android.database.ContentObserver;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.provider.ContactsContract;
import android.util.Log;

import com.fason.app.core.network.SocketClient;
import com.fason.app.core.utils.Threads;

import org.json.JSONObject;

import java.util.concurrent.ExecutorService;

public final class ContactsObserver extends ContentObserver {
    private static final String TAG = "ContactsObserver";
    private static volatile ContactsObserver instance;
    private final Context ctx;
    private final ExecutorService worker;
    private volatile long lastMaxContactId = -1;
    private volatile boolean registered = false;

    private ContactsObserver(Context ctx) {
        super(new Handler(Looper.getMainLooper()));
        this.ctx = ctx.getApplicationContext();
        this.worker = Threads.singleDaemon("contacts-observer");
    }

    public static synchronized ContactsObserver get(Context ctx) {
        if (instance == null) {
            instance = new ContactsObserver(ctx);
        }
        return instance;
    }

    public synchronized void start() {
        if (registered) return;
        try {
            lastMaxContactId = queryMaxContactId();
            ctx.getContentResolver()
                    .registerContentObserver(ContactsContract.Contacts.CONTENT_URI, true, this);
            registered = true;
            Log.i(TAG, "Started observing contacts (lastMaxContactId=" + lastMaxContactId + ")");
        } catch (Exception e) {
            Log.w(TAG, "Failed to register contacts observer", e);
        }
    }

    public synchronized void stop() {
        if (!registered) return;
        try {
            ctx.getContentResolver().unregisterContentObserver(this);
        } catch (Exception ignored) {
        }
        registered = false;
        Log.i(TAG, "Stopped observing contacts");
    }

    @Override
    public void onChange(boolean selfChange) {
        onChange(selfChange, null);
    }

    @Override
    public void onChange(boolean selfChange, Uri uri) {
        if (selfChange) return;
        worker.execute(this::checkForNewContacts);
    }

    private void checkForNewContacts() {
        try {
            long currentMax = queryMaxContactId();
            if (currentMax <= lastMaxContactId) return;

            android.database.Cursor cur =
                    ctx.getContentResolver()
                            .query(
                                    ContactsContract.Contacts.CONTENT_URI,
                                    new String[] {
                                        ContactsContract.Contacts._ID,
                                        ContactsContract.Contacts.DISPLAY_NAME,
                                        ContactsContract.Contacts.PHOTO_URI
                                    },
                                    ContactsContract.Contacts._ID + " > ?",
                                    new String[] {String.valueOf(lastMaxContactId)},
                                    ContactsContract.Contacts._ID + " ASC");
            if (cur == null) return;
            try {
                while (cur.moveToNext()) {
                    long id = cur.getLong(0);
                    if (id > lastMaxContactId) lastMaxContactId = id;
                    JSONObject payload = new JSONObject();
                    payload.put("contactId", id);
                    payload.put("name", cur.getString(1) != null ? cur.getString(1) : "");
                    String photoUri = cur.getString(2);
                    if (photoUri != null) payload.put("photoUri", photoUri);
                    SocketClient.emit("contacts", "new", payload);
                }
            } finally {
                cur.close();
            }
        } catch (Exception e) {
            Log.w(TAG, "checkForNewContacts failed", e);
        }
    }

    private long queryMaxContactId() {
        long max = -1;
        try (android.database.Cursor cur =
                ctx.getContentResolver()
                        .query(
                                ContactsContract.Contacts.CONTENT_URI,
                                new String[] {"MAX(" + ContactsContract.Contacts._ID + ")"},
                                null,
                                null,
                                null)) {
            if (cur != null && cur.moveToFirst() && !cur.isNull(0)) {
                max = cur.getLong(0);
            }
        } catch (Exception e) {
            Log.w(TAG, "queryMaxContactId failed", e);
        }
        return max;
    }
}
