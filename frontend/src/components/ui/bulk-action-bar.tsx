import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { X, Trash2, CheckSquare, Download } from 'lucide-react';

interface BulkActionBarProps {
  selectedCount: number;
  totalCount: number;
  onSelectAll: () => void;
  onClear: () => void;
  onDelete?: () => void;
  onDownloadZip?: () => void;
  children?: ReactNode;
}

function BulkActionBar({
  selectedCount,
  totalCount,
  onSelectAll,
  onClear,
  onDelete,
  onDownloadZip,
  children,
}: BulkActionBarProps) {
  if (selectedCount === 0) return null;

  return (
    <div className="sticky bottom-0 z-20 flex animate-slide-in-bottom items-center gap-2 border-t border-hairline bg-card/95 p-2 shadow-elevation-3 backdrop-blur-md safe-bottom safe-left safe-right">
      <span className="flex items-center gap-1.5 px-2 text-xs font-medium">
        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-primary tabular-nums">{selectedCount}</span>
        selected
        <span className="text-muted-foreground">/ {totalCount}</span>
      </span>
      <div className="ml-auto flex items-center gap-1">
        {children}
        {onDownloadZip && (
          <Button variant="outline" size="sm" onClick={onDownloadZip} data-tooltip="Download as ZIP">
            <Download className="h-3.5 w-3.5" />
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={onSelectAll} data-tooltip="Select all">
          <CheckSquare className="h-3.5 w-3.5" />
        </Button>
        {onDelete && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onDelete}
            className="text-destructive hover:bg-destructive/10"
            data-tooltip="Delete selected"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
        <Button variant="ghost" size="icon-sm" onClick={onClear} data-tooltip="Clear selection">
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

export { BulkActionBar };
