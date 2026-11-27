/**
 * Stale-while-revalidate for expensive server reads. A fresh value is returned as is; an expired one is still
 * returned at once while one background refresh replaces it; only a key never loaded (or older than `maxStale`)
 * makes the caller wait. Concurrent callers of the same key share one load. A failed refresh keeps the old value.
 * Lives on globalThis so route modules and the background warmer share it in one server process.
 */
type Entry<T> = { at: number; v: T };
const g = globalThis as unknown as { __swr?: Map<string, Entry<unknown>>; __swrJobs?: Map<string, Promise<unknown>> };
const store = (g.__swr ??= new Map());
const jobs = (g.__swrJobs ??= new Map());
const MAX_KEYS = 5000;

function refresh<T>(key: string, load: () => Promise<T>): Promise<T> {
  const running = jobs.get(key) as Promise<T> | undefined;
  if (running) return running;
  const job = load()
    .then((v) => {
      store.set(key, { at: Date.now(), v });
      if (store.size > MAX_KEYS) store.delete(store.keys().next().value!);
      return v;
    })
    .finally(() => jobs.delete(key));
  jobs.set(key, job);
  return job;
}

export async function swr<T>(key: string, o: { fresh: number; maxStale: number }, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key) as Entry<T> | undefined;
  const age = hit ? Date.now() - hit.at : Infinity;
  if (hit && age < o.fresh) return hit.v;
  if (hit && age < o.maxStale) {
    refresh(key, load).catch(() => { /* keep serving the old value; the next call tries again */ });
    return hit.v;
  }
  return refresh(key, load);
}

/** Load (or refresh) a key in the background, for the warmer: never throws. */
export function warm<T>(key: string, load: () => Promise<T>): Promise<void> {
  return refresh(key, load).then(() => undefined, () => undefined);
}

/** Whether a key has a value at all (fresh or stale). */
export const has = (key: string) => store.has(key);
