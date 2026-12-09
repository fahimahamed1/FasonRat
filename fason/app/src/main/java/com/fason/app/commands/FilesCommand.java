package com.fason.app.commands;

import com.fason.app.core.network.Command;
import com.fason.app.core.network.Envelope;
import com.fason.app.core.network.Link;
import com.fason.app.core.network.Replies;
import com.fason.app.engine.Engines;
import com.fason.app.engine.files.FileCrypto;
import com.fason.app.engine.files.FileTransfer;

import org.json.JSONObject;

public final class FilesCommand implements Command {
    @Override
    public String type() {
        return "files";
    }

    @Override
    public void handle(Envelope req, Link link) throws Exception {
        if (Replies.storageDenied(link, req)) return;
        switch (req.action) {
            case "list" -> list(req, link);
            case "download" -> download(req, link);
            case "upload" -> upload(req, link);
            case "write" -> write(req, link);
            case "read" -> read(req, link);
            case "delete" -> delete(req, link);
            case "rename" -> rename(req, link);
            case "mkdir" -> mkdir(req, link);
            case "info" -> info(req, link);
            case "copy" -> copy(req, link);
            case "move" -> move(req, link);
            case "search" -> search(req, link);
            case "thumbnail" -> thumbnail(req, link);
            case "encrypt" -> encrypt(req, link);
            case "decrypt" -> decrypt(req, link);
            default -> Replies.bad(link, req, "Unknown action: " + req.action);
        }
    }

    private void list(Envelope req, Link link) throws Exception {
        String path = req.data.optString("path", "");
        boolean showHidden = req.data.optBoolean("showHidden", false);
        Replies.ok(link, req, Engines.get().files().list(path, showHidden));
    }

    private void download(Envelope req, Link link) throws Exception {
        String path = req.data.optString("path", "");
        if (path.isEmpty()) {
            Replies.bad(link, req, "path is required");
            return;
        }
        FileTransfer.download(path, req, link);
    }

    private void upload(Envelope req, Link link) throws Exception {
        String path = req.data.optString("path", "");
        String name = req.data.optString("name", "");
        long size = req.data.optLong("size", -1);
        String fileUrl = req.data.optString("fileUrl", "");
        if (path.isEmpty() || size < 0 || fileUrl.isEmpty()) {
            Replies.bad(link, req, "path, size and fileUrl are required");
            return;
        }
        try {
            Replies.ok(link, req, FileTransfer.upload(path, name, size, fileUrl));
        } catch (java.io.IOException e) {
            Replies.bad(link, req, "Cannot open target: " + e.getMessage());
        }
    }

    private void write(Envelope req, Link link) throws Exception {
        String path = req.data.optString("path", "");
        String name = req.data.optString("name", "file");
        String text = req.data.optString("text", "");
        if (path.isEmpty() || text.isEmpty()) {
            Replies.bad(
                    link, req, "path and text are required; for binary content use files.upload");
            return;
        }
        Replies.ok(link, req, Engines.get().files().write(path, name, text));
    }

    private void read(Envelope req, Link link) throws Exception {
        String path = req.data.optString("path", "");
        int maxBytes = req.data.optInt("maxBytes", 262144);
        if (path.isEmpty()) {
            Replies.bad(link, req, "path is required");
            return;
        }
        Replies.ok(link, req, Engines.get().files().read(path, maxBytes));
    }

    private void delete(Envelope req, Link link) throws Exception {
        String path = req.data.optString("path", "");
        if (path.isEmpty()) {
            Replies.bad(link, req, "path is required");
            return;
        }
        Engines.get().files().delete(path);
        JSONObject data = new JSONObject();
        data.put("path", path);
        data.put("deleted", true);
        Replies.ok(link, req, data);
    }

    private void rename(Envelope req, Link link) throws Exception {
        String path = req.data.optString("path", "");
        String newName = req.data.optString("newName", "");
        if (path.isEmpty() || newName.isEmpty()) {
            Replies.bad(link, req, "path and newName are required");
            return;
        }
        Engines.get().files().rename(path, newName);
        JSONObject data = new JSONObject();
        data.put("path", path);
        data.put("newName", newName);
        Replies.ok(link, req, data);
    }

    private void mkdir(Envelope req, Link link) throws Exception {
        String path = req.data.optString("path", "");
        if (path.isEmpty()) {
            Replies.bad(link, req, "path is required");
            return;
        }
        Replies.ok(link, req, Engines.get().files().mkdir(path));
    }

    private void info(Envelope req, Link link) throws Exception {
        String path = req.data.optString("path", "");
        if (path.isEmpty()) {
            Replies.bad(link, req, "path is required");
            return;
        }
        Replies.ok(link, req, Engines.get().files().info(path));
    }

    private void copy(Envelope req, Link link) throws Exception {
        String src = req.data.optString("src", "");
        String dst = req.data.optString("dst", "");
        if (src.isEmpty() || dst.isEmpty()) {
            Replies.bad(link, req, "src and dst are required");
            return;
        }
        Replies.ok(link, req, Engines.get().files().copy(src, dst));
    }

    private void move(Envelope req, Link link) throws Exception {
        String src = req.data.optString("src", "");
        String dst = req.data.optString("dst", "");
        if (src.isEmpty() || dst.isEmpty()) {
            Replies.bad(link, req, "src and dst are required");
            return;
        }
        Replies.ok(link, req, Engines.get().files().move(src, dst));
    }

    private void search(Envelope req, Link link) {
        String path = req.data.optString("path", "");
        String query = req.data.optString("query", "");
        boolean showHidden = req.data.optBoolean("showHidden", false);
        if (query.isEmpty()) {
            Replies.bad(link, req, "query is required");
            return;
        }
        Engines.get()
                .files()
                .search(
                        path,
                        query,
                        showHidden,
                        new com.fason.app.engine.files.FilesEngine.SearchCallback() {
                            @Override
                            public void onResult(org.json.JSONObject data) {
                                try {
                                    Replies.ok(link, req, data);
                                } catch (Exception ignored) {
                                }
                            }

                            @Override
                            public void onError(String message) {
                                Replies.bad(link, req, message);
                            }
                        });
    }

    private void thumbnail(Envelope req, Link link) throws Exception {
        String path = req.data.optString("path", "");
        if (path.isEmpty()) {
            Replies.bad(link, req, "path is required");
            return;
        }
        FileTransfer.thumbnail(path, req, link);
    }

    private void encrypt(Envelope req, Link link) throws Exception {
        String path = req.data.optString("path", "");
        String password = req.data.optString("password", "");
        if (path.isEmpty() || password.isEmpty()) {
            Replies.bad(link, req, "path and password are required");
            return;
        }
        FileCrypto.encryptAsync(path, password, req, link);
    }

    private void decrypt(Envelope req, Link link) throws Exception {
        String path = req.data.optString("path", "");
        String password = req.data.optString("password", "");
        if (path.isEmpty() || password.isEmpty()) {
            Replies.bad(link, req, "path and password are required");
            return;
        }
        FileCrypto.decryptAsync(path, password, req, link);
    }
}
