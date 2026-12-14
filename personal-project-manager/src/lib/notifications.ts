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
