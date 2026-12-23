import { useEffect, useState, type ReactNode } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * Clean full-viewport presentation mode for visual charts, timelines, calendars, and orbits,
 * hiding app chrome (sidebar, topbar, dock) so users can take clean screenshots for reports.
 */
export function FullscreenWrap({
  title,
  children,
  className,
  onToggle,
}: {
  title: string;
  children: (opts: { fullscreen: boolean; toggleButton: ReactNode }) => ReactNode;
  className?: string;
  onToggle?: (fullscreen: boolean) => void;
}) {
  const [fullscreen, setFullscreen] = useState(false);

  const toggle = (next: boolean) => {
    setFullscreen(next);
    onToggle?.(next);
  };

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      // A dialog, menu or tip open on top takes Esc first.
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        toggle(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);

  const toggleButton = (
    <Button
      variant="outline"
      size="icon-sm"
      onClick={() => toggle(!fullscreen)}
      title={fullscreen ? 'Exit full screen (Esc)' : `Full screen ${title} for screenshots`}
      aria-label={fullscreen ? 'Exit full screen' : `Full screen ${title}`}
      className="no-print shrink-0"
    >
      {fullscreen ? <Minimize2 /> : <Maximize2 />}
    </Button>
  );

  return (
    <div
      className={cn(
        fullscreen && 'fixed inset-0 z-45 flex flex-col overflow-auto bg-background p-5 sm:p-6',
        className,
      )}
    >
      {fullscreen && (
        <div className="mb-3 flex items-center justify-between gap-3 border-b pb-2.5">
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          {toggleButton}
        </div>
      )}
      {children({ fullscreen, toggleButton })}
    </div>
  );
}
