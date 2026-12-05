package com.fason.app.core.network;

public interface Link {
    void emit(String event, String data);

    void emitWithAck(
            String event, String data, java.util.function.Consumer<org.json.JSONObject> ack);

    boolean send(byte[] frame, int length);

    boolean isConnected();
}
