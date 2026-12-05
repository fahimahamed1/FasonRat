package com.fason.app.engine.files;

import java.io.File;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;

public final class FileTree {
    public static final int MAX_FILES = 5000;

    private FileTree() {}

    public static List<File> collectReadableFiles(File root, int maxFiles) {
        List<File> out = new ArrayList<>();
        if (root == null) return out;
        ArrayDeque<File> pending = new ArrayDeque<>();
        pending.add(root);
        while (!pending.isEmpty() && out.size() < maxFiles) {
            File current = pending.pollFirst();
            File[] children = current.listFiles();
            if (children == null) continue;
            for (File child : children) {
                if (out.size() >= maxFiles) break;
                if (child.isDirectory()) {
                    pending.addLast(child);
                } else if (child.isFile() && child.canRead()) {
                    out.add(child);
                }
            }
        }
        return out;
    }
}
