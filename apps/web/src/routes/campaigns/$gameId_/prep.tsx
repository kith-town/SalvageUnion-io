/**
 * A Game's Prep before it was a tab — /campaigns/:gameId/prep
 *
 * Its address, kept in old links, opens the Game page's Prep tab (ADR-067 §3).
 */

import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/campaigns/$gameId_/prep')({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: '/campaigns/$gameId',
      params: { gameId: params.gameId },
      search: { tab: 'prep' },
      replace: true
    })
  }
})
