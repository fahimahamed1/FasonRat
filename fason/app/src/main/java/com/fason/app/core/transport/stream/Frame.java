package com.fason.app.core.transport.stream;

import java.nio.ByteBuffer;
import java.util.zip.CRC32;

public final class Frame {
    public static final int HEADER_LEN = 32;

    public static final int FLAG_DATA = 0x01;
    public static final int FLAG_END = 0x04;
    public static final int FLAG_KEYFRAME = 0x08;
    public static final int FLAG_CONFIG = 0x10;
    public static final int FLAG_DISCONTINUITY = 0x20;

    private static final int MAGIC = 0xF5A0;
    private static final int VERSION = 3;

    private Frame() {}

    public static byte[] encodeV3(
            int streamId, int seq, long ptsUs, int generation, int flags, byte[] payload) {
        return encodeV3(
                streamId,
                seq,
                ptsUs,
                generation,
                flags,
                payload,
                0,
                payload == null ? 0 : payload.length);
    }

    public static byte[] encodeV3(
            int streamId,
            int seq,
            long ptsUs,
            int generation,
            int flags,
            byte[] payload,
            int offset,
            int length) {
        int len = payload == null ? 0 : Math.max(0, length);
        byte[] out = new byte[HEADER_LEN + len];
        ByteBuffer buf = ByteBuffer.wrap(out);
        buf.putShort((short) MAGIC);
        buf.put((byte) VERSION);
        buf.put((byte) flags);
        buf.putInt(streamId);
        buf.putInt(seq);
        buf.putLong(ptsUs);
        buf.putInt(generation);
        buf.putInt(len);
        buf.putInt((int) crc32(payload, offset, len));
        if (len > 0) System.arraycopy(payload, offset, out, HEADER_LEN, len);
        return out;
    }

    private static long crc32(byte[] data, int offset, int length) {
        CRC32 crc = new CRC32();
        if (data != null && length > 0) crc.update(data, offset, length);
        return crc.getValue();
    }
}
