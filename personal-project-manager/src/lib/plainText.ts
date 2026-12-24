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

/** A note as plain text: pictures become a word, and formatting marks go away. Checklists and lists stay. */
export function plainText(source: string): string {
  return source
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_m, alt: string) => `[picture${alt ? `: ${alt}` : ''}]`)
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '$1 ($2)')
    .replace(/\[\[(?:goal|project|task|note|person|team)\s*:\s*([^\][]+)\]\]/gi, '$1')
    .replace(/<\/?(?:span|mark|u|b|i|strong|em|sub|sup)\b[^>]*>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/(\*\*|__|~~)(?=\S)([^\n]*?\S)\1/g, '$2')
    .replace(/(^|[\s(])\*(?=\S)([^*\n]*\S)\*(?=$|[\s).,;:!?])/gm, '$1$2')
    .replace(/^```.*\n?/gm, '')
    .replace(/`([^`\n]+)`/g, '$1')
    // Typed characters the notes editor stored with a backslash, and its separator between two lists.
    .replace(/\\([\\`*_{}[\]()#+\-.!~|<>])/g, '$1')
    .replace(/^<!-- -->\n?/gm, '')
    .replace(/&nbsp;/g, ' ')
    .trim();
}
