/**
 * "Build With This" — the deep link from an SRD entity page into the app's
 * builder, preselecting the entity: a chassis page opens the mech wizard on
 * that chassis, a class page the pilot wizard on that class, a crawler page
 * the crawler wizard on that type. The app's `/…/new` routes read the slug
 * (`apps/web/src/lib/wizard/preselect.ts`) and keep it through sign-in.
 *
 * A page's own link opens the wizard only where it would accept the pick — a
 * Tech 1 chassis, a core class, any crawler type — by the same rules its
 * pickers filter on, so the button never lands on a wizard that silently
 * ignores it. Every other chassis (higher Tech Levels, Bio-Chassis) opens a
 * Blank build of it, which takes any chassis (r5 D8). A pattern page always
 * has one (`patternBuildLinkFor`).
 *
 * A creation guide ends on its exits (`guideExitsFor`): the same wizard, unseeded,
 * the next guide, and the Starter Set.
 *
 * Every path is under the app's base (`appPath`, `appBase.ts`), as the Union bar's
 * Build link is.
 */

import type { RefEntity, RefObjectAnyPattern } from 'salvageunion-reference'
import { getEntitySlug, nameToSlug, SalvageUnionReference } from 'salvageunion-reference'
import {
  isLegalCreationChassis,
  isLegalCreationClass,
  isLegalStartingPattern
} from 'salvageunion-reference/rules'
import { referenceCopy } from '../messages/reference'
import { appPath } from './appBase'
import { itemHref } from './entityHref'

/**
 * A build link: its visible `label`, and, where the label leaves out what is
 * built, an `ariaLabel` that starts with the label and names it (WCAG 2.5.3,
 * label in name): "Build With This: a mech".
 */
export type BuildLink = { href: string; label: string; ariaLabel?: string }

/** The page action's one visible label, whatever it builds. */
const BUILD_WITH_THIS = referenceCopy('buildWithThis')

/**
 * A `/…/new` path in the app, opened straight on the guided wizard, with
 * `param` preselected when there is one.
 */
function wizardHref(path: string, preselect: Record<string, string> = {}): string {
  const search = new URLSearchParams({ mode: 'guided', ...preselect })
  return `${appPath(path)}?${search}`
}

/**
 * The app's Starter Set (`/starter`): Leyline Press's pre-generated crew, open
 * signed out — the fastest way to the table.
 */
export const STARTER_SET_HREF = appPath('/starter')

/** The page's "Build With This" link, or `null` where there is nothing to build from it. */
export function buildLinkFor(schemaId: string, item: RefEntity): BuildLink | null {
  const slug = getEntitySlug(item)
  switch (schemaId) {
    case 'chassis':
      return {
        href:
          'techLevel' in item &&
          item.techLevel !== undefined &&
          isLegalCreationChassis(item.techLevel)
            ? wizardHref('/mechs/new', { chassis: slug })
            : `${appPath('/mechs/new')}?${new URLSearchParams({ mode: 'blank', chassis: slug })}`,
        label: BUILD_WITH_THIS,
        ariaLabel: `${BUILD_WITH_THIS}: a mech`
      }
    case 'classes':
      return 'coreTrees' in item && isLegalCreationClass(item.coreTrees)
        ? {
            href: wizardHref('/pilots/new', { class: slug }),
            label: BUILD_WITH_THIS,
            ariaLabel: `${BUILD_WITH_THIS}: a pilot`
          }
        : null
    case 'crawlers':
      return {
        href: wizardHref('/crawlers/new', { type: slug }),
        label: BUILD_WITH_THIS,
        ariaLabel: `${BUILD_WITH_THIS}: a crawler`
      }
    // A denizen's page leads into the Mediator's Kit, signed in or out (r5 B19):
    // static markup, so the Reference page loads no script for it.
    case 'npcs':
    case 'squads':
    case 'creatures':
      return { href: designHref(schemaId, item), label: referenceCopy('designFromThis') }
    case 'guides': {
      // A creation guide's band opens the builder for what it creates.
      const step = CREATION_GUIDES.find(
        guide => 'guideType' in item && guide.guideType === item.guideType
      )
      return step ? { href: wizardHref(step.build.path), label: step.build.label } : null
    }
    default:
      return null
  }
}

/** The Reference kinds an encounter fields and the NPC designer starts from. */
const DENIZEN_KINDS = ['npcs', 'squads', 'creatures', 'vehicles', 'drones', 'meld', 'bio-titans']

/**
 * A denizen page's way into the Mediator's tools, shown to a signed-in reader
 * (`.su-mediator-acts`): field it in one of their encounters
 * (`/encounters/add`), or design an NPC of their own from it (`/npcs/new`).
 */
export type MediatorLinks = { add: BuildLink; design: BuildLink | null }

/** The NPC designer, started from this denizen (`/npcs/new?from=<schema>:<slug>`). */
function designHref(schemaId: string, item: RefEntity): string {
  return `${appPath('/npcs/new')}?${new URLSearchParams({ from: `${schemaId}:${getEntitySlug(item)}` })}`
}

/** The page's Mediator links, or `null` where it is no denizen. */
export function mediatorLinksFor(schemaId: string, item: RefEntity): MediatorLinks | null {
  if (!DENIZEN_KINDS.includes(schemaId)) return null
  const from = new URLSearchParams({ from: `${schemaId}:${getEntitySlug(item)}` })
  return {
    add: {
      href: `${appPath('/encounters/add')}?${from}`,
      label: referenceCopy('addToAnEncounter')
    },
    // Where the band already carries it (`buildLinkFor`), the foot does not repeat it.
    design:
      buildLinkFor(schemaId, item) === null
        ? { href: designHref(schemaId, item), label: referenceCopy('designFromThis') }
        : null
  }
}

/**
 * A pattern page's "Build With This", on every mech pattern. Signed in, its
 * press builds the Mech as printed and opens its sheet (`build=now`, r6 E6).
 * Signed out, a `legalStarting` pattern of a Tech 1 chassis opens the guided
 * wizard at its review, its loadout prefilled
 * (`/mechs/new?mode=guided&chassis=mule&pattern=hauler&build=now`); any other
 * opens New Mech on its book patterns with this one picked. A
 * Bio-Titan's pattern is no mech, so it has none.
 */
export function patternBuildLinkFor(
  schemaId: string,
  host: RefEntity,
  pattern: RefObjectAnyPattern
): BuildLink | null {
  if (schemaId !== 'chassis' || !('techLevel' in host) || host.techLevel === undefined) return null
  // `build`: signed in, the press builds the Mech and opens its sheet (r6 E6).
  const pick = {
    chassis: getEntitySlug(host),
    pattern: nameToSlug(pattern.name),
    build: 'now'
  }
  const starting =
    isLegalCreationChassis(host.techLevel) &&
    'legalStarting' in pattern &&
    isLegalStartingPattern(pattern.legalStarting)
  return {
    href: starting
      ? wizardHref('/mechs/new', pick)
      : `${appPath('/mechs/new')}?${new URLSearchParams(pick)}`,
    label: BUILD_WITH_THIS,
    ariaLabel: `${BUILD_WITH_THIS}: the ${pattern.name} mech`
  }
}

/**
 * Where a creation guide sends its reader when it ends (the book closes each
 * chapter opener on an exit arrow): into the app's wizard for what the guide
 * builds, on to the next guide in the order a new crew walks them, or straight
 * to the Starter Set.
 */
export type GuideExits = {
  build: BuildLink
  /** The next creation guide; the last of them has none. */
  next: BuildLink | null
  starterSet: BuildLink
}

/** The creation guides, by `guideType`, in the order a new crew walks them. */
const CREATION_GUIDES = [
  {
    guideType: 'character-creation',
    build: { path: '/pilots/new', label: referenceCopy('buildAPilot') }
  },
  { guideType: 'mech-creation', build: { path: '/mechs/new', label: referenceCopy('buildAMech') } },
  {
    guideType: 'crawler-creation',
    build: { path: '/crawlers/new', label: referenceCopy('buildACrawler') }
  }
] as const

/** A creation guide's exits, or `null` for any other page. */
export function guideExitsFor(schemaId: string, item: RefEntity): GuideExits | null {
  if (schemaId !== 'guides' || !('guideType' in item)) return null
  const index = CREATION_GUIDES.findIndex(guide => guide.guideType === item.guideType)
  const step = CREATION_GUIDES[index]
  if (!step) return null
  const following = CREATION_GUIDES[index + 1]
  const nextGuide = following
    ? SalvageUnionReference.findIn(
        'guides',
        guide => 'guideType' in guide && guide.guideType === following.guideType
      )
    : undefined
  return {
    build: { href: wizardHref(step.build.path), label: step.build.label },
    next: nextGuide
      ? { href: itemHref('guides', getEntitySlug(nextGuide)), label: nextGuide.name }
      : null,
    starterSet: { href: STARTER_SET_HREF, label: referenceCopy('orPlayTheStarterSet') }
  }
}
