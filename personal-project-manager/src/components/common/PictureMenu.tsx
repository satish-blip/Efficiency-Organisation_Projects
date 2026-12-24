import { useEffect, useState } from 'react';
import { Copy, Download, Maximize2 } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { copyPicture, savePicture } from '@/lib/pictures';

/**
 * Right-click on a picture in a note. It takes the place of the browser's menu, whose Copy Image
 * pastes the picture's data as pages of letters beside the picture (see lib/pictures.ts).
 */
export function PictureMenu() {
  const [at, setAt] = useState<{ x: number; y: number; img: HTMLImageElement } | null>(null);
  useEffect(() => {
    const on = (e: MouseEvent) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement) || !img.matches('.note-page img, [data-picture]') || !/^data:image\//.test(img.src)) return;
      e.preventDefault();
      setAt({ x: e.clientX, y: e.clientY, img });
    };
    document.addEventListener('contextmenu', on);
    return () => document.removeEventListener('contextmenu', on);
  }, []);
  if (!at) return null;
  const { img } = at;
  return (
    <DropdownMenu key={`${at.x},${at.y}`} open modal={false} onOpenChange={(open) => !open && setAt(null)}>
      <DropdownMenuTrigger asChild>
        <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: at.x, top: at.y }} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={2} className="z-[130]" aria-label="Picture" onCloseAutoFocus={(e) => e.preventDefault()}>
        <DropdownMenuItem onSelect={() => void copyPicture(img.dataset.ref ?? img.src)}>
          <Copy /> Copy picture
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void savePicture(img.src)}>
          <Download /> Save picture
        </DropdownMenuItem>
        {!img.matches('[data-picture]') && (
          <DropdownMenuItem onSelect={() => img.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))}>
            <Maximize2 /> View full size
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
