package com.fason.app.engine.camera;

import androidx.lifecycle.Lifecycle;
import androidx.lifecycle.LifecycleOwner;
import androidx.lifecycle.LifecycleRegistry;

public final class DummyLifecycleOwner implements LifecycleOwner {
    private static volatile DummyLifecycleOwner instance;
    private final LifecycleRegistry registry;

    private DummyLifecycleOwner() {
        registry = new LifecycleRegistry(this);
        registry.handleLifecycleEvent(Lifecycle.Event.ON_CREATE);
        registry.handleLifecycleEvent(Lifecycle.Event.ON_START);
        registry.handleLifecycleEvent(Lifecycle.Event.ON_RESUME);
    }

    public static synchronized DummyLifecycleOwner get() {
        if (instance == null) instance = new DummyLifecycleOwner();
        return instance;
    }

    @Override
    public Lifecycle getLifecycle() {
        return registry;
    }
}
