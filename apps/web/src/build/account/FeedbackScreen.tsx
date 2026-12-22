import { useRouter } from '@tanstack/react-router'
import type { CSSProperties } from 'react'
import { useState } from 'react'
import { Cluster, FieldError, PageShell } from '../../components/app'
import {
  Button,
  ChapterBand,
  EmptyState,
  InlineRef,
  Pending,
  Segmented,
  SegmentedOption,
  Stack,
  Text,
  Textarea
} from '../../components/index'
import { CharactersLeft } from '../../components/shared/CharactersLeft'
import { useSubmitFeedback } from '../../lib/account/accountApi'
import { appPath } from '../../lib/appBase'
import { useServerAction } from '../../lib/connection/useServerAction'
import { PAGE_MEASURE } from '../../lib/pageMeasure'
import { ISSUES_URL } from '../../lib/reportIssue'
import { buildAccountCopy } from '../../messages/build-account'
import { readsHeld, useSync } from '../../replica/syncContext'
import { SignInControl } from './SignInControl'

/**
 * "Suggest or report" (ADR-057), at `/feedback/`, as on every Kith.town site:
 * a player's note, filed as a labelled issue on the public repository with no
 * name on it (`worker/shared/feedback.ts`). The page says so above the box,
 * before anybody types. Every page's foot and the account menu link here;
 * signed out, it asks for sign-in and comes back.
 */

type Kind = 'suggestion' | 'report'

/** The bounds the server holds a note to (`FEEDBACK_MIN`, `FEEDBACK_MAX`). */
const MIN = 10
const MAX = 2000

/** The form's reading column. */
const FORM = { maxWidth: '48rem' } satisfies CSSProperties
const NOTE = { margin: 0 } satisfies CSSProperties
const BOX = { width: '100%' } satisfies CSSProperties

/** This page's query with the page to file the note against, kept through the trip to sign in. */
const FROM = 'from'

/** A page of this site by its path, or none: never this page, nor the sign-in on the way to it. */
function sitePage(address: string | null | undefined): string | undefined {
  if (!address) return undefined
  const here = window.location
  try {
    const { origin, pathname } = new URL(address, here.origin)
    const self = /^\/(feedback|sign-in)(\/|$)/.test(pathname)
    return origin === here.origin && !self ? pathname : undefined
  } catch {
    // Not an address at all (`from` is anybody's to type).
    return undefined
  }
}

/**
 * The page the link here was pressed on, which the note is filed with: the one
 * carried through sign-in, `left` (the page the app left in place, from the
 * phone's drawer), or the document this one was opened from. This page when
 * there is none.
 */
function cameFrom(left: string | undefined): string {
  const { pathname, search } = window.location
  return (
    sitePage(new URLSearchParams(search).get(FROM)) ??
    sitePage(left && appPath(left)) ??
    sitePage(document.referrer) ??
    pathname
  )
}

function FeedbackForm({ page }: { page: string }) {
  const { status } = useSync()
  const submit = useServerAction(useSubmitFeedback(), {
    failure: buildAccountCopy('yourNoteCouldNotBeSent')
  })
  const [kind, setKind] = useState<Kind>('suggestion')
  const [text, setText] = useState('')
  const [short, setShort] = useState(false)
  const [sent, setSent] = useState(false)

  async function send() {
    if (text.trim().length < MIN) return setShort(true)
    setSent(false)
    const answer = await submit.run({ kind, text, page })
    if (!answer.ok) return
    setText('')
    setSent(true)
  }

  return (
    <Stack gap={12} style={FORM}>
      <p style={NOTE}>
        {buildAccountCopy('yourNoteBecomesAPublic')}{' '}
        <InlineRef href={ISSUES_URL} target="_blank" rel="noopener noreferrer">
          {buildAccountCopy('githubIssue')}
        </InlineRef>
        {buildAccountCopy('withoutYourNamePlease')}
      </p>
      <Segmented label={buildAccountCopy('kindOfNote')} size="compact">
        <SegmentedOption pressed={kind === 'suggestion'} onClick={() => setKind('suggestion')}>
          {buildAccountCopy('suggestion')}
        </SegmentedOption>
        <SegmentedOption pressed={kind === 'report'} onClick={() => setKind('report')}>
          {buildAccountCopy('reportAProblem')}
        </SegmentedOption>
      </Segmented>
      <Textarea
        aria-label={
          kind === 'report'
            ? buildAccountCopy('whatWentWrongAndWhere')
            : buildAccountCopy('yourIdea')
        }
        placeholder={
          kind === 'report'
            ? buildAccountCopy('whatWentWrongAndOnWhichPage')
            : buildAccountCopy('whatWouldYouLike')
        }
        rows={6}
        maxLength={MAX}
        style={BOX}
        value={text}
        onChange={e => {
          setShort(false)
          setSent(false)
          setText(e.target.value)
        }}
      />
      <CharactersLeft length={text.length} max={MAX} />
      <FieldError>
        {short ? buildAccountCopy('sayALittleMore', { min: MIN }) : submit.error}
      </FieldError>
      <Cluster gap={8}>
        <Button
          variant="primary"
          size="full"
          disabled={submit.pending || status !== 'live'}
          onClick={() => void send()}
        >
          {submit.pending ? buildAccountCopy('sending') : buildAccountCopy('send')}
        </Button>
      </Cluster>
      <Text as="p" variant="hint" role="status" style={NOTE}>
        {status === 'offline'
          ? buildAccountCopy('feedbackNeedsAConnection')
          : sent
            ? buildAccountCopy('feedbackThanks')
            : ''}
      </Text>
    </Stack>
  )
}

function FeedbackBody({ page }: { page: string }) {
  const { status } = useSync()
  // Offline too: a note half typed stays while the connection comes and goes.
  if (readsHeld(status)) return <FeedbackForm page={page} />
  if (status === 'syncing') return <Pending label={buildAccountCopy('yourAccount')} />
  return (
    <EmptyState
      variant="quiet"
      body={buildAccountCopy('signInToSuggestOrReport')}
      action={<SignInControl redirectTo={`/feedback?${new URLSearchParams({ [FROM]: page })}`} />}
    />
  )
}

export function FeedbackScreen() {
  // Until this page settles, the router's settled location is still the page it left.
  const router = useRouter({ warn: false })
  const [page] = useState(() => cameFrom(router?.state.resolvedLocation?.pathname))
  return (
    <PageShell
      measure={PAGE_MEASURE}
      stack={false}
      band={
        <ChapterBand tone="ink" measure={PAGE_MEASURE}>
          {buildAccountCopy('suggestOrReport')}
        </ChapterBand>
      }
    >
      <FeedbackBody page={page} />
    </PageShell>
  )
}
