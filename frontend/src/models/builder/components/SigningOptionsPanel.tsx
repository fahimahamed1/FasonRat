import { useId, useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChevronDown, RotateCcw, AlertTriangle } from 'lucide-react';
import { cn } from '@/shared/utils';
import { DEFAULT_SIGNING_OPTIONS, type SigningOptions } from '../types';

interface SigningOptionsPanelProps {
  value: SigningOptions;
  onChange: (s: SigningOptions) => void;
  disabled?: boolean;
}

interface Row {
  key: keyof Omit<SigningOptions, 'v1Alias'>;
  label: string;
}

const ROWS: Row[] = [
  { key: 'v1Enabled', label: 'v1 · JAR' },
  { key: 'v2Enabled', label: 'v2 · APK Sig Block' },
  { key: 'v3Enabled', label: 'v3 · Key Rotation' },
  { key: 'v31Enabled', label: 'v3.1 · SDK 33+' },
];

export function SigningOptionsPanel({ value, onChange, disabled }: SigningOptionsPanelProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  const isCustom =
    value.v1Enabled !== DEFAULT_SIGNING_OPTIONS.v1Enabled ||
    value.v2Enabled !== DEFAULT_SIGNING_OPTIONS.v2Enabled ||
    value.v3Enabled !== DEFAULT_SIGNING_OPTIONS.v3Enabled ||
    value.v31Enabled !== DEFAULT_SIGNING_OPTIONS.v31Enabled ||
    value.v1Alias !== DEFAULT_SIGNING_OPTIONS.v1Alias;

  const activeCount = [value.v1Enabled, value.v2Enabled, value.v3Enabled, value.v31Enabled].filter(Boolean).length;

  const warningMessage =
    activeCount === 0
      ? 'No scheme selected, the APK stays unsigned and most installers will reject it.'
      : value.v3Enabled && !value.v2Enabled && !value.v1Enabled
        ? 'v3 alone, some older installers may reject the APK.'
        : null;

  return (
    <div className="rounded-md border border-hairline">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        disabled={disabled}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors hover:bg-accent/40 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded-md"
      >
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">Signing</span>
          <Badge variant={isCustom ? 'warning' : 'secondary'} className="text-[10px]">
            {activeCount}/4
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          {isCustom && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={disabled}
              onClick={(e) => {
                e.stopPropagation();
                onChange({ ...DEFAULT_SIGNING_OPTIONS });
              }}
              aria-label="Reset signing to defaults"
              data-tooltip="Reset to defaults"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
            </Button>
          )}
          <ChevronDown
            className={cn('h-4 w-4 text-muted-foreground transition-transform', open && 'rotate-180')}
            aria-hidden="true"
          />
        </div>
      </button>

      {open && (
        <div id={panelId} role="region" className="space-y-2.5 border-t border-hairline p-3">
          {warningMessage && (
            <div
              className="flex items-start gap-2 rounded-md border border-warning/20 bg-warning/10 p-2 text-[11px] text-warning"
              role="status"
            >
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{warningMessage}</span>
            </div>
          )}
          {ROWS.map((row) => (
            <div key={row.key} className="flex items-center justify-between gap-3">
              <span className="text-sm font-mono text-foreground/80">{row.label}</span>
              <Switch
                checked={value[row.key]}
                onCheckedChange={(c) => onChange({ ...value, [row.key]: c })}
                disabled={disabled}
                size="sm"
                aria-label={row.label}
              />
            </div>
          ))}

          {value.v1Enabled && (
            <div className="space-y-1.5 border-t border-hairline pt-2.5">
              <label htmlFor="v1-alias" className="text-xs font-medium text-muted-foreground">
                v1 alias (JAR signature name)
              </label>
              <Input
                id="v1-alias"
                type="text"
                value={value.v1Alias}
                onChange={(e) => onChange({ ...value, v1Alias: e.target.value })}
                disabled={disabled}
                spellCheck={false}
                autoComplete="off"
                className="font-mono text-xs h-8"
                placeholder="Alias"
              />
              <p className="text-[11px] text-muted-foreground">
                Only matters with v1 on, the default is fine for most installs.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
