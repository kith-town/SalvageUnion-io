import { createFileRoute, redirect } from '@tanstack/react-router'

/**
 * `/settings` was the account page's old address. It redirects, replacing the
 * history entry, so an open tab or an installed app still on an old link gets
 * there without a dead stop on the back stack; the Worker answers the same
 * address with a 301 (`retiredTarget`, `lib/redirects.ts`).
 */
export const Route = createFileRoute('/settings')({
  beforeLoad: () => {
    throw redirect({ to: '/account', replace: true })
  }
})
