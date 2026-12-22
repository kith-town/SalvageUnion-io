/** Run `work` after the answer where the Worker can, else now. Never throws. */
export function later(
  deps: { waitUntil?: ((work: Promise<unknown>) => void) | undefined },
  work: Promise<unknown>
): void | Promise<void> {
  const settled = work.then(
    () => undefined,
    () => undefined
  )
  if (deps.waitUntil) deps.waitUntil(settled)
  else return settled
}
