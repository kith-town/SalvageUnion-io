import { createFileRoute, redirect } from '@tanstack/react-router'
import { PRODUCT } from 'game-domain/product'
import { Roster } from '../build/roster/Roster'
import { areaTitle } from '../lib/pageTitle'

/**
 * `/` — the Training Bay: everything you own, in a Game or not (ADR-052 §1). Signed
 * out it is the front door.
 */
export const Route = createFileRoute('/')({
  head: () => ({ meta: [{ title: areaTitle(PRODUCT.build) }] }),
  // The Starter crews were a tab here; a link kept to it opens the Starter Kit.
  beforeLoad: ({ location }) => {
    if (location.hash === 'shelf-starter') throw redirect({ to: '/starter' })
  },
  component: IndexPage
})

function IndexPage() {
  return <Roster />
}
