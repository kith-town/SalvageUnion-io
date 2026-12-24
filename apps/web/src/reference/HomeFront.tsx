/**
 * The home page (`/`) in the split view: what the site is and the two things a
 * visit is for on the dark half, and beside it the parts of the site as tabs,
 * each a painting from the books with a line on it and one way in. A signed-in
 * reader gets the doors to their own Training Bay and Campaigns in place of the
 * two actions.
 *
 * Every part is in the page, one shown at a time (`styles/home-front.css`):
 * the one the address names (`:target`), until `public/page-tabs.js` holds the
 * open one on the frame (`data-part`) and marks its tab.
 */
import type { CSSProperties } from 'react'
import { assetUrl } from 'salvageunion-reference'
import { assetDerivativeUrl } from 'salvageunion-reference/assetDerivatives'
import type { PageTab } from '../components/index'
import { Button, CHAPTER_BAND_COLOR, capsLabel, PageTabs, SplitFrame } from '../components/index'
import { Tagline } from '../components/Tagline'
import { widthAtLeast } from '../design/breakpoint'
import { color } from '../design/tokens'
import { appPath } from '../lib/appBase'
import { cn } from '../lib/cn'
import { DISCORD_INSTALL_URL } from '../lib/constants'
import { BUY_HREF } from '../lib/docPages'
import { listingPages } from '../lib/listingEntries'
import { referenceCopy } from '../messages/reference'

type HomePart = {
  /** Its address on the page. */
  id: string
  tab: string
  /** Its tab's colour, its area's own. */
  fill: string
  /** Its ground: a painting from the books. */
  art: string
  title: string
  body: string
  act: string
  href: string
  external?: boolean
}

/**
 * A painting from the Workshop Manual's spreads, cropped clear of its printed
 * quote, in the art bucket at `hero/<name>.webp` (R2, ADR-033: artwork never
 * lives in git). One the bucket does not hold draws nothing, and the part shows
 * its ink ground.
 */
const painting = (name: string) => assetUrl(`hero/${name}.webp`)

/** What each part of the site is for. */
const HOME_PARTS: readonly HomePart[] = [
  {
    id: 'home-reference',
    tab: referenceCopy('tabReference'),
    fill: CHAPTER_BAND_COLOR.rules,
    art: painting('reference'),
    title: referenceCopy('showReference'),
    body: referenceCopy('showReferenceBody'),
    act: referenceCopy('openReference'),
    href: '/reference/'
  },
  {
    id: 'home-build',
    tab: referenceCopy('tabBuild'),
    fill: CHAPTER_BAND_COLOR.build,
    art: painting('build'),
    title: referenceCopy('showBuild'),
    body: referenceCopy('showBuildBody'),
    act: referenceCopy('openTrainingBay'),
    href: appPath('/')
  },
  {
    id: 'home-campaigns',
    tab: referenceCopy('showGames'),
    fill: CHAPTER_BAND_COLOR.play,
    art: painting('slide-union'),
    title: referenceCopy('showPlay'),
    body: referenceCopy('showPlayBody'),
    act: referenceCopy('seeCampaigns'),
    href: appPath('/campaigns/')
  },
  {
    id: 'home-discord',
    tab: referenceCopy('tabDiscord'),
    fill: color.discord,
    art: painting('slide-buggy'),
    title: referenceCopy('showDiscord'),
    body: referenceCopy('showDiscordBody'),
    act: referenceCopy('addTheBot'),
    href: DISCORD_INSTALL_URL,
    external: true
  },
  {
    id: 'home-books',
    tab: referenceCopy('tabBooks'),
    fill: CHAPTER_BAND_COLOR.mech,
    art: painting('slide-everything'),
    title: referenceCopy('showBuy'),
    body: referenceCopy('showBuyBody'),
    act: referenceCopy('buyTheGame'),
    href: BUY_HREF,
    external: true
  }
]

/** How many entries the pitch's listings hold, the Contents' own counts. */
function counts() {
  return {
    chassis: listingPages('chassis').length,
    systems: listingPages('systems').length,
    modules: listingPages('modules').length,
    tables: listingPages('roll-tables').length
  }
}

/**
 * The two things a visit is for: build, or look something up. "Look something
 * up" opens the Reference, as its link says; the Union bar's search is already
 * in view above.
 */
function HomeActs() {
  return (
    <div className="su-home-acts">
      <Button href={appPath('/')} linkAs="a" variant="primary" size="full">
        {referenceCopy('showStart')}
      </Button>
      <Button href="/reference/" linkAs="a" variant="default" size="full">
        <span className="su-home-acts__wide">{referenceCopy('showLookUp')}</span>
        <span className="su-home-acts__narrow">{referenceCopy('showLookUpShort')}</span>
      </Button>
    </div>
  )
}

/**
 * A returning reader's own doors, served out of the page and shown in the two
 * actions' place while somebody is signed in (`html[data-srd-signed-in]`): the
 * page is one HTML for every reader.
 */
function HomeYours() {
  return (
    <nav className="su-home-yours" aria-label={referenceCopy('showWelcomeBack')}>
      <p className={cn('su-home-yours__label', capsLabel())}>{referenceCopy('showWelcomeBack')}</p>
      <div className="su-home-acts">
        {/* The Campaign last opened, by name: served hidden, and filled where
            the device remembers one (`markLastGame`, the page's script). */}
        <Button
          href={appPath('/campaigns/')}
          linkAs="a"
          variant="primary"
          size="full"
          className="su-home-yours__game"
          data-last-game=""
          hidden
        />
        <Button href={appPath('/')} linkAs="a" variant="default" size="full">
          {referenceCopy('showTrainingBay')}
        </Button>
        <Button href={appPath('/campaigns/')} linkAs="a" variant="default" size="full">
          {referenceCopy('showGames')}
        </Button>
      </div>
    </nav>
  )
}

function Part({ part, first }: { part: HomePart; first: boolean }) {
  return (
    <section
      id={part.id}
      aria-labelledby={`${part.id}-title`}
      className="su-home-part"
      style={{ '--su-home-tone': part.fill } as CSSProperties}
    >
      {/* An <img>, not a background, so a phone takes the 880px derivative
          and the open part's (the page's LCP) loads first; the others wait
          until their tab is opened. */}
      <img
        className="su-home-part__art"
        src={part.art}
        srcSet={`${assetDerivativeUrl(part.art, 880)} 880w, ${assetDerivativeUrl(part.art, 1760)} 1760w, ${part.art} 2400w`}
        sizes={`${widthAtLeast('lg')} calc(100vw - 27rem), 100vw`}
        alt=""
        decoding="async"
        fetchPriority={first ? 'high' : 'low'}
        loading={first ? 'eager' : 'lazy'}
      />
      <div className="su-home-part__say">
        <h2 id={`${part.id}-title`} className={cn('su-home-part__title', capsLabel())}>
          {part.title}
        </h2>
        <p className="su-home-part__body">{part.body}</p>
        <Button
          href={part.href}
          linkAs="a"
          variant="ink"
          size="full"
          target={part.external ? '_blank' : undefined}
          // Only a link off the site drops the referrer and says it opens a tab.
          rel={part.external ? 'noopener noreferrer' : undefined}
        >
          {part.act}
          {part.external && <span className="su-sr-only"> {referenceCopy('opensInNewTab')}</span>}
        </Button>
      </div>
    </section>
  )
}

export function HomeFront() {
  const tabs: PageTab[] = HOME_PARTS.map((part, index) => ({
    label: part.tab,
    href: `#${part.id}`,
    here: index === 0,
    fill: part.fill
  }))
  return (
    <SplitFrame
      className="su-home"
      tone="ink"
      name={referenceCopy('pitchValue')}
      title={<span className="su-home-name">{referenceCopy('pitchValue')}</span>}
      facts={
        <div className="su-home-pitch">
          <p>{referenceCopy('pitchCounts', counts())}</p>
          <p>{referenceCopy('pitchFree')}</p>
        </div>
      }
      side={
        <>
          <HomeActs />
          <HomeYours />
          <Tagline />
        </>
      }
      tabs={<PageTabs label={referenceCopy('siteParts')} tabs={tabs} />}
    >
      {HOME_PARTS.map((part, index) => (
        <Part key={part.id} part={part} first={index === 0} />
      ))}
      <script defer src="/page-tabs.js" />
    </SplitFrame>
  )
}
