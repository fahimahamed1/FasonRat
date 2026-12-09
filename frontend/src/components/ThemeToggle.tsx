import { Monitor, Moon, Sun } from 'lucide-react';
import { useThemeStore } from '@/store/theme';

export function ThemeToggle() {
  const { resolvedTheme, setTheme, theme } = useThemeStore();

  const cycleTheme = () => {
    const next = theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system';
    setTheme(next);
  };

  const ThemeIcon = resolvedTheme === 'dark' ? Moon : Sun;

  return (
    <button
      onClick={cycleTheme}
      data-tooltip={theme === 'system' ? 'System theme' : theme === 'light' ? 'Light theme' : 'Dark theme'}
      data-tooltip-pos="bottom"
      className="fixed right-4 top-4 z-50 inline-flex h-9 w-9 items-center justify-center rounded-md border border-hairline bg-card/80 text-foreground backdrop-blur-sm transition-colors hover:bg-accent hover:border-primary/30 active:scale-95"
      aria-label="Toggle theme"
    >
      {theme === 'system' ? <Monitor className="h-4 w-4" /> : <ThemeIcon className="h-4 w-4" />}
    </button>
  );
}
