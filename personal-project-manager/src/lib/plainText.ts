/**
 * One stored line of a note as a reader would see it, without the formatting characters: for lists,
 * task titles and cards that quote a note. No dependencies, so any module can use it.
 */
export function plainLine(line: string): string {
  return line
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^\s*(?:>\s?)*(?:#{1,6}\s+)?(?:(?:[-*+]|\d+\.)\s+)?(?:\[[ xX]\]\s*)?/, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[\[(?:(?:goal|project|task|note|person|team)\s*:\s*)?([^\[\]]+)\]\]/gi, '$1')
    .replace(/(^|[^\\])\[([^\]]+)\]\([^)]*\)/g, '$1$2')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/(^|[^\\])<\/?[a-z][^>]*>/gi, '$1')
    .replace(/(^|[^\\])<\/?[a-z][^>]*>/gi, '$1')
    .replace(/(?<!\\)(\*\*|~~|`+)/g, '')
    .replace(/(?<![\\\w])[*_](?=\S)|(?<=\S)(?<!\\)[*_](?!\w)/g, '')
    .replace(/\\([\\`*_~<>[\]#+=|:.)@-])/g, '$1')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}
