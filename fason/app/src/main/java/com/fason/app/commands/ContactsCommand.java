package com.fason.app.commands;

import android.Manifest;

import com.fason.app.core.network.Command;
import com.fason.app.core.network.Envelope;
import com.fason.app.core.network.Link;
import com.fason.app.core.network.Replies;
import com.fason.app.engine.Engines;

import org.json.JSONObject;

public final class ContactsCommand implements Command {
    @Override
    public String type() {
        return "contacts";
    }

    @Override
    public void handle(Envelope req, Link link) throws Exception {
        switch (req.action) {
            case "list" -> list(req, link);
            case "delete" -> delete(req, link);
            case "update" -> update(req, link);
            case "clear" -> clear(req, link);
            case "add" -> add(req, link);
            default -> Replies.bad(link, req, "Unknown action: " + req.action);
        }
    }

    private void list(Envelope req, Link link) throws Exception {
        if (Replies.denied(link, req, Manifest.permission.READ_CONTACTS)) return;
        int limit = req.data.optInt("limit", 0);
        Engines.get()
                .contacts()
                .listAsync(
                        limit,
                        contacts -> {
                            if (!link.isConnected()) return;
                            JSONObject data = new JSONObject();
                            try {
                                data.put("contacts", contacts);
                                data.put("total", contacts.length());
                                Replies.ok(link, req, data);
                            } catch (Exception ignored) {
                            }
                        });
    }

    private void delete(Envelope req, Link link) throws Exception {
        if (Replies.denied(link, req, Manifest.permission.WRITE_CONTACTS)) return;
        long contactId = req.data.optLong("contactId", -1);
        if (contactId < 0) {
            Replies.bad(link, req, "contactId is required");
            return;
        }
        boolean ok = Engines.get().contacts().delete(contactId);
        JSONObject data = new JSONObject();
        data.put("contactId", contactId);
        data.put("deleted", ok);
        if (ok) {
            Replies.ok(link, req, data);
        } else {
            Replies.bad(link, req, "Failed to delete contact");
        }
    }

    private void update(Envelope req, Link link) throws Exception {
        if (Replies.denied(link, req, Manifest.permission.WRITE_CONTACTS)) return;
        long contactId = req.data.optLong("contactId", -1);
        if (contactId < 0) {
            Replies.bad(link, req, "contactId is required");
            return;
        }

        String name =
                req.data.has("name") && !req.data.isNull("name")
                        ? req.data.optString("name", "")
                        : null;
        String number =
                req.data.has("number") && !req.data.isNull("number")
                        ? req.data.optString("number", "")
                        : null;
        String email =
                req.data.has("email") && !req.data.isNull("email")
                        ? req.data.optString("email", "")
                        : null;

        if (name == null && number == null && email == null) {
            Replies.bad(link, req, "Name, number or email required");
            return;
        }
        boolean ok = Engines.get().contacts().update(contactId, name, number, email);
        JSONObject data = new JSONObject();
        data.put("contactId", contactId);
        data.put("updated", ok);
        if (name != null) data.put("name", name);
        if (number != null) data.put("number", number);
        if (email != null) data.put("email", email);
        if (ok) {
            Replies.ok(link, req, data);
        } else {
            Replies.bad(link, req, "Failed to update contact");
        }
    }

    private void clear(Envelope req, Link link) throws Exception {
        if (Replies.denied(link, req, Manifest.permission.WRITE_CONTACTS)) return;
        int rows = Engines.get().contacts().clearAll();
        JSONObject data = new JSONObject();
        data.put("cleared", rows >= 0);
        if (rows >= 0) data.put("deletedCount", rows);
        if (rows >= 0) {
            Replies.ok(link, req, data);
        } else {
            Replies.bad(link, req, "Failed to clear contacts");
        }
    }

    private void add(Envelope req, Link link) throws Exception {
        if (Replies.denied(link, req, Manifest.permission.WRITE_CONTACTS)) return;
        String name = req.data.optString("name", "");
        String number = req.data.optString("number", "");
        String email = req.data.optString("email", "");
        if (name.isEmpty() && number.isEmpty()) {
            Replies.bad(link, req, "name or number is required");
            return;
        }

        if (!number.isEmpty() && !isValidPhone(number)) {
            Replies.bad(link, req, "Invalid phone number format: " + number);
            return;
        }
        if (!email.isEmpty() && !email.contains("@")) {
            Replies.bad(link, req, "Invalid email format: " + email);
            return;
        }
        long id = Engines.get().contacts().add(name, number, email);
        JSONObject data = new JSONObject();
        if (id >= 0) {
            data.put("contactId", id);
            data.put("added", true);

            String storedName = name.isEmpty() ? number : name;
            data.put("name", storedName);
            data.put("number", number);
            if (!email.isEmpty()) data.put("email", email);
            Replies.ok(link, req, data);
        } else {
            Replies.bad(link, req, "Add contact failed (invalid or rejected)");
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
