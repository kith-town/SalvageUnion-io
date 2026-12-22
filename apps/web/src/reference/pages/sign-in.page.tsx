/**
 * `/sign-in/`, `/sign-up/` and `/reset-password/` — this site's own sign-in
 * pages, in its look and on its address. The account is a Kith.town account
 * (`SignInIsland`): "Sign in" signs in at once when the visitor is already
 * signed in on Kith.town, and lands here otherwise (`worker/auth` `ownSignIn`).
 * The band says what the page is, so the element's own heading stands down
 * where they would say the same (`.su-sign-in`). Never indexed.
 */

import type { SignInView } from 'kithtown/kith/ui/react/sign-in'
import { Box, ChapterBand } from '../../components/index'
import { PAGE_MEASURE } from '../../lib/pageMeasure'
import { pageTitle } from '../../lib/pageTitle'
import { pagesCopy } from '../../messages/reference-pages'
import { Island } from '../../runtime/Island'
import type { PageModule, PageResult } from '../types'

function pageFor(view: SignInView, title: string): () => PageResult {
  return () => ({
    meta: {
      title: pageTitle(title),
      description: pagesCopy('signInDescription'),
      noindex: true
    },
    children: (
      <div className="su-front">
        <ChapterBand tone="ink" measure={PAGE_MEASURE}>
          {title}
        </ChapterBand>
        <div className="su-page-body su-sign-in">
          <Box frameColor="var(--color-ink)">
            <Island name="SignInIsland" client="only" props={{ view }} />
          </Box>
          <p className="su-sign-in__note">{pagesCopy('signInNote')}</p>
        </div>
      </div>
    )
  })
}

export const signInPage: PageModule = {
  pattern: '/sign-in',
  page: pageFor('sign-in', pagesCopy('signInTitle'))
}
export const signUpPage: PageModule = {
  pattern: '/sign-up',
  page: pageFor('sign-up', pagesCopy('signUpTitle'))
}
export const resetPasswordPage: PageModule = {
  pattern: '/reset-password',
  page: pageFor('reset', pagesCopy('resetPasswordTitle'))
}
