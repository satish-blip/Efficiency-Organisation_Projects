/**
 * Feedback from the Help! page, sent as an issue on Sundial's GitHub repository.
 *
 * Sundial has no server, and a GitHub key inside a public app could be read by anyone. So the app only
 * fills in GitHub's own "new issue" page; the person sends it there, signed in as themselves.
 */
import { APP_VERSION, desktopOS, isDesktop } from './desktop';

export type FeedbackKind = 'idea' | 'problem' | 'other';

export const FEEDBACK_LIST_URL = 'https://github.com/satish-blip/Efficiency-Organisation_Projects/issues?q=is%3Aissue+in%3Atitle+%22Sundial+feedback%22';
const NEW_ISSUE_URL = 'https://github.com/satish-blip/Efficiency-Organisation_Projects/issues/new';

/** Windows opens addresses only up to 2,083 characters. */
const MAX_URL = 2000;
const TITLE_CHARS = 60;

const KIND_WORD: Record<FeedbackKind, string> = { idea: 'Idea', problem: 'Problem', other: 'Comment' };

/** Added to every message, and shown in the form. Nothing the person has saved in Sundial goes in. */
export function feedbackContext(): string {
  const where = !isDesktop ? 'web' : desktopOS === 'mac' ? 'Mac app' : desktopOS === 'windows' ? 'Windows app' : 'desktop app';
  return `Sundial ${APP_VERSION}, ${where}`;
}

export interface FeedbackIssue {
  url: string;
  /** The full text of the issue. */
  body: string;
  /** The message is too long for an address: the person pastes `body` on GitHub. */
  paste: boolean;
}

export function feedbackIssue(kind: FeedbackKind, message: string, context = feedbackContext()): FeedbackIssue {
  // A lone half of an emoji cannot be put in an address.
  const text = [...message.trim()].filter((c) => !/^[\uD800-\uDFFF]$/.test(c)).join('');
  const firstLine = [...text.split('\n', 1)[0].trim()];
  const short = firstLine.length > TITLE_CHARS ? `${firstLine.slice(0, TITLE_CHARS - 1).join('').trimEnd()}…` : firstLine.join('');
  const title = `Sundial feedback: ${KIND_WORD[kind]}: ${short}`;
  const body = `${text}\n\n---\n${context}`;
  const address = (b: string) => `${NEW_ISSUE_URL}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(b)}`;
  const url = address(body);
  return url.length <= MAX_URL ? { url, body, paste: false } : { url: address('(Paste your message here)'), body, paste: true };
}
