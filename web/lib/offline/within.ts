/*
 * lib/offline/within.ts: do not wait for ever on a poor network.
 *
 * Why: request 389. With a weak signal a question can hang for half a minute,
 * and a customer is standing there. After `ms` the app carries on without it.
 *
 * Never: take "slow" as "it did not happen". The database may still have done
 * it, so whatever is sent again must be safe to send twice.
 */
export const noInternet = () => typeof navigator !== 'undefined' && navigator.onLine === false

export async function within<T>(work: PromiseLike<T>, ms: number): Promise<T | 'slow'> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<'slow'>((done) => (timer = setTimeout(() => done('slow'), ms)))
  try {
    return await Promise.race([Promise.resolve(work), late])
  } finally {
    clearTimeout(timer)
  }
}
