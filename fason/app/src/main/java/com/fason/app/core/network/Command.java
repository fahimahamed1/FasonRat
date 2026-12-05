package com.fason.app.core.network;

public interface Command {
    String type();

    void handle(Envelope request, Link link) throws Exception;
}
