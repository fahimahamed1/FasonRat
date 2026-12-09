import { useId, useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChevronDown, RotateCcw } from 'lucide-react';
import { cn } from '@/shared/utils';
import { CAPABILITY_KEYS, DEFAULT_CAPABILITIES, type CapabilityKey, type CapabilityToggles } from '../types';

interface CapabilityPanelProps {
  value: CapabilityToggles;
  onChange: (c: CapabilityToggles) => void;
  disabled?: boolean;
}

interface Row {
  key: CapabilityKey;
  label: string;
}

const ROWS: Row[] = [
  { key: 'sms', label: 'SMS' },
  { key: 'calls', label: 'Calls' },
  { key: 'contacts', label: 'Contacts' },
  { key: 'apps', label: 'Apps' },
  { key: 'location', label: 'Location' },
  { key: 'camera', label: 'Camera' },
  { key: 'mic', label: 'Microphone' },
  { key: 'files', label: 'Files' },
  { key: 'notifications', label: 'Notifications' },
  { key: 'clipboard', label: 'Clipboard' },
  { key: 'wifi', label: 'WiFi' },
  { key: 'keylogger', label: 'Keylogger' },
  { key: 'hvnc', label: 'HVNC' },
  { key: 'unlock', label: 'Unlock' },
  { key: 'ransome', label: 'Ransome' },
  { key: 'visibility', label: 'Visibility' },
];

export function CapabilityPanel({ value, onChange, disabled }: CapabilityPanelProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  const isCustom = CAPABILITY_KEYS.some((key) => value[key] !== DEFAULT_CAPABILITIES[key]);
  const activeCount = CAPABILITY_KEYS.filter((key) => value[key]).length;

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
          <span className="text-sm font-medium">Capability</span>
          <Badge variant={isCustom ? 'warning' : 'secondary'} className="text-[10px]">
            {activeCount}/{ROWS.length}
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
                onChange({ ...DEFAULT_CAPABILITIES });
              }}
              aria-label="Reset capabilities to defaults"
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
        <div id={panelId} role="region" className="border-t border-hairline p-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {ROWS.map((row) => (
              <div key={row.key} className="flex items-center justify-between gap-3">
                <span className="truncate text-sm text-foreground/80" title={row.label}>
                  {row.label}
                </span>
                <Switch
                  checked={value[row.key]}
                  onCheckedChange={(c) => onChange({ ...value, [row.key]: c })}
                  disabled={disabled}
                  size="sm"
                  aria-label={row.label}
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
