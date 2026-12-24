/**
 * Your Games — /campaigns/ (ADR-066)
 *
 * Where the header's Games tab lands: your Games and your
 * pilots, each one tap from its page or sheet (`PlayLanding`). The store and the Game list are
 * read in the component, never here (`.claude/rules/tanstack-router.md`).
 */

import { createFileRoute } from '@tanstack/react-router'
import { PRODUCT } from 'game-domain/product'
import { areaTitle } from '../../lib/pageTitle'
import { PlayLanding } from '../../play/PlayLanding'

export const Route = createFileRoute('/campaigns/')({
  head: () => ({ meta: [{ title: areaTitle(PRODUCT.play) }] }),
  component: PlayLanding
})
