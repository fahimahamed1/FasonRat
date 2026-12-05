import { Button } from '@/components/ui/button';

interface LoadMoreButtonProps {
  visible: number;
  total: number;
  onLoadMore: () => void;
}

function LoadMoreButton({ visible, total, onLoadMore }: LoadMoreButtonProps) {
  if (visible >= total) return null;
  const remaining = total - visible;
  return (
    <div className="flex justify-center pt-2">
      <Button variant="outline" size="sm" onClick={onLoadMore}>
        Load More ({remaining} remaining)
      </Button>
    </div>
  );
}

export { LoadMoreButton };
