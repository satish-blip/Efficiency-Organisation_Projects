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

export async function notify(title: string, body: string, tag?: string): Promise<void> {
  if (!notificationsSupported() || !getSettings().notifications || Notification.permission !== 'granted') return;
  const options: NotificationOptions = { body, tag, icon: './icon-192.png', badge: './icon-192.png' };
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (reg) await reg.showNotification(title, options);
    else new Notification(title, options);
  } catch {
    /* Some browsers refuse page notifications without a service worker: ignore. */
  }
}
