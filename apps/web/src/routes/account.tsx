import { createFileRoute } from '@tanstack/react-router'
import { AccountScreen } from '../build/account/AccountScreen'
import { pageTitle } from '../lib/pageTitle'
import { routesCopy } from '../messages/routes'

export const Route = createFileRoute('/account')({
  head: () => ({ meta: [{ title: pageTitle(routesCopy('yourAccount')) }] }),
  component: AccountScreen
})
