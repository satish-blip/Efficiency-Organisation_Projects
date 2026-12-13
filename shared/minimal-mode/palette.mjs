/**
 * Minimalistic Mode: the one place for its storage key and calm colours.
 * Used by build.mjs, which maps these onto each tool's own CSS variables.
 *
 * Contrast (text on page background, WCAG): light ink 13.2:1, light muted 6.6:1,
 * dark ink 12.4:1, dark muted 7.1:1. Accent buttons keep at least 4.5:1 with their label.
 */
export const STORAGE_KEY = 'eo-minimal';
export const DRAFT_PREFIX = 'eo-draft:';
export const DRAFT_MAX_BYTES = 50000;

export const CALM = {
  light: {
    bg: '#F6F5F1', // soft off-white, no glare
    card: '#FCFBF8',
    soft: '#EEEDE7',
    line: '#DCDAD2',
    ink: '#2A2C30', // deep charcoal, not #000
    muted: '#55585E',
    acc: '#2F5B87', // one calm blue, used only for the primary action and links
    accInk: '#FFFFFF',
    ok: '#2E6B47', okbg: '#E2EEE6',
    warn: '#7D5300', warnbg: '#F6EBCF',
    bad: '#A23A2F', badbg: '#F6E1DD',
  },
  dark: {
    bg: '#1D2228', // soft dark slate
    card: '#252B32',
    soft: '#2B323A',
    line: '#39414B',
    ink: '#E4E7EB',
    muted: '#AEB5BE',
    acc: '#93B8E0',
    accInk: '#13181D',
    ok: '#8DC9A2', okbg: '#21352A',
    warn: '#E0BE76', warnbg: '#3A3221',
    bad: '#EE9C92', badbg: '#43282A',
  },
};
