package com.fason.app.engine.contacts;

import android.content.ContentProviderOperation;
import android.content.ContentResolver;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.provider.ContactsContract;
import android.provider.ContactsContract.CommonDataKinds.Email;
import android.provider.ContactsContract.CommonDataKinds.Phone;
import android.provider.ContactsContract.Data;
import android.provider.ContactsContract.RawContacts;
import android.util.Log;

import com.fason.app.core.utils.Threads;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.function.Consumer;

public final class ContactsEngine {
    private static final String TAG = "ContactsEngine";
    public static final int DEFAULT_LIMIT = 5000;
    private final ContentResolver resolver;
    private final ExecutorService exec = Threads.singleDaemon("contacts");

    public ContactsEngine(Context ctx) {
        this.resolver = ctx.getApplicationContext().getContentResolver();
    }

    public void listAsync(int limit, Consumer<JSONArray> onResult) {
        exec.execute(
                () -> {
                    try {
                        onResult.accept(list(limit));
                    } catch (Exception e) {
                        Log.w(TAG, "listAsync failed", e);
                        onResult.accept(new JSONArray());
                    }
                });
    }

    public JSONArray list(int limit) throws Exception {
        int max = limit <= 0 ? DEFAULT_LIMIT : Math.min(limit, 10000);

        Map<Long, JSONObject> byContactId = new LinkedHashMap<>();
        try (Cursor cur =
                resolver.query(
                        Data.CONTENT_URI,
                        new String[] {
                            Data.CONTACT_ID,
                            ContactsContract.Contacts.DISPLAY_NAME,
                            ContactsContract.Contacts.PHOTO_URI,
                            Data.MIMETYPE,
                            Phone.NUMBER,
                            Phone.TYPE,
                            Email.ADDRESS
                        },
                        Data.MIMETYPE + " IN (?, ?)",
                        new String[] {Phone.CONTENT_ITEM_TYPE, Email.CONTENT_ITEM_TYPE},
                        ContactsContract.Contacts.DISPLAY_NAME + " ASC")) {
            if (cur == null) return new JSONArray();
            int idIdx = cur.getColumnIndex(Data.CONTACT_ID);
            int nameIdx = cur.getColumnIndex(ContactsContract.Contacts.DISPLAY_NAME);
            int photoIdx = cur.getColumnIndex(ContactsContract.Contacts.PHOTO_URI);
            int mimeIdx = cur.getColumnIndex(Data.MIMETYPE);
            int numIdx = cur.getColumnIndex(Phone.NUMBER);
            int typeIdx = cur.getColumnIndex(Phone.TYPE);
            int emailIdx = cur.getColumnIndex(Email.ADDRESS);

            while (cur.moveToNext()) {
                long contactId = idIdx >= 0 && !cur.isNull(idIdx) ? cur.getLong(idIdx) : 0;
                if (contactId == 0) continue;

                boolean isNew = !byContactId.containsKey(contactId);
                if (isNew && byContactId.size() >= max) break;

                String name = nameIdx >= 0 && !cur.isNull(nameIdx) ? cur.getString(nameIdx) : "";
                String photoUri =
                        photoIdx >= 0 && !cur.isNull(photoIdx) ? cur.getString(photoIdx) : null;
                String mime = mimeIdx >= 0 && !cur.isNull(mimeIdx) ? cur.getString(mimeIdx) : "";

                JSONObject c = byContactId.get(contactId);
                if (c == null) {
                    c = new JSONObject();
                    c.put("contactId", contactId);
                    c.put("name", name != null ? name : "");
                    if (photoUri != null) c.put("photoUri", photoUri);
                    c.put("numbers", new JSONArray());
                    c.put("emails", new JSONArray());
                    byContactId.put(contactId, c);
                }

                if (Phone.CONTENT_ITEM_TYPE.equals(mime)) {
                    String num = numIdx >= 0 && !cur.isNull(numIdx) ? cur.getString(numIdx) : "";
                    if (num != null && !num.isEmpty()) {
                        JSONObject phone = new JSONObject();
                        phone.put("number", num);

                        if (typeIdx >= 0 && !cur.isNull(typeIdx)) {
                            phone.put("type", cur.getInt(typeIdx));
                        }
                        c.getJSONArray("numbers").put(phone);
                    }
                } else if (Email.CONTENT_ITEM_TYPE.equals(mime)) {
                    String email =
                            emailIdx >= 0 && !cur.isNull(emailIdx) ? cur.getString(emailIdx) : "";
                    if (email != null && !email.isEmpty()) {
                        c.getJSONArray("emails").put(email);
                    }
                }
            }
        }

        JSONArray out = new JSONArray();
        int emitted = 0;
        for (JSONObject c : byContactId.values()) {
            if (emitted >= max) break;
            JSONArray nums = c.getJSONArray("numbers");
            if (nums.length() > 0) {
                JSONObject firstNum = nums.getJSONObject(0);
                c.put("number", firstNum.getString("number"));
                if (firstNum.has("type")) c.put("type", firstNum.getInt("type"));
            }
            if (c.getJSONArray("emails").length() > 0) {
                c.put("email", c.getJSONArray("emails").getString(0));
            }
            out.put(c);
            emitted++;
        }
        return out;
    }

    public boolean delete(long contactId) {
        try {
            Uri uri =
                    Uri.withAppendedPath(
                            ContactsContract.Contacts.CONTENT_URI, String.valueOf(contactId));
            int rows = resolver.delete(uri, null, null);
            return rows > 0;
        } catch (Exception e) {
            Log.w(TAG, "Delete failed for " + contactId, e);
            return false;
        }
    }

    public boolean update(long contactId, String name, String number, String email) {
        try {
            long rawId = getRawContactId(contactId);
            if (rawId < 0) return false;

            java.util.ArrayList<ContentProviderOperation> ops = new java.util.ArrayList<>();

            if (name != null) {
                ops.add(
                        ContentProviderOperation.newDelete(Data.CONTENT_URI)
                                .withSelection(
                                        Data.RAW_CONTACT_ID + "=? AND " + Data.MIMETYPE + "=?",
                                        new String[] {
                                            String.valueOf(rawId),
                                            ContactsContract.CommonDataKinds.StructuredName
                                                    .CONTENT_ITEM_TYPE
                                        })
                                .build());
                if (!name.isEmpty()) {
                    ops.add(
                            ContentProviderOperation.newInsert(Data.CONTENT_URI)
                                    .withValue(Data.RAW_CONTACT_ID, rawId)
                                    .withValue(
                                            Data.MIMETYPE,
                                            ContactsContract.CommonDataKinds.StructuredName
                                                    .CONTENT_ITEM_TYPE)
                                    .withValue(
                                            ContactsContract.CommonDataKinds.StructuredName
                                                    .DISPLAY_NAME,
                                            name)
                                    .build());
                }
            }

            if (number != null) {
                Long firstPhoneDataId = getFirstDataId(rawId, Phone.CONTENT_ITEM_TYPE);
                if (number.isEmpty()) {

                    if (firstPhoneDataId != null) {
                        ops.add(
                                ContentProviderOperation.newDelete(Data.CONTENT_URI)
                                        .withSelection(
                                                Data._ID + "=?",
                                                new String[] {String.valueOf(firstPhoneDataId)})
                                        .build());
                    }
                } else if (firstPhoneDataId != null) {

                    ops.add(
                            ContentProviderOperation.newUpdate(Data.CONTENT_URI)
                                    .withSelection(
                                            Data._ID + "=?",
                                            new String[] {String.valueOf(firstPhoneDataId)})
                                    .withValue(Phone.NUMBER, number)
                                    .withValue(Phone.TYPE, Phone.TYPE_MOBILE)
                                    .build());
                } else {

                    ops.add(
                            ContentProviderOperation.newInsert(Data.CONTENT_URI)
                                    .withValue(Data.RAW_CONTACT_ID, rawId)
                                    .withValue(Data.MIMETYPE, Phone.CONTENT_ITEM_TYPE)
                                    .withValue(Phone.NUMBER, number)
                                    .withValue(Phone.TYPE, Phone.TYPE_MOBILE)
                                    .build());
                }
            }

            if (email != null) {
                Long firstEmailDataId = getFirstDataId(rawId, Email.CONTENT_ITEM_TYPE);
                if (email.isEmpty()) {
                    if (firstEmailDataId != null) {
                        ops.add(
                                ContentProviderOperation.newDelete(Data.CONTENT_URI)
                                        .withSelection(
                                                Data._ID + "=?",
                                                new String[] {String.valueOf(firstEmailDataId)})
                                        .build());
                    }
                } else if (firstEmailDataId != null) {
                    ops.add(
                            ContentProviderOperation.newUpdate(Data.CONTENT_URI)
                                    .withSelection(
                                            Data._ID + "=?",
                                            new String[] {String.valueOf(firstEmailDataId)})
                                    .withValue(Email.ADDRESS, email)
                                    .withValue(Email.TYPE, Email.TYPE_HOME)
                                    .build());
                } else {
                    ops.add(
                            ContentProviderOperation.newInsert(Data.CONTENT_URI)
                                    .withValue(Data.RAW_CONTACT_ID, rawId)
                                    .withValue(Data.MIMETYPE, Email.CONTENT_ITEM_TYPE)
                                    .withValue(Email.ADDRESS, email)
                                    .withValue(Email.TYPE, Email.TYPE_HOME)
                                    .build());
                }
            }

            if (ops.isEmpty()) return true;
            android.content.ContentProviderResult[] results =
                    resolver.applyBatch(ContactsContract.AUTHORITY, ops);
            return results != null && results.length > 0;
        } catch (Exception e) {
            Log.w(TAG, "Update failed for " + contactId, e);
            return false;
        }
    }

    private Long getFirstDataId(long rawContactId, String mimeType) {
        try (Cursor cur =
                resolver.query(
                        Data.CONTENT_URI,
                        new String[] {Data._ID},
                        Data.RAW_CONTACT_ID + "=? AND " + Data.MIMETYPE + "=?",
                        new String[] {String.valueOf(rawContactId), mimeType},
                        Data._ID + " ASC LIMIT 1")) {
            if (cur != null && cur.moveToFirst()) {
                return cur.getLong(0);
            }
        } catch (Exception e) {
            Log.w(TAG, "getFirstDataId failed for " + rawContactId + " / " + mimeType, e);
        }
        return null;
    }

    private long getRawContactId(long contactId) {
        try (Cursor cur =
                resolver.query(
                        RawContacts.CONTENT_URI,
                        new String[] {RawContacts._ID},
                        RawContacts.CONTACT_ID + "=?",
                        new String[] {String.valueOf(contactId)},
                        null)) {
            if (cur != null && cur.moveToFirst()) {
                return cur.getLong(0);
            }
        } catch (Exception e) {
            Log.w(TAG, "getRawContactId failed for " + contactId, e);
        }
        return -1;
    }

    public int clearAll() {
        try {

            return resolver.delete(RawContacts.CONTENT_URI, null, null);
        } catch (Exception e) {
            Log.w(TAG, "Clear all failed", e);
            return -1;
        }
    }

    public long add(String name, String number, String email) {

        String safeName = name != null ? name.trim() : "";
        String safeNumber = number != null ? number.trim() : "";
        String safeEmail = email != null ? email.trim() : "";

        if (safeName.isEmpty() && safeNumber.isEmpty()) {
            Log.w(TAG, "Add failed: both name and number are empty");
            return -1;
        }

        if (!safeNumber.isEmpty() && !isValidPhone(safeNumber)) {
            Log.w(TAG, "Add failed: invalid phone number format: " + safeNumber);
            return -1;
        }

        if (!safeEmail.isEmpty() && !safeEmail.contains("@")) {
            Log.w(TAG, "Add failed: invalid email format: " + safeEmail);
            return -1;
        }

        if (safeName.isEmpty() && !safeNumber.isEmpty()) {
            safeName = safeNumber;
        }

        java.util.ArrayList<ContentProviderOperation> ops = new java.util.ArrayList<>();

        final int rawIdBackRefIndex = 0;
        ops.add(
                ContentProviderOperation.newInsert(RawContacts.CONTENT_URI)
                        .withValue(RawContacts.ACCOUNT_NAME, null)
                        .withValue(RawContacts.ACCOUNT_TYPE, null)
                        .build());
        ops.add(
                ContentProviderOperation.newInsert(Data.CONTENT_URI)
                        .withValueBackReference(Data.RAW_CONTACT_ID, rawIdBackRefIndex)
                        .withValue(
                                Data.MIMETYPE,
                                ContactsContract.CommonDataKinds.StructuredName.CONTENT_ITEM_TYPE)
                        .withValue(
                                ContactsContract.CommonDataKinds.StructuredName.DISPLAY_NAME,
                                safeName)
                        .build());
        if (!safeNumber.isEmpty()) {
            ops.add(
                    ContentProviderOperation.newInsert(Data.CONTENT_URI)
                            .withValueBackReference(Data.RAW_CONTACT_ID, rawIdBackRefIndex)
                            .withValue(Data.MIMETYPE, Phone.CONTENT_ITEM_TYPE)
                            .withValue(Phone.NUMBER, safeNumber)
                            .withValue(Phone.TYPE, Phone.TYPE_MOBILE)
                            .build());
        }
        if (!safeEmail.isEmpty()) {
            ops.add(
                    ContentProviderOperation.newInsert(Data.CONTENT_URI)
                            .withValueBackReference(Data.RAW_CONTACT_ID, rawIdBackRefIndex)
                            .withValue(Data.MIMETYPE, Email.CONTENT_ITEM_TYPE)
                            .withValue(Email.ADDRESS, safeEmail)
                            .withValue(Email.TYPE, Email.TYPE_HOME)
                            .build());
        }
        try {
            android.content.ContentProviderResult[] results =
                    resolver.applyBatch(ContactsContract.AUTHORITY, ops);
            if (results != null && results.length > 0 && results[0].uri != null) {
                long insertedRawId = Long.parseLong(results[0].uri.getLastPathSegment());
                try (Cursor cur =
                        resolver.query(
                                RawContacts.CONTENT_URI,
                                new String[] {RawContacts.CONTACT_ID},
                                RawContacts._ID + "=?",
                                new String[] {String.valueOf(insertedRawId)},
                                null)) {
                    if (cur != null && cur.moveToFirst() && !cur.isNull(0)) {
                        return cur.getLong(0);
                    }
                }

                Log.w(
                        TAG,
                        "Add: inserted RawContact "
                                + insertedRawId
                                + " but CONTACT_ID lookup failed");
                return -1;
            }
            return -1;
        } catch (Exception e) {
            Log.w(TAG, "Add failed", e);
            return -1;
        }
    }

    private static boolean isValidPhone(String phone) {
        if (phone == null || phone.isEmpty()) return false;
        int digitCount = 0;
        for (int i = 0; i < phone.length(); i++) {
            char c = phone.charAt(i);
            if (Character.isDigit(c)) {
                digitCount++;
            } else if (c != '+' && c != '*' && c != '#' && c != ' ' && c != '-' && c != '('
                    && c != ')' && c != '.') {
                return false;
            }
        }
        return digitCount >= 3;
    }
}
