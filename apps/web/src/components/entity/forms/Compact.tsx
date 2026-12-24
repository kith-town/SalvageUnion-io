import type { ElementType, ReactNode } from 'react'
import type { ChipContext, EntityInstance } from 'salvageunion-reference'
import { budgetFacts, naturalContext } from 'salvageunion-reference'
import { Stat } from '../../atoms/Stat'
import { CardLabels } from '../../referenceEntity/card/CardLabels'
import { downOf } from '../../referenceEntity/card/cardChrome'
import { HomebrewStamp } from '../../referenceEntity/card/HomebrewStamp'
import { useEntitySurface } from '../entitySurfaceContext'
import { LinkSurface } from '../modes/link'
import { useLinkTarget } from '../modes/linkTarget'
import { SelectCheck, SelectedSeal, SelectSurface } from '../modes/select'
import { SELECTED_RING } from '../modes/selectedRing'
import { Art } from '../parts/Art'
import { actionTypeStamps } from '../parts/actionStamps'
import { Chips } from '../parts/Chips'
import type { ChipSet } from '../parts/chipSet'
import { chipCount } from '../parts/chipSet'
import { FactLine } from '../parts/FactLine'
import { factCells } from '../parts/factCells'
import { factParts } from '../parts/factParts'
import { Head } from '../parts/Head'
import { Lead } from '../parts/Lead'
import { paintFor } from '../parts/paint'
import type { TagItem } from '../parts/tagItems'
import { traitTags } from '../parts/tagItems'
import { PEEK_ATTRIBUTE, usePeekAttrs } from '../peekContext'
import type { EntityFormModel, EntityMode, EntityOmit } from '../types'
import { CompactBody, CompactFrame } from './CompactFrame'
import { ROW_ROOT } from './rowRoot'

/**
 * What a host resolves for the Compact (`<Entity size="compact">`'s title element,
 * controls, labels, links and trailing chip). A slot set here replaces what
 * the Compact would derive from the model and the mode.
 */
type RowSlots = {
  titleAs?: ElementType
  /** The name is never cut (R56): the host's controls leave for the body's first row first. */
  wholeName?: boolean
  /** The traits, in place of the model's. */
  tags?: TagItem[]
  /** What it is built on or linked to, after the traits (`chips-and-actions.md` C11). */
  relations?: TagItem[]
  /**
   * The host's controls (Use, Assign, Unassign, View): the chip group's last
   * slot, after the cost and the state, ahead of a "⋯" (C8);
   * never beside the strip. They never nest inside the surface's own control:
   * a link or select Compact that has them lays its surface over the frame and
   * raises them above it.
   */
  controls?: ReactNode
  /** The host's labels (an owner stamp): the first chips, before the model's own labels. */
  extraLabels?: ReactNode
  /**
   * The host's state chip (C8): a live reading, a condition, after the cost.
   */
  state?: ReactNode
  /**
   * The host's last chip (a "⋯" menu): after the cost and the state, on the
   * name's line. Raised above a link or select surface, as the controls are.
   */
  trailing?: ReactNode
  /**
   * The host's content leading the body (Play's resolve steps, a seat's
   * mount and vitals): plain content and chips, never an entity (N1).
   */
  leading?: ReactNode
  /**
   * The units it is linked to, as header-only Minis (`LinkedUnits`), leading
   * the body: they make the Compact contentful, and a link or select Compact
   * with them covered, so their links never nest in its own.
   */
  linked?: ReactNode
}

export type RowProps = {
  model: EntityFormModel
  /** Where it is drawn (C4): picks the one measure its head keeps; its kind's own by default. */
  context?: ChipContext
  instance?: EntityInstance
  mode?: EntityMode
  /** The opening prose, in browse contexts only (E11). */
  lead?: boolean
  /**
   * Facts by key to leave out, `kind` for the type stamp, `art` for the art
   * cut-out, `tier` for an ability's numeral (a class page sets it on the track).
   */
  omit?: readonly EntityOmit[]
  /** Hover, focus or a long press Peeks the Compact (a pattern's loadout). Off in listings. */
  peek?: boolean
  /** What it does as one quiet line under its name (`FactLine`), its cost alone on the head (E17). */
  factLine?: boolean
  slots?: RowSlots
}

const READ: EntityMode = { kind: 'read' }

/*
 * The frame (ink on paper, dashed when player-made: ruleset §3.9) and the body
 * are `CompactFrame` and `CompactBody`, whose `.su-entity-compact__frame` / `__body`
 * classes are `partials/entity-forms.css`'s: every
 * row of a listing repeats them, so they are stylesheet rules, not style
 * objects (ADR-046, repeated elements). The selection ring and a down row's
 * dimming stay inline.
 */

/**
 * COMPACT — the workhorse form (entity display language §3): every list of
 * entities. A head (the art's window, by schema and room, E10; tier, name, the
 * chip group — stats, action type and facets, traits, relations, cost (E17) — right of the name or
 * under it, the mode's affordance) and, only when something is left to show,
 * a paper body: the host's leading content and the lead while browsing
 * (E11). A bodied
 * head with no chips keeps its tier on the band and sets its name on the paper
 * cut-out notched into the band's foot, as an index Compact's. Fill follows kind (E12):
 * a "have" entity's tone, an ability's tier tone (Core orange, Advanced
 * and Hybrid rust, Legendary pink), any other "do" entity's ink banner with paper flecks.
 */
export function Compact({
  model,
  context,
  instance,
  mode = READ,
  lead = false,
  omit = [],
  peek = false,
  factLine = false,
  slots = {}
}: RowProps) {
  const surface = useEntitySurface()
  const target = useLinkTarget(mode, model.ref)
  const down = downOf(instance?.condition)
  const peekAttrs = usePeekAttrs(peek ? model.ref : undefined, undefined, down)
  // Only a Compact that Peeks drops its native tooltips (E23).
  const peeks = PEEK_ATTRIBUTE in peekAttrs
  // An ability's Compact wears its tier tone (E12); an action, the one other
  // "do" entity, the ink banner.
  const fill = model.kind.nature === 'do' && model.kind.domain === 'action' ? 'ink' : model.tone
  const paint = paintFor(fill, { down, texture: surface.texture })
  const userMade = !!(model.userMade || instance?.userMade)
  const title = instance?.title ?? model.title
  const selected = mode.kind === 'select' && mode.selected

  const chips: ChipSet = {
    durations: factLine ? [] : actionTypeStamps(model.actionType, model.mechActionType),
    ...(model.cost ? { cost: model.cost } : {}),
    facts: factLine
      ? []
      : factCells(budgetFacts(model.facts, context ?? naturalContext(model.kind)), omit),
    tags: factLine ? [] : (slots.tags ?? traitTags(model.traits)),
    ...(slots.relations ? { relations: slots.relations } : {})
  }
  const leadText = lead ? model.lead : undefined
  const hasBody = !!slots.leading || !!leadText || !!slots.linked || factLine
  const affordance =
    mode.kind === 'select' && mode.role === 'toggle' ? (
      // A toggle's control is a real checkbox; the seal still marks the pick.
      <>
        <SelectedSeal word={mode.seal} shown={selected} />
        <SelectCheck mode={mode} label={mode.label ?? title} accent={paint.color} />
      </>
    ) : mode.kind === 'select' ? (
      <SelectedSeal word={mode.seal} shown={selected} />
    ) : undefined
  const note = omit.includes('kind') ? undefined : model.kind.note
  // The model's own labels (a unit's note, the HOMEBREW stamp): `CardLabels`
  // draws them only when there is a note or the Compact is user-made.
  const ownLabels =
    userMade || note ? (
      <CardLabels
        seal={undefined}
        note={note}
        axisMarkers={[]}
        legalStartingPattern={false}
        userMade={userMade}
      />
    ) : null
  // Beside chips, or with the host's, the labels are chips: the first items
  // of the chip group, wrapping and centring with the rest, never a line of
  // their own. The host's (an owner chip) lead,
  // then the note as a label-only chip (★ Primary), then the HOMEBREW stamp
  // every player-made thing wears (ruleset §3.9).
  const labelsAsChips =
    (!!ownLabels || !!slots.extraLabels) &&
    (chipCount(chips) > 0 ||
      !!slots.extraLabels ||
      !!slots.trailing ||
      !!slots.state ||
      !!slots.controls)
  // The marks lane (C2): the host's, then the note, then HOMEBREW.
  const marks = labelsAsChips
    ? [
        slots.extraLabels,
        note && <Stat key="note" label={note} size="mini" />,
        userMade && <HomebrewStamp key="homebrew" size="compact" />
      ]
    : undefined

  // A Compact with controls, or a link Compact with host labels or a trailing chip that
  // may be one (an owner seal that claims, a "⋯" menu), never nests them in its
  // own control (a link's `<a>`, a radio): the surface is an empty cover laid
  // over the frame, and the controls, the chips' own controls (and a toggle's
  // check) are raised above it (`[data-covered]`). There a relation is a link
  // of its own too, raised with them (C11), so a link Compact with relations is
  // covered too: its relations Peek and open outside the link (a Starter Set
  // card's `CLASS | Engineer`).
  const covered =
    (!!slots.controls && mode.kind !== 'read') ||
    (!!slots.linked && mode.kind !== 'read') ||
    ((!!slots.extraLabels || !!slots.trailing || !!slots.state || !!slots.relations?.length) &&
      mode.kind === 'link')

  const frame = (
    <CompactFrame
      userMade={userMade}
      bodyless={!hasBody}
      band={paint.background}
      style={selected ? SELECTED_RING : undefined}
    >
      <Head
        title={title}
        peeks={peeks}
        kind={omit.includes('kind') ? undefined : model.kind.stamp}
        titleAs={slots.titleAs}
        whole={slots.wholeName === true}
        paint={paint}
        art={omit.includes('art') ? undefined : <Art art={model.art} />}
        tier={omit.includes('tier') ? undefined : model.tier}
        chips={
          chipCount(chips) > 0 ||
          labelsAsChips ||
          slots.trailing ||
          slots.state ||
          slots.controls ? (
            <Chips
              chips={chips}
              size="mini"
              linkable={mode.kind === 'read'}
              relationsLinkable={mode.kind === 'read' || covered}
              marks={marks}
              state={slots.state}
              menu={slots.trailing}
            />
          ) : undefined
        }
        affordance={affordance}
        controls={slots.controls}
        labels={labelsAsChips ? undefined : ownLabels}
        // Every Compact wears the cut-out, bodied or not, its chips on the band
        // beside the name.
        // What does not fit beside the name: the body's first row, or, with
        // no body, +MORE (C2b, C5).
        overflow={hasBody ? 'body' : 'more'}
      />
      {hasBody && (
        <CompactBody style={down ? { opacity: 0.6 } : undefined}>
          {factLine && (
            <FactLine
              parts={factParts(model)}
              linkable={mode.kind === 'read'}
              tier={!!model.tier}
            />
          )}
          {slots.linked}
          {slots.leading}
          {leadText && <Lead text={leadText} peeks={peeks} />}
        </CompactBody>
      )}
    </CompactFrame>
  )

  if (covered) {
    return (
      <div className={ROW_ROOT} data-covered="">
        {frame}
        {mode.kind === 'select' ? (
          <SelectSurface
            mode={mode}
            label={mode.label ?? title}
            className="su-entity-compact__cover"
          >
            {null}
          </SelectSurface>
        ) : (
          <LinkSurface
            target={target}
            label={title}
            attrs={mode.kind === 'link' ? mode.attrs : undefined}
            peek={peekAttrs}
            className="su-entity-compact__cover"
          >
            {null}
          </LinkSurface>
        )}
      </div>
    )
  }
  if (mode.kind === 'select') {
    return (
      <SelectSurface mode={mode} label={mode.label ?? title} className={ROW_ROOT}>
        {frame}
      </SelectSurface>
    )
  }
  return (
    <LinkSurface
      target={target}
      label={title}
      attrs={mode.kind === 'link' ? mode.attrs : undefined}
      peek={peekAttrs}
      className={ROW_ROOT}
    >
      {frame}
    </LinkSurface>
  )
}
