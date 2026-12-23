/**
 * NpcCard — a built NPC as the entity card it is (ADR-044).
 *
 * The stat block renders through `ReferenceEntityCard` as an `npcs` entity
 * (`npcAsReferenceEntity`), so its actions and traits read exactly as a
 * reference NPC's do, and it always wears the user-made treatment (ruleset
 * §3.9): the dashed frame and seam stamp, "Made by [maker]" in place of a page,
 * and a kicker naming what it was built from ("NPC · from Veteran").
 *
 * No "View in the Reference" link: a built NPC has no page in the book, and the
 * template's would lend it one. Its nested actions have none either (they are
 * a meta schema), so the whole card renders with no external-link builder.
 */

import type { ComponentProps, CSSProperties } from 'react'
import type { EntitySurfaceValue } from '../../components/index'
import { EntitySurfaceProvider, ReferenceEntityCard, tokens } from '../../components/index'
import type { NpcView } from '../../lib/npcs/npcModel'
import { npcAsReferenceEntity, npcIdentityLine, npcKicker } from '../../lib/npcs/npcModel'

const IDENTITY_LINE = {
  color: tokens.themed.ink2,
  fontFamily: tokens.font.body,
  fontSize: tokens.fontSize.caption,
  fontStyle: 'italic',
  margin: 0,
  padding: `${tokens.space[6]} ${tokens.space[14]} 0`
} satisfies CSSProperties

type CardProps = ComponentProps<typeof ReferenceEntityCard>

/** A user-made NPC has no page in the Reference to link out to (the surface's `referenceLinks`). */
const NO_REFERENCE_LINK: Partial<EntitySurfaceValue> = { referenceLinks: false }

type NpcCardProps = {
  npc: NpcView
  /** The maker's display name — "Made by alxjrvs". */
  madeBy: string
  size?: CardProps['size']
  /** Overrides the derived kicker ("Crawler crew · Med Bay" for a slot draft). */
  kicker?: string
  /** The host's controls, the card's control slot (C8): Open, Unassign. */
  controls?: CardProps['controls']
}

export function NpcCard({ npc, madeBy, size = 'full', kicker, controls }: NpcCardProps) {
  const line = npcIdentityLine(npc)
  return (
    <EntitySurfaceProvider value={NO_REFERENCE_LINK}>
      <ReferenceEntityCard
        data={npcAsReferenceEntity(npc)}
        size={size}
        userMade
        madeBy={madeBy}
        kicker={kicker ?? npcKicker(npc)}
        subtitleExtra={line ? <p style={IDENTITY_LINE}>{line}</p> : undefined}
        {...(controls ? { controls } : {})}
      />
    </EntitySurfaceProvider>
  )
}
