package com.fason.app.engine;

public interface ServicePort {
    void requestFgsType(int type);

    void releaseFgsType(int type);

    void requestScreenCapture();

    static void fgsRequest(int type) {
        Engines engines = Engines.get();
        ServicePort port = engines != null ? engines.service() : null;
        if (port != null) port.requestFgsType(type);
    }

    static void fgsRelease(int type) {
        Engines engines = Engines.get();
        ServicePort port = engines != null ? engines.service() : null;
        if (port != null) port.releaseFgsType(type);
    }
}
