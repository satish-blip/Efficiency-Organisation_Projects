import { Download, FileText, FileType2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { SAFE_IMG } from '@/lib/markdown';
import { DOCX_MIME, noteDocx, noteFileName, noteText, picturesIn, type NotePicture } from '@/lib/noteExport';
import { dataUrlBytes, loadPicture, pictureAsPng, pictureUrl } from '@/lib/pictures';
import { downloadFile, toISODate } from '@/lib/utils';
import { toast } from '@/store/toast';

/** A stored picture for a Word file. Word reads PNG, JPEG and GIF as they are; the others become PNG. */
async function readPicture(src: string): Promise<NotePicture> {
  const url = await pictureUrl(src);
  const { naturalWidth: width, naturalHeight: height } = await loadPicture(url);
  const kind = /^data:image\/(png|jpe?g|gif);/i.exec(url)?.[1].toLowerCase();
  if (kind) return { bytes: dataUrlBytes(url), ext: kind === 'jpg' ? 'jpeg' : (kind as NotePicture['ext']), width, height };
  return { bytes: new Uint8Array(await (await pictureAsPng(url)).arrayBuffer()), ext: 'png', width, height };
}

/** Save the open note as a file. `read` returns the note as it is on the page right now. */
export function NoteExportMenu({ read }: { read: () => { title: string; content: string } }) {
  const asText = () => {
    const { title, content } = read();
    downloadFile(`${noteFileName(title, toISODate(new Date()))}.txt`, noteText(title, content), 'text/plain');
  };
  const asWord = async () => {
    const { title, content } = read();
    const pictures = new Map<string, NotePicture>();
    let missing = 0;
    for (const src of picturesIn(content)) {
      // Pictures on other sites are never loaded, here either.
      if (!SAFE_IMG.test(src)) continue;
      try {
        pictures.set(src, await readPicture(src));
      } catch {
        missing++;
      }
    }
    downloadFile(`${noteFileName(title, toISODate(new Date()))}.docx`, new Blob([noteDocx(title, content, pictures)], { type: DOCX_MIME }));
    if (missing) toast(missing === 1 ? 'One picture could not be read' : `${missing} pictures could not be read`, { tone: 'error', description: 'The file has their names in their place.' });
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Export note" title="Export note">
          <Download />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Export note</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => void asWord()}>
          <FileType2 /> Word document, with pictures (.docx)
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={asText}>
          <FileText /> Plain text (.txt)
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
