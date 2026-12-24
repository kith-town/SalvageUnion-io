/**
 * loadingBands — the band each page wears while the app boots, in the app's
 * shell (`astro/pages/build/index.astro`): a signed-in reader's page, a sheet
 * or a Campaign shows its own colour from the first paint, not blank ground.
 *
 * One `<template>` a band, of which the head script draws the one the
 * document's address asks for (`loadingBandAt`) once the document is parsed, in
 * the `#main-content` block the page itself goes in. Templates, not hidden
 * markup: a band anywhere in the document paints the page's kind
 * (`unionBarMatch.ts`). The app's first render replaces it. A document that
 * opens on a signed-out view (`signedOutViews.tsx`) shows that instead.
 */

import { renderToStaticMarkup } from 'react-dom/server'
import { SIGNED_OUT_VIEW_ATTRIBUTE } from '../../src/build/account/signedOutView.model'
import { LoadingBand, LoadingSplit } from '../../src/components/shared/LoadingBand'
import type { LoadingBandShape } from '../../src/components/shared/loadingBand.model'
import { LOADING_BANDS } from '../../src/components/shared/loadingBand.model'
import { APP_BASE, RETIRED_ROOTS, SITE_ROOTS } from '../../src/lib/appBase'
import { scriptLiteral } from '../../src/lib/scriptLiteral'

/** A band's template name, which the script builds the same way. */
const nameOf = (band: LoadingBandShape) =>
  `${band.tone}-${band.acts}${band.split ? '-split' : ''}${band.under ? '-under' : ''}`

const BANDS = [
  ...new Map(LOADING_BANDS.flatMap(([, band]) => (band ? [[nameOf(band), band] as const] : [])))
]

/** The bands' templates, for the shell's `#root`. */
export function loadingBandsMarkup(): string {
  return renderToStaticMarkup(
    <>
      {BANDS.map(([name, band]) => (
        <template key={name} data-loading-band={name}>
          {'split' in band ? (
            <LoadingSplit band={band} />
          ) : (
            <main aria-busy="true">
              <LoadingBand {...band} />
            </main>
          )}
        </template>
      ))}
    </>,
    // The signed-out views are a render of their own: the same ids would
    // give two bands one key.
    { identifierPrefix: 'loading' }
  )
}

/**
 * `loadingBandAt`, as the shell's inline head script: it draws the band once
 * the templates are parsed, which is before a module script runs. It
 * follows `SIGNED_OUT_VIEW_SCRIPT`, whose mark it reads.
 * A page with no band to promise (Play's) is only marked busy, so the empty
 * shell never passes for the page.
 * `__tests__/loadingBands.test.ts` holds the two equal.
 */
export const LOADING_BAND_SCRIPT = `(function(){var d=document,p=location.pathname,b=${scriptLiteral(APP_BASE)},l=${scriptLiteral(LOADING_BANDS)},r=p===b?"/":p.indexOf(b+"/")===0?p.slice(b.length):${scriptLiteral([...SITE_ROOTS, ...RETIRED_ROOTS])}.some(function(s){return p===s||p.indexOf(s+"/")===0})?p:null,i=0;if(r===null||d.documentElement.hasAttribute(${scriptLiteral(SIGNED_OUT_VIEW_ATTRIBUTE)}))return;while(i<l.length&&!new RegExp(l[i][0]).test(r))i++;var w=l[i]&&l[i][1];d.addEventListener("readystatechange",function(){var m=d.getElementById("main-content"),t=w&&d.querySelector('template[data-loading-band="'+w.tone+"-"+w.acts+(w.split?"-split":"")+(w.under?"-under":"")+'"]');if(t)m.appendChild(t.content.cloneNode(true));else m.setAttribute("aria-busy","true")},{once:true})})()`
