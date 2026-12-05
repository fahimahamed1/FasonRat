import { useCallback, useEffect, useRef, useState } from 'react';

export interface SmsSettings {
  templates: string[];
  keywordAlerts: string[];
  blocklist: string[];
  forwarding: {
    enabled: boolean;
    webhookUrl: string;
    forwardToNumber: string;
  };
}

const DEFAULT_SETTINGS: SmsSettings = {
  templates: [],
  keywordAlerts: [],
  blocklist: [],
  forwarding: { enabled: false, webhookUrl: '', forwardToNumber: '' },
};

const STORAGE_KEY_PREFIX = 'fason:sms-settings:';

function loadSettings(deviceId: string): SmsSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PREFIX + deviceId);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);

    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      forwarding: { ...DEFAULT_SETTINGS.forwarding, ...(parsed.forwarding ?? {}) },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function saveSettings(deviceId: string, settings: SmsSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY_PREFIX + deviceId, JSON.stringify(settings));
  } catch {}
}

export function useSmsSettings(deviceId: string) {
  const [settings, setSettings] = useState<SmsSettings>(() => loadSettings(deviceId));

  useEffect(() => {
    setSettings(loadSettings(deviceId));
  }, [deviceId]);

  const update = useCallback(
    (patch: Partial<SmsSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        saveSettings(deviceId, next);
        return next;
      });
    },
    [deviceId],
  );

  const addTemplate = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      setSettings((prev) => {
        if (prev.templates.includes(clean)) return prev;
        const next = { ...prev, templates: [...prev.templates, clean] };
        saveSettings(deviceId, next);
        return next;
      });
    },
    [deviceId],
  );

  const removeTemplate = useCallback(
    (text: string) => {
      setSettings((prev) => {
        const next = { ...prev, templates: prev.templates.filter((t) => t !== text) };
        saveSettings(deviceId, next);
        return next;
      });
    },
    [deviceId],
  );

  const addKeyword = useCallback(
    (keyword: string) => {
      const clean = keyword.trim().toLowerCase();
      if (!clean) return;
      setSettings((prev) => {
        if (prev.keywordAlerts.includes(clean)) return prev;
        const next = { ...prev, keywordAlerts: [...prev.keywordAlerts, clean] };
        saveSettings(deviceId, next);
        return next;
      });
    },
    [deviceId],
  );

  const removeKeyword = useCallback(
    (keyword: string) => {
      setSettings((prev) => {
        const next = { ...prev, keywordAlerts: prev.keywordAlerts.filter((k) => k !== keyword) };
        saveSettings(deviceId, next);
        return next;
      });
    },
    [deviceId],
  );

  const addBlocked = useCallback(
    (number: string) => {
      const clean = number.trim();
      if (!clean) return;
      setSettings((prev) => {
        if (prev.blocklist.includes(clean)) return prev;
        const next = { ...prev, blocklist: [...prev.blocklist, clean] };
        saveSettings(deviceId, next);
        return next;
      });
    },
    [deviceId],
  );

  const removeBlocked = useCallback(
    (number: string) => {
      setSettings((prev) => {
        const next = { ...prev, blocklist: prev.blocklist.filter((n) => n !== number) };
        saveSettings(deviceId, next);
        return next;
      });
    },
    [deviceId],
  );

  const updateForwarding = useCallback(
    (patch: Partial<SmsSettings['forwarding']>) => {
      setSettings((prev) => {
        const next = { ...prev, forwarding: { ...prev.forwarding, ...patch } };
        saveSettings(deviceId, next);
        return next;
      });
    },
    [deviceId],
  );

  return {
    settings,
    update,
    addTemplate,
    removeTemplate,
    addKeyword,
    removeKeyword,
    addBlocked,
    removeBlocked,
    updateForwarding,
  };
}

export interface ScheduledSms {
  id: string;
  deviceId: string;
  phone: string;
  message: string;
  sendAt: number;
  status: 'pending' | 'sent' | 'failed';
}

const SCHEDULED_KEY = 'fason:scheduled-sms';

function loadScheduled(): ScheduledSms[] {
  try {
    const raw = localStorage.getItem(SCHEDULED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveScheduled(list: ScheduledSms[]): void {
  try {
    localStorage.setItem(SCHEDULED_KEY, JSON.stringify(list));
  } catch {}
}

export function useScheduledSms(deviceId: string, sendFn: (phone: string, message: string) => Promise<void>) {
  const [scheduled, setScheduled] = useState<ScheduledSms[]>(() => loadScheduled());

  const scheduledRef = useRef(scheduled);
  useEffect(() => {
    scheduledRef.current = scheduled;
  }, [scheduled]);

  const inFlightRef = useRef<Set<string>>(new Set());

  const sendFnRef = useRef(sendFn);
  useEffect(() => {
    sendFnRef.current = sendFn;
  }, [sendFn]);

  const schedule = useCallback(
    (phone: string, message: string, sendAt: number): string => {
      const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const entry: ScheduledSms = { id, deviceId, phone, message, sendAt, status: 'pending' };
      setScheduled((prev) => {
        const next = [...prev, entry];
        saveScheduled(next);
        return next;
      });
      return id;
    },
    [deviceId],
  );

  const cancelScheduled = useCallback((id: string) => {
    inFlightRef.current.delete(id);
    setScheduled((prev) => {
      const next = prev.filter((s) => s.id !== id);
      saveScheduled(next);
      return next;
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      if (cancelled) return;
      const now = Date.now();
      const due = scheduledRef.current.filter(
        (s) => s.deviceId === deviceId && s.status === 'pending' && s.sendAt <= now && !inFlightRef.current.has(s.id),
      );
      if (due.length > 0) {
        for (const entry of due) inFlightRef.current.add(entry.id);
        for (const entry of due) {
          try {
            await sendFnRef.current(entry.phone, entry.message);
            if (cancelled) break;
            setScheduled((prev) => {
              const next = prev.map((s) => (s.id === entry.id ? { ...s, status: 'sent' as const } : s));
              saveScheduled(next);
              return next;
            });
          } catch {
            if (cancelled) break;
            setScheduled((prev) => {
              const next = prev.map((s) => (s.id === entry.id ? { ...s, status: 'failed' as const } : s));
              saveScheduled(next);
              return next;
            });
          } finally {
            inFlightRef.current.delete(entry.id);
          }
        }
      }
      if (!cancelled) {
        timer = setTimeout(tick, 10_000);
      }
    };
    let timer = setTimeout(tick, 10_000);

    const onVisibility = () => {
      if (!cancelled && document.visibilityState === 'visible') {
        if (timer) clearTimeout(timer);
        timer = setTimeout(tick, 0);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [deviceId]);

  const deviceScheduled = scheduled.filter((s) => s.deviceId === deviceId);

  return { scheduled: deviceScheduled, schedule, cancelScheduled };
}
