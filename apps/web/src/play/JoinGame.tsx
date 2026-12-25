import { invitePath } from 'game-domain/entityKinds'
import type { CSSProperties, FormEvent } from 'react'
import { useEffect, useId, useRef, useState } from 'react'
import { FieldError } from '../components/app'
import { Button, Field, Input, ModalShell, tokens } from '../components/index'
import { useGo } from '../components/shared/useGo'
import { signIn } from '../lib/auth/session'
import { inviteTokenFrom } from '../lib/games/inviteLink'
import { playCopy } from '../messages/play'

/** The Join dialogs' layout: the signed-in form and the signed-out words. */
const JOIN = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[12],
  margin: 0
} satisfies CSSProperties

const JOIN_TEXT = { margin: 0 } satisfies CSSProperties

const JOIN_ROW = {
  alignItems: 'flex-start',
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.space[8]
} satisfies CSSProperties

const JOIN_FIELD = {
  display: 'flex',
  flex: '1 1 14rem',
  flexDirection: 'column',
  gap: tokens.space[4],
  minWidth: 0
} satisfies CSSProperties

const JOIN_INPUT = { height: 'var(--size-compact)', width: '100%' } satisfies CSSProperties

/**
 * Join with a link: a Your Games control opening one field. Paste an invite link
 * (or the token alone) and Join opens the invite screen, which does the
 * joining. Anything that is not a link or a token says so here rather than
 * opening a dead link's page. Offline there is none, but for one already open,
 * which keeps what was pasted.
 */
export function JoinGame({ connected }: { connected: boolean }) {
  const go = useGo()
  const [open, setOpen] = useState(false)
  const [pasted, setPasted] = useState('')
  const [wrong, setWrong] = useState(false)
  // A paste on arrival lands in the only field, never on Close (MD3-04).
  const linkId = useId()
  const linkField = useRef<HTMLInputElement | null>(null)
  // The sub-nav's "Join with a link" (`/campaigns/#join`) lands here and opens it.
  // A router link changes the hash with no `hashchange`, and a second press
  // changes nothing at all, so the press itself is heard too (MD-03).
  useEffect(() => {
    if (!connected) return
    const arrive = () => {
      if (window.location.hash === '#join') setOpen(true)
    }
    const pressed = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href$="#join"]') : null
      if (link !== null) setOpen(true)
    }
    arrive()
    window.addEventListener('hashchange', arrive)
    window.addEventListener('popstate', arrive)
    document.addEventListener('click', pressed)
    return () => {
      window.removeEventListener('hashchange', arrive)
      window.removeEventListener('popstate', arrive)
      document.removeEventListener('click', pressed)
    }
  }, [connected])

  /** Shut, it leaves the address: Back through the tabs would open it again. */
  function shut() {
    setOpen(false)
    const { hash, pathname, search } = window.location
    if (hash === '#join') window.history.replaceState(window.history.state, '', pathname + search)
  }

  function join(event: FormEvent) {
    event.preventDefault()
    const token = inviteTokenFrom(pasted)
    if (token === null) {
      setWrong(true)
      return
    }
    shut()
    go(invitePath(token))
  }

  if (!connected && !open) return null
  return (
    <>
      <Button id="join" variant="default" size="full" onClick={() => setOpen(true)}>
        {playCopy('joinWithALink')}
      </Button>
      <ModalShell
        tone="campaign"
        open={open}
        onOpenChange={next => (next ? setOpen(true) : shut())}
        title={playCopy('joinAGame')}
        initialFocus={linkField}
      >
        <form style={JOIN} onSubmit={join} aria-label={playCopy('joinAGame')}>
          <Field label={playCopy('inviteLink')} htmlFor={linkId}>
            <div style={JOIN_ROW}>
              <div style={JOIN_FIELD}>
                <Input
                  ref={linkField}
                  id={linkId}
                  placeholder={playCopy('pasteAnInviteLink')}
                  value={pasted}
                  onChange={e => {
                    setPasted(e.target.value)
                    setWrong(false)
                  }}
                  style={JOIN_INPUT}
                />
                <FieldError>{wrong ? playCopy('thatIsNotAnInvite') : null}</FieldError>
              </div>
              <Button
                type="submit"
                variant="primary"
                size="compact"
                disabled={!connected || pasted.trim() === ''}
              >
                {playCopy('join')}
              </Button>
            </div>
          </Field>
        </form>
      </ModalShell>
    </>
  )
}

/** Where the sub-nav's "Join with a link" points, as a route in the app. */
const JOIN_ROUTE = '/campaigns/#join'

/**
 * Signed out there is no Join dialog to open: the sub-nav's "Join with a link"
 * opens a short panel that says what an invite link is and that joining needs
 * a sign-in, before anything leaves the site (r5 B20). Its Sign in comes back
 * to `/campaigns/#join`, where the dialog opens itself (r3 E3, MD-03). Heard
 * before the router, which would only scroll to the card that wears the id.
 */
export function JoinSignedOut() {
  const [joining, setJoining] = useState(false)
  useEffect(() => {
    const pressed = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href$="#join"]') : null
      if (link === null) return
      event.preventDefault()
      event.stopPropagation()
      setJoining(true)
    }
    document.addEventListener('click', pressed, true)
    return () => document.removeEventListener('click', pressed, true)
  }, [])
  return (
    <ModalShell
      tone="campaign"
      open={joining}
      onOpenChange={setJoining}
      title={playCopy('joinWithALink')}
    >
      <div style={JOIN}>
        <p style={JOIN_TEXT}>{playCopy('joinSignedOut')}</p>
        <div style={JOIN_ROW}>
          <Button variant="primary" size="compact" onClick={() => signIn(JOIN_ROUTE)}>
            {playCopy('joinSignIn')}
          </Button>
        </div>
      </div>
    </ModalShell>
  )
}
