/** No-op service worker registration used by the standalone (file://) build. */
export function registerSW(_options?: { immediate?: boolean }): (reload?: boolean) => Promise<void> {
  return async () => undefined;
}
