import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { MoreVertical, Loader2 } from 'lucide-react';
import type { DataActionItem } from './data-actions';

interface DataActionsMenuProps {
  actions: DataActionItem[];
  disabled?: boolean;
  loadingLabel?: string | null;
}

export function DataActionsMenu({ actions, disabled = false, loadingLabel = null }: DataActionsMenuProps) {
  if (actions.length === 0) return null;

  return (
    <DropdownMenu
      align="end"
      trigger={
        <Button variant="outline" size="sm" className="px-2" disabled={disabled} aria-label="More actions">
          <MoreVertical className="h-3.5 w-3.5" />
        </Button>
      }
    >
      {actions.map((action, i) => {
        const isLoading = loadingLabel === action.label;
        const Icon = isLoading ? Loader2 : action.icon;
        return (
          <DropdownMenuItem
            key={action.label + i}
            destructive={action.variant === 'destructive'}
            icon={Icon}
            disabled={action.disabled || isLoading}
            onClick={action.onClick}
          >
            {isLoading ? `${action.label}...` : action.label}
          </DropdownMenuItem>
        );
      })}
    </DropdownMenu>
  );
}
