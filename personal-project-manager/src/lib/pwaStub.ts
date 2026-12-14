/** No-op service worker registration used by the standalone (file://) build. */
export function registerSW(_options?: {
  immediate?: boolean;
  onNeedRefresh?: () => void;
  onRegisteredSW?: (url: string, reg: ServiceWorkerRegistration | undefined) => void;
}): (reload?: boolean) => Promise<void> {
  return async () => undefined;
}
