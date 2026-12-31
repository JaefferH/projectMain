import { type ComponentType, lazy } from 'react';

type Load<P> = () => Promise<{ default: ComponentType<P> }>;

const RELOADED_AT = 'page-reloaded-at';

/**
 * Pages are downloaded when they are first opened. The download fails after a short network drop, or when
 * the site was updated since this tab was opened and the old files are gone. So: try again, then reload
 * once to get the current version. If that doesn't help either, the error boundary shows a message.
 */
async function loadPage<P>(load: Load<P>): Promise<{ default: ComponentType<P> }> {
  try {
    return await load();
  } catch {
    await new Promise((done) => setTimeout(done, 500));
  }
  try {
    return await load();
  } catch (error) {
    const justReloaded = Date.now() - Number(sessionStorage.getItem(RELOADED_AT)) < 30_000;
    if (justReloaded || !navigator.onLine) throw error;
    sessionStorage.setItem(RELOADED_AT, String(Date.now()));
    window.location.reload();
    return new Promise(() => {}); // keep showing "Loading…" until the reload happens
  }
}

export const lazyPage = <P,>(load: Load<P>) => lazy(() => loadPage(load));
