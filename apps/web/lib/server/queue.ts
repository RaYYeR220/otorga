/**
 * One queue per signing key, so two requests never build transactions on the same sequence
 * number. Across server instances a stale sequence can still happen: those sends are retried.
 */
const tails = new Map<string, Promise<unknown>>();

const badSeq = (e: unknown) => /txBadSeq|tx_bad_seq|bad_seq/i.test(e instanceof Error ? e.message : String(e));

export function serial<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = tails.get(key) ?? Promise.resolve();
  const run = prev
    .catch(() => undefined)
    .then(async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          return await fn();
        } catch (e) {
          if (attempt < 2 && badSeq(e)) {
            await new Promise((r) => setTimeout(r, 1500));
            continue;
          }
          throw e;
        }
      }
    });
  const tail = run.catch(() => undefined);
  tails.set(key, tail);
  void tail.then(() => {
    if (tails.get(key) === tail) tails.delete(key);
  });
  return run;
}
