import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { StarterKit } from '../../build/starterSet/StarterKit'
import type { StarterKitSearch } from '../../build/starterSet/starterKitSearch.model'
import { readStarterKitSearch } from '../../build/starterSet/starterKitSearch.model'
import { STARTER_KIT_TITLE } from '../../lib/starterSet/starterTemplates'

/**
 * `/starter` — the Starter Kit: the builder that starts from a book's premade
 * crew. Open to anyone; finishing needs an account. Its picks are its address
 * (`starterKitSearch.model.ts`), which still reads the older `?copy=crew`. See
 * `build/starterSet/StarterKit.tsx`.
 */
export const Route = createFileRoute('/starter/')({
  head: () => ({ meta: [{ title: STARTER_KIT_TITLE }] }),
  validateSearch: (search: Record<string, unknown>): StarterKitSearch =>
    readStarterKitSearch(search),
  component: StarterKitRoute
})

function StarterKitRoute() {
  // Read again here: the router lays what was read over the raw address, so a
  // dropped pick, or an old link's `copy`, would otherwise still be in it.
  const search = readStarterKitSearch(Route.useSearch())
  const navigate = useNavigate()
  return (
    <StarterKit
      search={search}
      onSearch={(next, replace) => void navigate({ to: '/starter', search: next, replace })}
    />
  )
}
