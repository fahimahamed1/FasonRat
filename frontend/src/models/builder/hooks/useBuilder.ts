import { useCallback, useEffect, useRef, useState } from 'react';
import { builderApi } from '../api';
import {
  APP_NAME_PATTERN,
  CAPABILITY_KEYS,
  DEFAULT_SIGNING_OPTIONS,
  DEFAULT_CAPABILITIES,
  MAX_APP_NAME_LENGTH,
  MAX_ICON_SIZE,
  URL_PATTERN,
  type BuildProgress,
  type CapabilityToggles,
  type FieldErrors,
  type ServerUrlInfo,
  type SigningOptions,
} from '../types';

const BUILD_WATCHDOG_MS = 5.5 * 60 * 1000;
const POLL_INTERVAL_MS = 1200;
const POST_COMPLETE_TTL_MS = 60_000;

interface AxiosLikeError {
  response?: {
    status?: number;
    data?: unknown;
  };
  message?: string;
}

async function extractApiErrorMessage(err: unknown, fallback: string): Promise<string> {
  const axErr = err as AxiosLikeError;
  const data = axErr?.response?.data;

  if (data instanceof Blob) {
    try {
      const text = await data.text();
      try {
        const parsed = JSON.parse(text) as { error?: string; message?: string };
        if (parsed.error) return parsed.error;
        if (parsed.message) return parsed.message;
      } catch {
        if (text) return text;
      }
    } catch {}
  } else if (data && typeof data === 'object') {
    const obj = data as { error?: string; message?: string };
    if (obj.error) return obj.error;
    if (obj.message) return obj.message;
  }

  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function detectFallbackServerUrl(): string {
  const host = window.location.hostname;
  if (host && host !== 'localhost' && host !== '127.0.0.1') {
    return window.location.origin;
  }

  return `http://127.0.0.1:32766`;
}

function validateForm(form: {
  serverUrl: string;
  homePageUrl: string;
  appName: string;
  signing: SigningOptions;
}): FieldErrors {
  const errors: FieldErrors = {};
  if (!form.serverUrl.trim()) errors.serverUrl = 'Required';
  else if (!URL_PATTERN.test(form.serverUrl.trim())) errors.serverUrl = 'Must start with http:// or https://';

  if (!form.homePageUrl.trim()) errors.homePageUrl = 'Required';
  else if (!URL_PATTERN.test(form.homePageUrl.trim())) errors.homePageUrl = 'Must start with http:// or https://';

  const trimmedName = form.appName.trim();
  if (!trimmedName) errors.appName = 'Required';
  else if (trimmedName.length > MAX_APP_NAME_LENGTH) errors.appName = `Max ${MAX_APP_NAME_LENGTH}`;
  else if (!APP_NAME_PATTERN.test(trimmedName)) errors.appName = 'Only letters, numbers, spaces, dots and dashes';

  return errors;
}

export interface UseBuilderReturn {
  serverUrlInfo: ServerUrlInfo | null;
  detecting: boolean;

  form: {
    serverUrl: string;
    homePageUrl: string;
    appName: string;
    iconFile: File | null;
    signing: SigningOptions;
    capabilities: CapabilityToggles;
  };
  setServerUrl: (v: string) => void;
  setHomePageUrl: (v: string) => void;
  setAppName: (v: string) => void;
  setIconFile: (f: File | null) => void;
  setSigning: (s: SigningOptions) => void;
  setCapabilities: (c: CapabilityToggles) => void;

  fieldErrors: FieldErrors;
  globalError: string | null;
  clearGlobalError: () => void;

  building: boolean;
  progress: BuildProgress | null;
  startBuild: () => Promise<void>;
  resetBuild: () => void;

  downloadInProgress: boolean;
  downloadApk: () => Promise<void>;
}

export function useBuilder(): UseBuilderReturn {
  const [serverUrlInfo, setServerUrlInfo] = useState<ServerUrlInfo | null>(null);
  const [detecting, setDetecting] = useState(true);

  const [serverUrl, setServerUrl] = useState('');
  const [homePageUrl, setHomePageUrl] = useState('https://google.com');
  const [appName, setAppName] = useState('Fason');
  const [iconFile, setIconFile] = useState<File | null>(null);
  const [signing, setSigning] = useState<SigningOptions>(DEFAULT_SIGNING_OPTIONS);
  const [capabilities, setCapabilities] = useState<CapabilityToggles>(DEFAULT_CAPABILITIES);

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [globalError, setGlobalError] = useState<string | null>(null);

  const [building, setBuilding] = useState(false);
  const [progress, setProgress] = useState<BuildProgress | null>(null);

  const [downloadInProgress, setDownloadInProgress] = useState(false);

  const FORM_STORAGE_KEY = 'fason:builder-form';
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(FORM_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        serverUrl?: string;
        homePageUrl?: string;
        appName?: string;
        signing?: SigningOptions;
        capabilities?: CapabilityToggles;
      };
      if (typeof saved.serverUrl === 'string' && saved.serverUrl) setServerUrl(saved.serverUrl);
      if (typeof saved.homePageUrl === 'string' && saved.homePageUrl) setHomePageUrl(saved.homePageUrl);
      if (typeof saved.appName === 'string' && saved.appName) setAppName(saved.appName);
      if (saved.signing) setSigning(saved.signing);
      if (saved.capabilities) {
        setCapabilities((prev) => {
          const next = { ...prev };
          for (const key of CAPABILITY_KEYS) {
            if (typeof saved.capabilities?.[key] === 'boolean') next[key] = saved.capabilities[key];
          }
          return next;
        });
      }
    } catch {}
  }, []);
  useEffect(() => {
    try {
      sessionStorage.setItem(
        FORM_STORAGE_KEY,
        JSON.stringify({
          serverUrl,
          homePageUrl,
          appName,
          signing,
          capabilities,
        }),
      );
    } catch {}
  }, [serverUrl, homePageUrl, appName, signing, capabilities]);

  const watchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const postCompleteRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const buildAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let cancelled = false;
    setDetecting(true);
    builderApi
      .getServerUrl()
      .then((res) => {
        if (cancelled) return;
        const data = res.data?.data;
        if (!data) return;
        setServerUrlInfo(data);
        if (data.detected) setServerUrl(data.detected);
      })
      .catch(() => {
        if (cancelled) return;
        setServerUrl(detectFallbackServerUrl());
      })
      .finally(() => {
        if (!cancelled) setDetecting(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const stopWatchdog = useCallback(() => {
    if (watchdogRef.current) {
      clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
  }, []);

  const stopPostComplete = useCallback(() => {
    if (postCompleteRef.current) {
      clearTimeout(postCompleteRef.current);
      postCompleteRef.current = null;
    }
  }, []);

  const pollStatus = useCallback(() => {
    builderApi
      .getStatus()
      .then((res) => {
        const data = res.data?.data;
        if (!data) return;
        setProgress(data);

        if (data.complete || data.error) {
          setBuilding(false);
          stopWatchdog();
          stopPolling();
          stopPostComplete();
          if (data.complete) {
            postCompleteRef.current = setTimeout(() => {
              setProgress(null);
              postCompleteRef.current = null;
            }, POST_COMPLETE_TTL_MS);
          }
        }
      })
      .catch(() => {});
  }, [stopPolling, stopWatchdog, stopPostComplete]);

  const startPolling = useCallback(() => {
    stopPolling();
    pollRef.current = setInterval(pollStatus, POLL_INTERVAL_MS);
    pollStatus();
  }, [pollStatus, stopPolling]);

  useEffect(() => {
    let cancelled = false;
    builderApi
      .getStatus()
      .then((res) => {
        if (cancelled) return;
        const data = res.data?.data;
        if (data && (data.error || data.complete)) {
          setProgress(data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      stopPolling();
      stopWatchdog();
      stopPostComplete();

      if (buildAbortRef.current) {
        buildAbortRef.current.abort();
        buildAbortRef.current = null;
      }
    };
  }, [stopPolling, stopWatchdog, stopPostComplete]);

  const buildingRef = useRef(false);
  const downloadInProgressRef = useRef(false);

  const startBuild = useCallback(async () => {
    if (buildingRef.current) return;
    buildingRef.current = true;

    setGlobalError(null);
    const form = { serverUrl, homePageUrl, appName, signing };
    const errors = validateForm(form);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      buildingRef.current = false;
      return;
    }

    if (iconFile && iconFile.size > MAX_ICON_SIZE) {
      setFieldErrors((prev) => ({ ...prev, iconFile: `Max ${Math.round(MAX_ICON_SIZE / 1024 / 1024)}MB` }));
      buildingRef.current = false;
      return;
    }

    stopPostComplete();

    if (buildAbortRef.current) buildAbortRef.current.abort();
    buildAbortRef.current = new AbortController();

    setBuilding(true);
    setProgress(null);

    stopWatchdog();
    watchdogRef.current = setTimeout(() => {
      setBuilding(false);
      buildingRef.current = false;
      stopPolling();

      setProgress((prev) =>
        prev
          ? { ...prev, complete: true, error: 'Build timed out.' }
          : {
              step: 'signing',
              message: '',
              complete: true,
              error: 'Build timed out.',
              time: new Date().toISOString(),
              appName: appName.trim(),
            },
      );
      setGlobalError('Build timed out.');
    }, BUILD_WATCHDOG_MS);

    const formData = new FormData();
    formData.append('serverUrl', serverUrl.trim());
    formData.append('homePageUrl', homePageUrl.trim());
    formData.append('appName', appName.trim());
    if (iconFile) formData.append('appIcon', iconFile);
    formData.append('v1Enabled', String(signing.v1Enabled));
    formData.append('v2Enabled', String(signing.v2Enabled));
    formData.append('v3Enabled', String(signing.v3Enabled));
    formData.append('v31Enabled', String(signing.v31Enabled));
    formData.append('v1Alias', signing.v1Alias);
    for (const key of CAPABILITY_KEYS) {
      formData.append(`cap_${key}`, String(capabilities[key]));
    }

    try {
      const res = await builderApi.build(formData, buildAbortRef.current?.signal);
      if (!res.data.success) {
        setGlobalError((res.data as { error: string }).error || 'Build failed to start');
        setBuilding(false);
        buildingRef.current = false;
        stopWatchdog();
        if (buildAbortRef.current) {
          buildAbortRef.current = null;
        }
        return;
      }
      startPolling();
    } catch (err: unknown) {
      const isAbort =
        (err as { name?: string })?.name === 'CanceledError' ||
        (err as { code?: string })?.code === 'ERR_CANCELED' ||
        (err instanceof DOMException && err.name === 'AbortError');
      const message = isAbort ? '' : await extractApiErrorMessage(err, 'Failed to start build');
      if (message) setGlobalError(message);
      setBuilding(false);
      buildingRef.current = false;
      stopWatchdog();
      if (buildAbortRef.current) {
        buildAbortRef.current = null;
      }
    }
  }, [serverUrl, homePageUrl, appName, signing, capabilities, iconFile, startPolling, stopPolling, stopWatchdog, stopPostComplete]);

  const resetBuild = useCallback(() => {
    stopPolling();
    stopWatchdog();
    stopPostComplete();

    if (buildAbortRef.current) {
      buildAbortRef.current.abort();
      buildAbortRef.current = null;
    }
    buildingRef.current = false;
    setBuilding(false);
    setDownloadInProgress(false);
    setProgress(null);
    setGlobalError(null);
    setFieldErrors({});
  }, [stopPolling, stopWatchdog, stopPostComplete]);

  const downloadApk = useCallback(async () => {
    if (downloadInProgressRef.current) return;
    downloadInProgressRef.current = true;
    setDownloadInProgress(true);
    try {
      const res = await builderApi.downloadApk();

      const blob = res.data as Blob;
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const builtName = progress?.appName || appName || 'Fason';
      link.setAttribute('download', `${builtName}.apk`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    } catch (err: unknown) {
      const message = await extractApiErrorMessage(err, 'Download failed.');
      setGlobalError(message);
    } finally {
      downloadInProgressRef.current = false;
      setDownloadInProgress(false);
    }
  }, [progress, appName]);

  return {
    serverUrlInfo,
    detecting,

    form: { serverUrl, homePageUrl, appName, iconFile, signing, capabilities },
    setServerUrl: (v: string) => {
      setServerUrl(v);
      setFieldErrors((p) => ({ ...p, serverUrl: undefined }));
    },
    setHomePageUrl: (v: string) => {
      setHomePageUrl(v);
      setFieldErrors((p) => ({ ...p, homePageUrl: undefined }));
    },
    setAppName: (v: string) => {
      setAppName(v);
      setFieldErrors((p) => ({ ...p, appName: undefined }));
    },
    setIconFile: (f: File | null) => {
      setIconFile(f);
      setFieldErrors((p) => ({ ...p, iconFile: undefined }));
    },
    setSigning,
    setCapabilities,

    fieldErrors,
    globalError,
    clearGlobalError: () => setGlobalError(null),

    building,
    progress,
    startBuild,
    resetBuild,

    downloadInProgress,
    downloadApk,
  };
}
