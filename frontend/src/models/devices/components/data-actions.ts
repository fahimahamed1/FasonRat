import { FileJson, FileSpreadsheet, Trash2, Archive } from 'lucide-react';
import type { ZipFileEntry } from '@/shared/export';

export interface DataActionItem {
  label: string;
  icon: React.ElementType;
  onClick: () => void;
  variant?: 'default' | 'destructive';
  disabled?: boolean;
}

export function buildDataActions(opts: {
  data: unknown[] | null | undefined;
  exportPrefix: string;
  onClear: () => void;
  extraActions?: DataActionItem[];
}): DataActionItem[] {
  const { data, exportPrefix, onClear, extraActions } = opts;
  const hasData = Array.isArray(data) && data.length > 0;
  const actions: DataActionItem[] = [];

  if (extraActions) {
    actions.push(...extraActions);
  }

  actions.push(
    {
      label: 'Export CSV',
      icon: FileSpreadsheet,
      onClick: () => {
        if (!hasData) return;
        import('@/shared/export').then(({ exportCSV, timestampedFilename }) => {
          exportCSV(data as Record<string, unknown>[], timestampedFilename(exportPrefix));
        });
      },
      disabled: !hasData,
    },
    {
      label: 'Export JSON',
      icon: FileJson,
      onClick: () => {
        if (!hasData) return;
        import('@/shared/export').then(({ exportJSON, timestampedFilename }) => {
          exportJSON(data, timestampedFilename(exportPrefix));
        });
      },
      disabled: !hasData,
    },
    {
      label: 'Clear Data',
      icon: Trash2,
      onClick: onClear,
      variant: 'destructive',
      disabled: !hasData,
    },
  );

  return actions;
}

export function buildFileActions(opts: {
  files: ZipFileEntry[];
  metadata: unknown[] | null | undefined;
  exportPrefix: string;
  onClear: () => void;
  onExportStart?: () => void;
  onExportEnd?: () => void;
  extraActions?: DataActionItem[];
}): DataActionItem[] {
  const { files, metadata, exportPrefix, onClear, onExportStart, onExportEnd, extraActions } = opts;
  const hasFiles = files.length > 0;
  const hasMetadata = Array.isArray(metadata) && metadata.length > 0;
  const actions: DataActionItem[] = [];

  if (extraActions) {
    actions.push(...extraActions);
  }

  actions.push(
    {
      label: 'Export ZIP',
      icon: Archive,
      onClick: () => {
        if (!hasFiles) return;
        onExportStart?.();
        import('@/shared/export').then(({ exportZIP, timestampedFilename }) => {
          exportZIP(files, timestampedFilename(exportPrefix)).finally(() => {
            onExportEnd?.();
          });
        });
      },
      disabled: !hasFiles,
    },
    {
      label: 'Export JSON',
      icon: FileJson,
      onClick: () => {
        if (!hasMetadata) return;
        import('@/shared/export').then(({ exportJSON, timestampedFilename }) => {
          exportJSON(metadata, timestampedFilename(`${exportPrefix}-metadata`));
        });
      },
      disabled: !hasMetadata,
    },
    {
      label: 'Clear Data',
      icon: Trash2,
      onClick: onClear,
      variant: 'destructive',
      disabled: !hasFiles && !hasMetadata,
    },
  );

  return actions;
}
