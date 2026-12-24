/**
 * The retired Mediator's desk — /campaigns/:gameId/mediate
 *
 * Play is away for now, so its address opens the Game's page (see
 * `routes/pilots/$id_/play.tsx`).
 */

import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/campaigns/$gameId_/mediate')({
  beforeLoad: ({ params }) => {
    throw redirect({ to: '/campaigns/$gameId', params: { gameId: params.gameId }, replace: true })
  }
})
