/**
 * Local notifications (no server): uses the service worker registration when installed as a
 * PWA, otherwise the page-level Notification API.
 */
import { getSettings } from '@/store/settings';

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!notificationsSupported()) return 'denied';
  if (Notification.permission !== 'default') return Notification.permission;
  return Notification.requestPermission();
}

export function notificationsReady(): boolean {
  return notificationsSupported() && getSettings().notifications && Notification.permission === 'granted';
}

/**
 * Show a notification on the computer. `onClick` runs when it is clicked (the Orbit window is
 * brought to the front first). Desktop browsers show page notifications directly; where they are
 * refused (some mobile browsers), the service worker shows it instead.
 */
export async function notify(title: string, body: string, tag?: string, onClick?: () => void): Promise<void> {
  if (!notificationsReady()) return;
  const options: NotificationOptions = { body, tag, icon: './icon-192.png', badge: './icon-192.png' };
  try {
    const n = new Notification(title, options);
    n.onclick = () => {
      window.focus();
      onClick?.();
      n.close();
    };
    return;
  } catch {
    /* Page notifications refused: fall back to the service worker below. */
  }
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (reg) await reg.showNotification(title, options);
  } catch {
    /* No way to show it here: the in-app message still appears. */
  }
}

export type TestResult = 'shown' | 'sent' | 'blocked' | 'unsupported' | 'failed';

/**
 * Settings' Test button. Unlike `notify`, it reports what happened so the person gets feedback:
 * 'shown' when the browser says it displayed it, 'sent' when it was handed over but the browser
 * did not confirm (the computer may still hide it: Do Not Disturb, Focus, or the browser's own
 * notifications switched off in the system settings), 'blocked' when the site permission is not
 * granted, and 'failed' when neither the page nor the service worker could show it.
 */
export async function testNotification(): Promise<TestResult> {
  if (!notificationsSupported()) return 'unsupported';
  if (Notification.permission !== 'granted') return 'blocked';
  const title = 'Orbit notifications are on';
  const options: NotificationOptions = {
    body: 'You will be reminded about due work and focus sessions.',
    tag: `orbit-test-${Date.now()}`,
    icon: './icon-192.png',
    badge: './icon-192.png',
  };
  try {
    const n = new Notification(title, options);
    n.onclick = () => {
      window.focus();
      n.close();
    };
    return await new Promise<TestResult>((resolve) => {
      const timer = window.setTimeout(() => resolve('sent'), 1500);
      n.onshow = () => {
        window.clearTimeout(timer);
        resolve('shown');
      };
      n.onerror = () => {
        window.clearTimeout(timer);
        resolve('failed');
      };
    });
  } catch {
    /* Page notifications refused (some mobile browsers): try the service worker. */
  }
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (!reg) return 'failed';
    await reg.showNotification(title, options);
    return 'sent';
  } catch {
    return 'failed';
  }
}
