import type { ReactNode } from 'react'
import { useContext } from 'react'
import type { RefEntity, RefMetaEntity } from 'salvageunion-reference'
import {
  actionCostCurrency,
  entityStamp,
  extractVisibleActions,
  foldedActionOf,
  formatCost,
  getChoices,
  getReferenceEntityName,
  getTechLevel,
  isAbility,
  isCrawler,
  isTitanicAction,
  resolveGrantedEntities,
  resolveProvenance,
  tierNumeral
} from 'salvageunion-reference'
import { BAND_FOREGROUND } from '../../../design/contrast'
import { space } from '../../../design/tokens'
import { artUrlFor, isBookCover } from '../../../lib/sourceCovers'
import { stripHostParenthetical } from '../../../lib/stripHostParenthetical'
import { referenceEntityCopy } from '../../../messages/components-reference-entity'
import { Badge } from '../../atoms/Badge'
import { assetSrcSetFor } from '../../compositions/assetSrcSet'
import type { StatItem } from '../../containers/statsBarTypes'
import type { ChipSet } from '../../entity'
import { Chips, FactLine } from '../../entity'
import { EntitySurfaceProvider } from '../../entity/EntitySurface'
import { useEntitySurface, useReferenceLinks } from '../../entity/entitySurfaceContext'
import { SelectedSeal } from '../../entity/modes/select'
import { InsidePeekContext, PeekSizeContext } from '../../entity/peekContext'
import { quotePatternName } from '../pattern/quotePatternName'
import { treeRelationNodes } from './abilityTreeRelations'
import { CardHead } from './CardHead'
import { CardOuter } from './CardOuter'
import { CardPage } from './CardPage'
import { CardTitleLink } from './CardTitleLink'
import type { CardBodyInput } from './cardBodyProse'
import { resolveBodyProse } from './cardBodyProse'
import { buildHeaderStats, resolveSubHeaderCells, resolveTechScaling } from './cardCells'
import type { HeaderFill } from './cardChrome'
import {
  cardDown,
  madeByCredit,
  patternBodyLabel,
  resolveCardColors,
  resolveCardInteraction,
  resolveFrameWidth,
  resolveHeaderFill,
  resolveHeaderHint
} from './cardChrome'
import type { CardGrain } from './cardGrain'
import {
  chassisMiniName,
  MAX_DEPTH,
  namesOwnPage,
  resolveHide,
  schemaOf,
  sectionHeadingLevel
} from './cardHelpers'
import { cardLine } from './cardLine'
import { CRAWLER_ABILITY_SEAL, resolveCardSections } from './cardSections'
import { cardStripSlots } from './cardStrip'
import { EntityCardIdentityFooter } from './EntityCardIdentityFooter'
import type { AxisMarker } from './entityCardTone'
import { resolveAxisMarkers, resolveCardTone } from './entityCardTone'
import { splitFacets } from './facetSplit'
import { labelChips } from './labelChips'
import { isLegalStartingPatternOf } from './legalStartingPattern'
import { CardLead, CardStack } from './NestedCards'
import { PageSubLine } from './PageSubLine'
import { PatternList } from './PatternListRow'
import { PatternLoadoutRows } from './PatternLoadout'
import { PickSurface } from './PickSurface'
import type {
  ActionFields,
  ReferenceCardEntity,
  ReferenceEntityCardProps
} from './referenceEntityCardTypes'

/**
 * ReferenceEntityCard — the ONE card that renders ENTITIES, ACTIONS, and
 * NPCs (ruleset §5). ONE anatomy across every size × context:
 *
 *   cut-out head (title, labels, chip group) · body · footer
 *
 * with TWO header fills, chosen by the reader's question and decided by data
 * shape (`isDoEntity`), never a schema prop:
 *
 * - TONE, for things you HAVE: the entity's tone, ink speckle, the title in
 *   ink or paper by contrast.
 * - INK, for things you DO (abilities, actions): the book's ink banner — the
 *   tier numeral at the left, paper flecks. The cost is a chip.
 *
 * The frame and the footer are ink on paper on every card; the
 * tone lives in the header alone. An entity's own roll table sits inline as a
 * flush band; its actions, like nested ENTITIES, stack framed in
 * the frame, one size step per level (full → compact → a Mini), the
 * frame stepping 3 → 2 → 1.5px with them.
 *
 * ## How this file is laid out
 *
 * `ReferenceEntityCardInner` DECIDES — fill, depth, which sections a card
 * carries, what each one is fed — and composes. What each section LOOKS like
 * lives beside it, one module per section: the labels
 * (`labelChips`), the head (`CardHead`), the chip group
 * (`Chips`, E17), the Mini form (`src/entity/`), the prose bands
 * (`CardProse`), the body interleave, choices (`ChoiceRegion`), the roll table
 * (`CardRollTable`), the trays, inline
 * actions and depth rows (`NestedCards`). The pure cell/stat builders are in
 * `cardCells.ts`, the chrome rules in `cardChrome.ts`.
 *
 * Sections that nest cards receive this card as `NestedCard`, never importing
 * it, so no section module imports back into this one.
 */

function ReferenceEntityCardInner({
  data,
  size: sizeProp = 'full',
  depth: depthProp = 0,
  presentation = 'card',
  hero,
  showChassisAbility,
  shownProse,
  userMade = false,
  madeBy,
  kicker,
  texture,
  parentSeal,
  readable = false,
  pattern,
  hostName,
  hostDown,
  chassisName,
  droneLoadout,
  hide: hideProp,
  status,
  disabled,
  selected,
  suggested,
  selectable,
  onCardClick,
  selectionRole,
  cardClickLabel,
  controls,
  selections,
  onSelectionChange,
  titleOverride,
  statsOverride,
  subtitleExtra,
  afterExtraContent,
  leadExtraContent,
  mainLeadExtraContent,
  asideExtraContent,
  asideLead: asideLeadRequested = false,
  patternsTab,
  footMeta,
  className,
  titleAs,
  scalingParent
}: ReferenceEntityCardProps) {
  // Section bands are h2s (nested titles h3s) only when this card IS the page
  // (`sectionHeadingLevel`), whatever `titleAs` says: its h1 is the chapter band.
  const onPage = presentation === 'page' && depthProp === 0
  const sectionAs = sectionHeadingLevel(onPage ? 'h1' : titleAs)

  // `SalvageUnionReference.*.all()` entities carry a runtime `schemaName` the
  // static `RefEntity` union omits: the display system's boundary cast.
  const entity = data as RefMetaEntity
  // Hooks run above every early return below.
  const referenceLinks = useReferenceLinks()
  const insidePeek = useContext(InsidePeekContext)
  // Texture comes from the surface (E13); a card's own `texture` wins.
  const surface = useEntitySurface()
  const textured = texture ?? surface.texture
  const schemaName = schemaOf(entity)
  if (!schemaName) {
    console.warn('ReferenceEntityCard: data does not have a schemaName property', data)
    return null
  }

  const isAction = schemaName === 'actions'
  // A FRAMED action (one a list or a resolve draws) is never the
  // dominant solo card: a large one renders medium, at depth ≥ 1.
  const size = isAction && sizeProp === 'full' ? 'compact' : sizeProp
  const depth = isAction ? Math.max(depthProp, 1) : depthProp
  const compact = depth > 0 || size !== 'full'
  const hide = resolveHide(hideProp, insidePeek)
  const tone = resolveCardTone(schemaName, entity)
  const fill: HeaderFill = resolveHeaderFill(entity, insidePeek)
  // HAVE vs DO, by data shape. Damaged dulls the header, destroyed greys it (`cardDown`); the body dims.
  const isDown = cardDown(status, hostDown)
  const { onBand, bandColor } = resolveCardColors({ tone, isDown, fill })
  const grain: CardGrain | undefined =
    textured && !isDown ? (fill === 'ink' ? 'paper' : 'ink') : undefined
  const techLevel = getTechLevel(entity)
  // EFFECTIVE TECH LEVEL — the host's `scalingParent` level wins over the
  // entity's own, floored at its base (see `resolveTechScaling`).
  const entityChoices = getChoices(entity) ?? []
  const {
    effTechLevel,
    techLevelDisplay,
    techLevelModified,
    perTechLevelByLabel,
    dataValueBonuses
  } = resolveTechScaling(entity, techLevel, entityChoices, scalingParent)
  const entityName = getReferenceEntityName(entity) ?? ('name' in entity ? String(entity.name) : '')
  const assetUrl = artUrlFor(entity)
  const assetSrcSet = assetSrcSetFor(assetUrl)
  const assetBare = isBookCover(entity)

  // PATTERN view — the pattern is the subject; the chassis supplies stats / tone / source.
  const isPattern = !!pattern
  // A pattern's title is its name in typographic QUOTES. A nested ACTION drops its
  // ` (Host)` disambiguation suffix when the host is this card's own context.
  const name =
    titleOverride ??
    (isPattern
      ? quotePatternName(pattern.name)
      : isAction
        ? stripHostParenthetical(entityName, hostName)
        : entityName)
  // `[(CHASSIS)]` content tokens resolve to the owning chassis name.
  const resolvedChassisName = chassisName ?? chassisMiniName(entity, entityName)

  const action = isAction ? (entity as ActionFields) : undefined
  // The "Titanic Actions" entry is a meta-descriptor for the titanic-action
  // SYSTEM: its intro is its lead, its options the body.
  const isTitanicMeta = isAction && isTitanicAction(entity)
  // The KIND ("System", "Ability · Forging Tree") is never stamped (E9): the
  // title carries it for screen readers. A caller's `kicker` that says more
  // ("From Veteran") is a label. Nor is it on the foot: only a Page's foot
  // stamps the kind (E9; the app's detail dialog draws its own).
  const kind = isPattern ? 'Pattern' : entityStamp(schemaName, entity)
  const provenance = resolveProvenance(entity, pattern)
  const chassisMarker = resolvedChassisName
    ? [{ label: 'Chassis', value: resolvedChassisName }]
    : []
  const axisMarkers: AxisMarker[] =
    isAction || hide?.axisMarkers ? [] : isPattern ? chassisMarker : resolveAxisMarkers(entity)
  // "Legal Starting Pattern" is a STORED data tag on the pattern.
  const isLegalStartingPatternCard = isPattern && isLegalStartingPatternOf(pattern)
  const numeral = tierNumeral(entity)

  // The SELF-action (named like its entity) folds into the card: its content is
  // the body, its facets the "//" line (`foldedActionOf`). Others sit inline.
  const foldableActions =
    !isAction &&
    !isPattern &&
    depth < MAX_DEPTH &&
    !(isAbility(entity) && resolveGrantedEntities(entity as RefEntity).length > 0)
      ? (extractVisibleActions(entity) ?? []).filter(a => !isTitanicAction(a))
      : []
  const foldedAction = foldedActionOf(foldableActions, entityName)
  const foldedActionFields: ActionFields | undefined = foldedAction ?? undefined

  // The LABELS: a parent seal (GRANTS) replaces the note. A card's head draws
  // them as its strip's first chips, at its Size (`labelChips`).
  const labelProps = {
    seal: parentSeal,
    note: parentSeal ? undefined : kicker,
    axisMarkers,
    legalStartingPattern: isLegalStartingPatternCard,
    userMade
  }
  // HEADER value cells — the short `[label | value]` form; compact, the budget (C3); a Peek, every stat.
  const headerStats: StatItem[] = buildHeaderStats({
    entity,
    schemaName,
    budget: compact && !insidePeek,
    every: insidePeek,
    none: isAction,
    techLevel,
    techLevelDisplay,
    techLevelModified
  })
  const effectiveHeaderStats: StatItem[] = statsOverride ?? headerStats

  // COST — the action's own cost, or its folded self-action's, as a chip.
  const costSource = action ?? foldedActionFields
  const costLabel =
    costSource?.activationCost != null
      ? formatCost(costSource.activationCost, actionCostCurrency(costSource))
      : undefined

  // WRITE LAYER — whole-card affordances (see `resolveCardInteraction`).
  const { outer, frameStyle } = resolveCardInteraction({
    onCardClick,
    controls,
    disabled,
    selectable,
    className,
    selectionRole,
    cardClickLabel,
    selected,
    frameWidth: resolveFrameWidth(size),
    band: bandColor
  })

  // SUGGESTED — an ink stamp leading the "//" line, marking a recommended
  // pick. A recommendation is not an action, so it is never rust (§3.1).
  const suggestedNode: ReactNode = suggested ? (
    <Badge key="suggested" shape="stamp" size="mini">
      {referenceEntityCopy('suggested')}
    </Badge>
  ) : undefined

  // HINT — an ability's description or the titanic meta-action's intro: the body's lead.
  const { hintText, titanicBodyContent } = resolveHeaderHint(entity, { isTitanicMeta })

  // The "//" LINE — an action's facets, then entity traits, then the
  // datavalues, with anything a choice or the Tech Level changed marked
  // modified (see `resolveSubHeaderCells`).
  const cells = resolveSubHeaderCells({
    entity,
    entityName,
    action,
    foldedAction,
    entityChoices,
    selections,
    perTechLevelByLabel,
    effTechLevel
  })
  // E17: every chip in ONE group, in the stat order (`Chips`).
  const facets = splitFacets(cells)
  // A Peek keeps its chips; every other card says them in one quiet line under
  // its head, the cost alone on it.
  const chips: ChipSet = {
    durations: insidePeek ? facets.stamps : [],
    ...(costLabel ? { cost: costLabel } : {}),
    facts: insidePeek ? [...effectiveHeaderStats, ...facets.facts] : [],
    tags: insidePeek ? facets.tags : []
  }
  const line = insidePeek || onPage ? [] : cardLine(cells, facets, effectiveHeaderStats, entity)
  const tree = isAction || isPattern ? undefined : treeRelationNodes(entity) // its tree's chips
  // A page's chips ride its band (`resolveEntityPageMeta`); its body keeps "Suggested".
  const hasSubLine = onPage && !!suggestedNode

  // The head's chip group carries the condition and every control, in its
  // state and last slots (C8), and the select seal on the
  // band's right (EDL Modes, R15): nothing rides the frame or sits under it.
  const slots = cardStripSlots({ controls, status })
  // A selected Card always wears the "Selected" seal. A Mini (level 2) is ring only.
  const seal = selected === undefined ? undefined : <SelectedSeal shown={selected} />

  // A card met inside another names its own Page: its name links (`CardTitleLink`).
  const interactive = !!(onCardClick || selectable || selectionRole)
  const place = { onPage, depth: depthProp, insidePeek, interactive }
  const titleContent = namesOwnPage(place) ? (
    <CardTitleLink entity={entity} title={name} inPeek={insidePeek} pattern={pattern} />
  ) : undefined

  // Every framed card wears the cut-out head (its overflow, C2b); a Page has
  // its chapter band (`CardPage`), so this is never called on a page.
  const header = (overflow: 'body' | 'more') => (
    <CardHead
      title={name}
      titleContent={titleContent}
      kind={kind}
      fill={fill}
      titleAs={titleAs}
      bandColor={bandColor}
      titleColor={bandColor ? BAND_FOREGROUND[onBand] : undefined}
      numeral={numeral}
      chips={
        <Chips
          chips={chips}
          size="mini"
          marks={[...labelChips(labelProps, 'mini'), suggestedNode]}
          nodes={tree}
          state={slots.state.length > 0 ? slots.state : undefined}
        />
      }
      controls={slots.controls.length > 0 ? slots.controls : undefined}
      affordance={seal}
      grain={grain}
      overflow={overflow}
    />
  )

  const rendersFooter = depth === 0

  // BODY — the prose, the inline actions, the table, the guide, the pattern
  // section and the nested groups (`cardBodyProse.tsx`, `cardSections.tsx`).
  const bodyInput: CardBodyInput = {
    data,
    entity,
    schemaName,
    pattern,
    entityName,
    resolvedChassisName,
    size,
    depth,
    compact,
    onPage,
    readable,
    isAction,
    isDown,
    isTitanicMeta,
    isLegalStartingPatternCard,
    hasSubLine,
    asideLeadRequested,
    asideExtraContent,
    tone,
    hide,
    foldedAction,
    titanicBodyContent,
    leadHint: hintText,
    assetUrl,
    assetSrcSet,
    assetBare,
    effTechLevel,
    dataValueBonuses,
    entityChoices,
    sectionAs,
    shownProse,
    parentSeal,
    droneLoadout,
    scalingParent,
    selections,
    onSelectionChange,
    afterExtraContent,
    showChassisAbility,
    NestedCard: ReferenceEntityCardInner
  }
  const resolved = resolveBodyProse(bodyInput)
  const { chassisAbilityEntities, gridActions, titanicActions, patternList, nestedHost } = resolved
  const {
    rollTableNode,
    guideStepsNode,
    heroNode,
    bodyHasContent,
    bodyContent,
    body,
    actionsNode,
    patternSection,
    pageLoadout,
    nestedGroupsNode
  } = resolveCardSections(bodyInput, resolved)

  // A PAGE: the card's parts laid out as a page (`CardPage`).
  if (onPage) {
    return (
      <CardPage
        entity={entity}
        schemaName={schemaName}
        hero={hero ?? heroNode}
        leadActions={hide?.actions && !showChassisAbility ? [] : chassisAbilityEntities}
        otherActions={hide?.actions ? [] : [...gridActions, ...titanicActions]}
        actionSeal={isCrawler(entity) ? CRAWLER_ABILITY_SEAL : undefined}
        subLine={
          (subtitleExtra || hasSubLine) && (
            <PageSubLine extra={subtitleExtra}>{suggestedNode}</PageSubLine>
          )
        }
        body={bodyHasContent ? bodyContent : null}
        // A body that holds choices is rules, not a description.
        bodyRules={entityChoices.length > 0 && !hide?.choices}
        opening={patternSection}
        loadout={<PatternLoadoutRows groups={pageLoadout} as={sectionAs} host={nestedHost} />}
        bodyLabel={patternBodyLabel(resolvedChassisName ?? entityName, pattern)}
        table={rollTableNode}
        guide={guideStepsNode}
        sections={nestedGroupsNode}
        patterns={hide?.patterns ? [] : patternList}
        patternsTab={patternsTab}
        lead={leadExtraContent}
        mainLead={mainLeadExtraContent}
        after={afterExtraContent}
        aside={asideExtraContent}
        sectionAs={sectionAs}
        action={{
          NestedCard: ReferenceEntityCardInner,
          hostDown: isDown,
          hostName: entityName,
          chassisName: resolvedChassisName
        }}
      />
    )
  }

  const after = [afterExtraContent, rendersFooter, !hide?.patterns && patternList.length]
  const under = [
    line.length,
    subtitleExtra,
    body,
    rollTableNode,
    patternSection,
    actionsNode,
    nestedGroupsNode
  ]
  const lone = !depth && ![...under, ...after].some(Boolean) // +MORE alone, nested a body (C2b)
  // A Peek opened from a card below Full, or nested in one, is a Mini (E23).
  return (
    <PeekSizeContext.Provider value={compact ? 'mini' : 'compact'}>
      <CardOuter {...outer}>
        {/* Paper, radius and clip are `.su-ec-frame` (ADR-046), weight, dash and band ours. */}
        <div className="su-ec-frame" style={frameStyle}>
          {!hide?.head && header(lone ? 'more' : 'body')}
          {!hide?.head && line.length > 0 && (
            <div style={{ padding: `${space[8]} ${compact ? space[12] : space[14]} 0` }}>
              <FactLine parts={line} linkable={!interactive} />
            </div>
          )}
          {/* SLOT: subtitleExtra — an extra line under the header (absent ⇒ nothing). */}
          {subtitleExtra && (
            <div style={{ padding: `${space[4]} ${compact ? space[12] : space[14]} 0` }}>
              {subtitleExtra}
            </div>
          )}
          {body}
          <CardLead
            bare={!subtitleExtra && !body && line.length === 0}
            nested={!!(actionsNode || nestedGroupsNode)}
            table={rollTableNode}
            size={size}
          />
          {patternSection}
          {actionsNode}
          {nestedGroupsNode}
          {/* BASIC CHASSIS → its patterns as Minis. */}
          {!hide?.patterns && patternList.length > 0 && (
            <CardStack size={size}>
              <PatternList
                chassis={entity}
                chassisName={entityName}
                patterns={patternList}
                depth={depth + 1}
                hostDown={isDown}
                NestedCard={ReferenceEntityCardInner}
              />
            </CardStack>
          )}
          {/* SLOT: afterExtraContent — trailing body content (absent ⇒ nothing). */}
          {afterExtraContent && (
            <div style={{ padding: compact ? space[12] : `${space[12]} ${space[14]}` }}>
              {afterExtraContent}
            </div>
          )}
          {/* FOOTER — a Peek's wears the header band. */}
          {rendersFooter ? (
            // USER-MADE (ruleset §3.9): the credit is the maker, never a page.
            <EntityCardIdentityFooter
              // Every printing on the one line, on every foot (ruleset Source 2).
              provenance={userMade ? undefined : provenance}
              footMeta={footMeta}
              outwardBooks={referenceLinks && !insidePeek && !userMade}
              linkBooks={!insidePeek}
              size={size}
              credit={userMade ? madeByCredit(madeBy) : undefined}
              band={{ onBand, bandColor }}
              grain={grain}
            />
          ) : null}
        </div>
      </CardOuter>
    </PeekSizeContext.Provider>
  )
}

/** Public wrapper props: the canonical card props with a nullable `data`. */
export type ReferenceEntityCardWrapperProps = Omit<ReferenceEntityCardProps, 'data'> & {
  data: ReferenceCardEntity | undefined
}

/**
 * `ReferenceEntityCard` — the public entry point for rendering a reference
 * entity. It takes the card's `size` (default `full`), renders nothing for a
 * null `data`, and greys the header for a damaged or
 * destroyed `status`. The recursive card body is `ReferenceEntityCardInner`.
 */
export function ReferenceEntityCard({
  data,
  texture,
  ...rest
}: ReferenceEntityCardWrapperProps): ReactNode {
  if (!data) return null
  const inner = <ReferenceEntityCardInner data={data} {...rest} />
  // A card that is the pick is the one control in its frame (`PickSurface`).
  const card = rest.selectionRole ? <PickSurface>{inner}</PickSurface> : inner
  // `texture={false}` holds for every nested card and form (the surface, E13).
  if (texture === undefined) return card
  return <EntitySurfaceProvider value={{ texture }}>{card}</EntitySurfaceProvider>
}
