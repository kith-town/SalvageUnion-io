import { createFileRoute } from '@tanstack/react-router'
import { FeedbackScreen } from '../build/account/FeedbackScreen'
import { pageTitle } from '../lib/pageTitle'
import { routesCopy } from '../messages/routes'

export const Route = createFileRoute('/feedback')({
  head: () => ({ meta: [{ title: pageTitle(routesCopy('suggestOrReport')) }] }),
  component: FeedbackScreen
})
