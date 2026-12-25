/**
 * CrewLeadMini — a crawler bay's crew lead, inside its bay card: a
 * CONTENTFUL Mini (N3). The bay is a level-1 entity, so its crew lead sits at
 * level 2 and is a Mini (N1), never a titled box (N5).
 *
 * The head is the NPC's: its name, then the role it holds as a relation chip
 * once it has a name of its own (`THE | Doc`, next to the name; R46), so the
 * name alone is the Peek trigger. It Peeks the bay's crew NPC, or
 * opens a built NPC's sheet. The body is what the sheet tracks about them:
 * Keepsake, Motto, Detail and Facts (`NpcLines`), each left out in Read when
 * empty, in Edit their fields, led by the name, which a head cannot hold;
 * and right of them its HP, Mini HP cells in a square block (R46), set by its
 * cells in Edit.
 *
 * Handler absence is the read-only encoding, as on `NpcLines`.
 */

import { useMemo } from 'react'
import type { EntityInstance, RefNPC } from 'salvageunion-reference'
import { toEntityModel } from 'salvageunion-reference'
import { VitalGauge } from '../../components/app'
import type { EntityFormModel, EntityMode } from '../../components/index'
import { Entity, relation, Stat, Toggle, useDisclosure } from '../../components/index'
import type { ResolvedNpc } from '../../lib/crawlerRefs'
import { curlyQuotes } from '../../lib/curlyQuotes'
import type { ReferenceNpc } from '../../lib/npcs/npcModel'
import { buildSheetCopy } from '../../messages/build-sheet'
import type { NpcLinesProps } from './NpcLines'
import { NpcLines } from './NpcLines'

type CrewLeadMiniProps = NpcLinesProps & {
  /** Its title on the head (the bay crew's name, else its role); a built NPC's model titles itself. */
  instance?: EntityInstance
  /** Default `read`; a built NPC's head links to its sheet. */
  mode?: EntityMode
  /** The head's Peek address for an NPC with none of its own (`embeddedPeekAddress`). */
  peekAt?: string
} & CrewSource

/** Who heads it: the bay's SRD crew NPC, or a crew lead no reference record describes (`unitRowModel`). */
type CrewSource = { npc: ResolvedNpc; model?: never } | { model: EntityFormModel; npc?: never }

/**
 * A slot's SRD crew NPC as the model its Mini reads. The book prints it inside
 * its bay or crawler type, with no id, source or page of its own, so the card
 * reads it as a synthetic NPC (`entityRef`), titled by its position: the
 * fields typed here are all there are.
 */
function crewNpcModel(npc: ResolvedNpc): EntityFormModel {
  const entity: Pick<RefNPC, 'name' | 'hitPoints'> & { schemaName: string; position?: string } = {
    ...npc,
    name: npc.position ?? '',
    hitPoints: npc.hitPoints ?? 0,
    schemaName: 'npcs'
  }
  return toEntityModel(entity as ReferenceNpc)
}

/**
 * The head's chips past the role: the model's own, less its book HP, which
 * the head reads live after the role (its state slot in Read, its stepper in
 * the uses slot in Edit), so the role comes first, next to the name. The
 * book's HP hint stays on the reading.
 */
function crewHead(model: EntityFormModel): { model: EntityFormModel; hpHint?: string } {
  const book = model.facts.find(fact => fact.short === 'HP')
  return {
    model: { ...model, facts: model.facts.filter(fact => fact.short !== 'HP') },
    ...(book?.hint ? { hpHint: book.hint } : {})
  }
}

/** Its role as a chip, once it has a name of its own: unnamed, the head's title is the role. */
function roleChip(title: string | undefined, name: string) {
  const named = name.trim() !== '' && name.trim() !== title
  // "THE | Doc": the role it holds, as the book names it.
  return title && named ? [relation('crew-role', 'The', title)] : undefined
}

/** Its lines as Read shows them: no handlers, so each is a row and an empty one is left out. */
function readLines({
  onNameChange: _name,
  onHpChange: _hp,
  onKeepsakeChange: _keepsake,
  onMottoChange: _motto,
  onDetailChange: _detail,
  onFactsChange: _facts,
  ...lines
}: NpcLinesProps): NpcLinesProps {
  return { ...lines, name: curlyQuotes(lines.name) }
}

export function CrewLeadMini(props: CrewLeadMiniProps) {
  const { bayName, title, name, hp, maxHp, onHpChange, instance, mode, peekAt, npc } = props
  const own = props.model
  const base = useMemo(() => own ?? crewNpcModel(npc as ResolvedNpc), [own, npc])
  const editing = onHpChange !== undefined
  // In Edit the crew lead starts collapsed, its lines read as in Read; its
  // Details control opens their fields: a bay's crew lead is a collapsed
  // Mini, not four open fields.
  const details = useDisclosure()
  const { model, hpHint } = useMemo(() => crewHead(base), [base])
  const relations = roleChip(title, name)
  // Its HP right of its lines, as Mini HP cells (R46): set in Edit, read in
  // Read.
  const hpGauge =
    maxHp > 0 ? (
      <div className="su-crew-lead__hp" title={hpHint}>
        <VitalGauge
          label={buildSheetCopy('hp')}
          size="mini"
          value={hp}
          max={maxHp}
          {...(editing ? { onChange: onHpChange } : { readOnly: true })}
        />
      </div>
    ) : undefined
  // With nothing of their own to read (no Keepsake, Motto, Detail or Facts)
  // a crew lead is header-only, its HP a chip in the state slot: four pips in
  // a card of air said less. In Edit, Details opens the body, where the HP
  // is set; a stepper in the head would leave the name no room.
  const bare =
    props.keepsake.trim() === '' &&
    props.motto.trim() === '' &&
    props.detail.trim() === '' &&
    props.facts.length === 0 &&
    !details.open
  const hpChip =
    maxHp > 0 ? <Stat label={buildSheetCopy('hp')} value={hp} max={maxHp} size="mini" /> : undefined
  return (
    // biome-ignore lint/a11y/useSemanticElements: a labeled group (not a landmark) names the crew lead so the several on one crawler stay distinguishable; a <section> here would become a region landmark once named
    <div role="group" aria-label={buildSheetCopy('crewLead', { bayName })}>
      <Entity
        size="mini"
        context="roster"
        model={model}
        instance={instance}
        mode={mode}
        peekAt={peekAt}
        {...(relations ? { relations } : {})}
        {...(bare ? { state: hpChip } : {})}
        {...(editing
          ? {
              controls: (
                <Toggle
                  variant="pencil"
                  size="mini"
                  pressed={details.open}
                  onClick={details.toggle}
                  aria-label={buildSheetCopy(
                    details.open ? 'closeCrewDetails' : 'editCrewDetails',
                    { bayName }
                  )}
                >
                  {buildSheetCopy('details')}
                </Toggle>
              )
            }
          : {})}
        body={
          bare
            ? undefined
            : {
                text: false,
                children: (
                  <div className="su-crew-lead__body">
                    {editing && !details.open ? (
                      <NpcLines {...readLines(props)} />
                    ) : (
                      <NpcLines {...props} identity />
                    )}
                    {hpGauge}
                  </div>
                )
              }
        }
      />
    </div>
  )
}
