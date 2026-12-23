import type { RefEntity, RefObjectAnyPattern } from 'salvageunion-reference'
import { isBioTitanPattern, isChassis } from 'salvageunion-reference'
import { ClassAbilityTree, ClassAdvancement, ClassContents } from './ClassAbilityTree'
import { classOf } from './classContents.model'
import type { NameRefIndex, PageRefIndex } from './index'
import { ReferenceEntityCard } from './index'
import { LoadoutLedger } from './LoadoutLedger'
import { ReferenceSurface } from './ReferenceSurface'
import type { SideLinkList } from './SideLinks'
import { SideLinks } from './SideLinks'

type EntityCardStaticProps = {
  item: RefEntity
  pattern?: RefObjectAnyPattern
  /** The pages its text cites (`lib/pageRefIndex.ts`), to link "p. N". */
  pageRefs?: PageRefIndex
  /** The names its prose uses (`lib/nameRefIndex.ts`), to link them. */
  nameRefs?: NameRefIndex
  /** A short list of links back the page hands it (the tables it is rolled on), under the art. */
  sideLinks?: SideLinkList
}

/**
 * The reference entity card, rendered to HTML at build time, as the body of
 * its own page (`presentation="page"`): the page's
 * `ChapterBand` carries the title and the site `Footer` the citation, so the
 * card lays out the art, the prose, the stat column and what the entity
 * carries.
 *
 * This is the same `ReferenceEntityCard` the builder app uses — NOT a
 * simplified stand-in. On the static page path it renders straight into the
 * page's static markup and ships no JS, exactly as the site header does.
 *
 * That is only possible because the SRD is a Reference surface (ADR-021): it
 * passes no `controls`, and its surface's routes (`ReferenceSurface`'s
 * `hrefFor`) put nested entities in link mode, so every affordance on the card is a navigation rather than client
 * state. `ReferenceEntityIsland` reuses this same tree, only for the cards
 * `cardNeedsHydration` flags, so the probe and the hydrated card cannot drift
 * apart.
 *
 * Callers must `await SalvageUnionReference.preload(...)` in their page module
 * before rendering this, so the ORM lookups the card makes for
 * nested entities resolve synchronously during the build.
 */
export function EntityCardStatic({
  item,
  pattern,
  pageRefs,
  nameRefs,
  sideLinks
}: EntityCardStaticProps) {
  const classEntity = classOf(item)
  return (
    <ReferenceSurface pageRefs={pageRefs} nameRefs={nameRefs}>
      <ReferenceEntityCard
        data={item}
        pattern={pattern}
        size="full"
        presentation="page"
        // On this page leads a class's Page, over its art (RR-13).
        leadExtraContent={classEntity ? <ClassContents classEntity={classEntity} /> : undefined}
        // A mech pattern opens on its loadout at a glance, with its totals.
        mainLeadExtraContent={
          pattern && isChassis(item) && !isBioTitanPattern(pattern) ? (
            <LoadoutLedger chassis={item} pattern={pattern} />
          ) : undefined
        }
        // A class's trees, then its Advancement: the page's reading, in its main track.
        afterExtraContent={
          classEntity ? (
            <>
              <ClassAbilityTree classEntity={classEntity} />
              <ClassAdvancement classEntity={classEntity} />
            </>
          ) : undefined
        }
        // The tables an entry is rolled on: a compact box under its art.
        asideExtraContent={sideLinks && <SideLinks list={sideLinks} />}
        asideLead={!!classEntity}
        // The frame's tabs: a chassis's Patterns and Homebrew.
        patternsTab={!pattern && isChassis(item)}
      />
    </ReferenceSurface>
  )
}
