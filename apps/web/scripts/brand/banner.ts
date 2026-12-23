/**
 * The profile banners, each a page `build.ts` screenshots, because the wordmark
 * is set in Barlow Semi Condensed (inlined from fontsource) and only a browser
 * sets it as the site does. The chapter colours run along the foot of both.
 *
 * - Ko-fi's cover: the SU mark and the "SALVAGE UNION.io" wordmark on the ink
 *   ground with paper flecks, under the "YOU'RE IN THE UNION NOW!" kicker.
 * - Discord's: the Typhon on pilot orange beside the wordmark. Its art is Leyline
 *   Press's, served from R2 and never in git, so neither is the banner.
 */
import { readFileSync } from 'node:fs'
import { assetDerivativeUrl } from 'salvageunion-reference/assetDerivatives'
import { color } from '../../src/design/tokens'
import { markSvg } from './mark'

const FOOT = [color.wkLine, color.pilot, color.mech, color.crawler, color.denizenBand]

/** Centred, because Ko-fi crops the cover's sides on a phone. */
export const KOFI_COVER = {
  path: 'apps/discord-bot/brand/kofi-cover.png',
  width: 1500,
  height: 500
} as const

/** 17:6, Discord's. The avatar covers the bottom left, so the title sits right. */
export const DISCORD_BANNER = {
  path: 'apps/discord-bot/brand/banner.png',
  width: 680,
  height: 240
} as const

const TYPHON = assetDerivativeUrl('https://assets.salvageunion.io/bio-titans/typhon.webp', 1760)

const WORDMARK = '<div class="word">SALVAGE<br>UNION<span class="io">.io</span></div>'

function font(weight: 700 | 800): string {
  const file = Bun.resolveSync(
    `@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-${weight}-normal.woff2`,
    import.meta.dir
  )
  const data = readFileSync(file).toString('base64')
  return `@font-face{font-family:'Barlow Semi Condensed';font-weight:${weight};src:url(data:font/woff2;base64,${data}) format('woff2')}`
}

function flecks(width: number, height: number): string {
  let seed = 11
  const next = () => {
    seed = (seed * 9301 + 49297) % 233280
    return seed / 233280
  }
  const dots: string[] = []
  for (let i = 0; i < Math.round((width * height) / 900); i++) {
    const r = (0.5 + next() * 0.9).toFixed(2)
    dots.push(
      `<circle cx="${(next() * width).toFixed(1)}" cy="${(next() * height).toFixed(1)}" r="${r}"/>`
    )
  }
  return `<svg class="flecks" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><g fill="${color.paper}" opacity="0.14">${dots.join('')}</g></svg>`
}

/** What both pages share: the fonts, the wordmark and the chapter colours along the foot. */
function page(size: { width: number; height: number }, css: string, body: string): string {
  const { width, height } = size
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${font(700)}${font(800)}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${width}px;height:${height}px;overflow:hidden}
body{position:relative;font-family:'Barlow Semi Condensed',sans-serif}
.word{font-weight:800;line-height:.9;letter-spacing:.01em}
.io{font-size:.46em;opacity:.6;font-weight:700;letter-spacing:0}
.foot{position:absolute;left:0;right:0;bottom:0;height:${Math.round(height * 0.06)}px;display:flex}
.foot i{flex:1}
${css}
</style></head><body>${body}
<div class="foot">${FOOT.map(c => `<i style="background:${c}"></i>`).join('')}</div></body></html>`
}

export function kofiCoverHtml(): string {
  const { width, height } = KOFI_COVER
  return page(
    KOFI_COVER,
    `body{background:${color.inkDeep};color:${color.paper}}
.flecks{position:absolute;inset:0}
.stage{position:absolute;inset:0 0 30px;display:flex;align-items:center;justify-content:center}
.lockup{display:flex;align-items:center;gap:40px}
.lockup svg{flex:none;display:block}
.word{font-size:118px}
.kicker{font-weight:800;font-size:34px;line-height:1.05;letter-spacing:.06em;color:${color.pilot};margin-bottom:17px}`,
    `${flecks(width, height)}<div class="stage"><div class="lockup">${markSvg({ title: '', flecks: true, px: 250 })}<div><div class="kicker">YOU’RE IN THE UNION NOW!</div>${WORDMARK}</div></div></div>`
  )
}

/** The art is drawn on white: multiplied, its white is the orange. */
export function discordBannerHtml(): string {
  return page(
    DISCORD_BANNER,
    `body{background:${color.pilot};color:${color.inkDeep}}
.art{position:absolute;left:0;top:-5px;width:532px;mix-blend-mode:multiply}
.word{position:absolute;right:22px;bottom:28px;font-size:54px;text-align:right}
.foot{border-top:3px solid ${color.inkDeep}}`,
    `<img class="art" src="${TYPHON}" alt="">${WORDMARK}`
  )
}
