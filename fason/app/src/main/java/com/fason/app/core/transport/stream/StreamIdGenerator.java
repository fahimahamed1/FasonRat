package com.fason.app.core.transport.stream;

import java.security.SecureRandom;
import java.util.concurrent.atomic.AtomicInteger;

public final class StreamIdGenerator {
    private final AtomicInteger counter = new AtomicInteger();
    private final int base;

    private StreamIdGenerator() {
        this.base = new SecureRandom().nextInt(0x7ffffff0) + 1;
    }

    private static volatile StreamIdGenerator instance;

    public static StreamIdGenerator get() {
        StreamIdGenerator c = instance;
        if (c == null) {
            synchronized (StreamIdGenerator.class) {
                if (instance == null) {
                    instance = new StreamIdGenerator();
                }
                c = instance;
            }
        }
        return c;
    }

    public int nextStreamId() {
        int id = (base + counter.getAndIncrement()) & 0x7fffffff;
        return id == 0 ? 1 : id;
    }
}
