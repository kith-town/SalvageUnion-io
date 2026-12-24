import { useNavigate } from '@tanstack/react-router'

/**
 * Where cancelling a `/…/new` wizard goes, and finishing one started from a
 * Game: the Game's Party tab, where its units are listed, when the wizard was started from it
 * (`?game=<id>`, ADR-052 §3), else the Builder. Nothing remembers a
 * current container.
 */
export function useWizardReturn(gameId: string | undefined): () => void {
  const navigate = useNavigate()
  return () => {
    if (gameId === undefined) void navigate({ to: '/' })
    else void navigate({ to: '/campaigns/$gameId', params: { gameId }, search: { tab: 'party' } })
  }
}
