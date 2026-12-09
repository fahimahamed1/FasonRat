import { useEffect, useRef, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast-store';
import { Wrench, AlertCircle, X, Copy, Check } from 'lucide-react';
import { useBuilder } from '../hooks/useBuilder';
import { IconDropzone } from '../components/IconDropzone';
import { SigningOptionsPanel } from '../components/SigningOptionsPanel';
import { CapabilityPanel } from '../components/CapabilityPanel';
import { BuildProgressCard } from '../components/BuildProgressCard';
import { MAX_APP_NAME_LENGTH } from '../types';

export default function BuilderPage() {
  const b = useBuilder();

  const toastedBuildRef = useRef<string | null>(null);

  useEffect(() => {
    if (!b.progress?.complete || b.progress.error) return;
    const sig = `${b.progress.appName || b.form.appName}|${b.progress.time || ''}`;
    if (toastedBuildRef.current === sig) return;
    toastedBuildRef.current = sig;
    toast.success('Build complete', `${b.progress.appName || b.form.appName}.apk ready`);
  }, [b.progress?.complete, b.progress?.error, b.progress?.appName, b.progress?.time, b.form.appName]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !b.building) {
        e.preventDefault();

        void b.startBuild();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [b.building, b.startBuild]);

  const showServerUrl = b.serverUrlInfo?.showServerUrl !== false;
  const alternatives = b.serverUrlInfo?.alternatives ?? [];

  const [copied, setCopied] = useState(false);
  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(b.form.serverUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn't copy", 'Clipboard is unavailable in this context');
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4 animate-in">
      <div className="space-y-0.5">
        <h1 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight sm:text-2xl">
          <div className="relative flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
            <div className="absolute inset-0 rounded-lg bg-primary/20 blur-md" aria-hidden="true" />
            <Wrench className="relative h-4.5 w-4.5 text-primary" />
          </div>
          APK Builder
        </h1>
        <p className="text-sm text-muted-foreground">Build a custom APK with your server configuration.</p>
      </div>

      {b.globalError && (
        <div
          className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-2.5 text-destructive animate-in-fast"
          role="alert"
          aria-live="assertive"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <p className="flex-1 text-sm">{b.globalError}</p>
          <button
            type="button"
            onClick={b.clearGlobalError}
            aria-label="Dismiss error"
            className="text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/30 rounded"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardContent className="space-y-3 p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!b.building) void b.startBuild();
              }}
              noValidate
              className="contents"
            >
              {showServerUrl && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="serverUrl">Server URL</Label>
                    <button
                      type="button"
                      onClick={handleCopyUrl}
                      aria-label={copied ? 'Copied' : 'Copy server URL'}
                      data-tooltip={copied ? 'Copied' : 'Copy URL'}
                      disabled={!b.form.serverUrl || b.detecting}
                      className="text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded disabled:opacity-50"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {b.detecting ? (
                    <Skeleton className="h-9 w-full" />
                  ) : (
                    <>
                      <Input
                        id="serverUrl"
                        value={b.form.serverUrl}
                        onChange={(e) => b.setServerUrl(e.target.value)}
                        placeholder="server url"
                        disabled={b.building}
                        className="font-mono text-sm"
                        error={!!b.fieldErrors.serverUrl}
                        autoComplete="off"
                        spellCheck={false}
                      />
                      {b.fieldErrors.serverUrl && (
                        <p className="text-xs text-destructive" role="alert">
                          {b.fieldErrors.serverUrl}
                        </p>
                      )}
                      {alternatives.length > 1 && (
                        <div className="flex flex-wrap gap-1 pt-1">
                          {alternatives.map((alt) => {
                            const isActive = alt === b.form.serverUrl;
                            return (
                              <button
                                key={alt}
                                type="button"
                                onClick={() => b.setServerUrl(alt)}
                                disabled={b.building}
                                aria-pressed={isActive}
                                className={`rounded border px-1.5 py-0.5 font-mono text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 ${
                                  isActive
                                    ? 'border-primary bg-primary/10 text-primary'
                                    : 'border-hairline text-muted-foreground hover:text-foreground'
                                }`}
                              >
                                {alt}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              <div className="space-y-1">
                <Label htmlFor="homePageUrl">Home Page URL</Label>
                <Input
                  id="homePageUrl"
                  value={b.form.homePageUrl}
                  onChange={(e) => b.setHomePageUrl(e.target.value)}
                  placeholder="home url"
                  disabled={b.building}
                  className="font-mono text-sm"
                  error={!!b.fieldErrors.homePageUrl}
                  autoComplete="off"
                  spellCheck={false}
                />
                {b.fieldErrors.homePageUrl && (
                  <p className="text-xs text-destructive" role="alert">
                    {b.fieldErrors.homePageUrl}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <Label htmlFor="appName" hint={`${b.form.appName.length}/${MAX_APP_NAME_LENGTH}`}>
                  App Name
                </Label>
                <Input
                  id="appName"
                  value={b.form.appName}
                  onChange={(e) => b.setAppName(e.target.value)}
                  placeholder="App name"
                  disabled={b.building}
                  maxLength={MAX_APP_NAME_LENGTH}
                  error={!!b.fieldErrors.appName}
                />
                {b.fieldErrors.appName && (
                  <p className="text-xs text-destructive" role="alert">
                    {b.fieldErrors.appName}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <Label>App Icon</Label>
                <IconDropzone
                  file={b.form.iconFile}
                  onChange={b.setIconFile}
                  disabled={b.building}
                  errorMessage={b.fieldErrors.iconFile}
                />
              </div>

              <SigningOptionsPanel value={b.form.signing} onChange={b.setSigning} disabled={b.building} />

              <CapabilityPanel
                value={b.form.capabilities}
                onChange={b.setCapabilities}
                disabled={b.building}
              />

              <Button type="submit" disabled={b.building} loading={b.building} className="w-full" size="lg">
                {!b.building && <Wrench className="h-4 w-4" aria-hidden="true" />}
                {b.building ? 'Building...' : 'Build APK'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="lg:col-span-2">
          <BuildProgressCard
            building={b.building}
            progress={b.progress}
            downloadInProgress={b.downloadInProgress}
            onDownload={b.downloadApk}
            onReset={b.resetBuild}
          />
        </div>
      </div>
    </div>
  );
}
