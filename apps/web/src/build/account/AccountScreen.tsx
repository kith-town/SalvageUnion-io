import { kithAccountSettings } from 'kithtown/kith/core'
import type { CSSProperties, ReactNode } from 'react'
import { useRef, useState } from 'react'
import { Cluster, ConfirmDialog, FieldError, SplitPage } from '../../components/app'
import {
  Button,
  EmptyState,
  Input,
  Skeleton,
  SlabSection,
  Stack,
  Text,
  tokens
} from '../../components/index'
import { Together } from '../../components/shared/Together'
import { useMe, useUpdateProfile } from '../../lib/account/accountApi'
import { deleteAccount, exportAccount } from '../../lib/auth/session'
import { useServerAction } from '../../lib/connection/useServerAction'
import { buildAccountCopy } from '../../messages/build-account'
import { useAwaited } from '../../replica/awaited'
import { isSignedIn } from '../../replica/sync'
import { useSync } from '../../replica/syncContext'
import { SignInControl } from './SignInControl'
import { useSignOut } from './useSignOut'

/** What Kith.town owns for this account: sign-ins, email and notifications, set there once. */
const KITH = kithAccountSettings('SalvageUnion.io')

/**
 * Your account (ADR-030 §6), at `/account/`: profile, export, delete.
 *
 * `/settings` redirects here, so old links and the Discord bot's still land. Your Games are their own tab, `/campaigns/`, each
 * opening a Game's page (ADR-066).
 *
 * It wears the Builder's clothes (`build/shelves/Shelves.tsx`): the ink
 * band on the workshop ground, the 75rem column, and each concern a section
 * under a solid Slab stamp, one full-width row each: what it does, then the
 * button that does it, under the words, so you read before you press.
 *
 * What remains lives on one page deliberately. Holding somebody's Discord
 * identity creates obligations — let me see it, let me correct it, let me take
 * it away, let me erase it — and splitting those across surfaces is how one of
 * them quietly never ships.
 */

/** A concern's controls and notes, 12px apart under its stamp. */
const BODY = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[12]
} satisfies CSSProperties

/** What a concern says: upright, at the reading measure. */
const NOTE = { margin: 0, maxWidth: '65ch' } satisfies CSSProperties

const FINAL = { ...NOTE, fontWeight: tokens.weight.bold } satisfies CSSProperties

const GROW = { flex: '1 1 12rem', maxWidth: '24rem', minWidth: 0 } satisfies CSSProperties

/** The Builder's action type: uppercase display face at page-action height. */
const ACTION = 'su-shelves-action'

/** Save `file` as `filename`, from the page: the export is fetched first, so a refusal is said, never saved. */
function saveFile(filename: string, file: Blob): void {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  // Later, not at once: some browsers drop a download whose address is already gone.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

type SectionProps = { id: string; title: string; children: ReactNode }

/** One concern: its stamp, which also names the region, then its notes and controls. */
function Section({ id, title, children }: SectionProps) {
  return (
    <SlabSection as="h2" id={id} title={title} bodyStyle={BODY}>
      {children}
    </SlabSection>
  )
}

function SignedInAccount() {
  const me = useMe()
  const away = useSync().status !== 'live'
  const save = useServerAction(useUpdateProfile(), {
    failure: buildAccountCopy('displayNameNotSaved')
  })
  const exported = useServerAction(exportAccount, {
    failure: buildAccountCopy('dataNotGathered'),
    reads: true
  })
  const erase = useServerAction(deleteAccount, {
    failure: buildAccountCopy('accountNotDeleted')
  })

  const [name, setName] = useState<string | null>(null)
  // The answer to Save: said once it is kept, taken back when the name is typed in again.
  const [saved, setSaved] = useState(false)
  const [confirming, setConfirming] = useState(false)
  // The words a failed deletion was given (`useServerAction`), for the dialog,
  // which holds the failure on itself (ruleset §3.1: destruction behind
  // `ConfirmDialog`).
  const eraseFailure = useRef('')
  const leave = useSignOut({ accountGone: true })

  if (me === undefined) return <Skeleton shape="rows" label={buildAccountCopy('yourAccount')} />
  if (me === null)
    return <EmptyState variant="quiet" body={buildAccountCopy('noAccountIsHeldFor')} />

  const value = name ?? me.displayName ?? ''
  const saveName = () => {
    setSaved(false)
    void save.run({ displayName: value }).then(answer => setSaved(answer.ok))
  }

  return (
    <Stack gap={32}>
      {away && (
        <EmptyState variant="quiet" body={buildAccountCopy('yourAccountIsUnreachableRight')} />
      )}
      <Section id="account-name" title={buildAccountCopy('displayName')}>
        <Text variant="body" style={NOTE}>
          {buildAccountCopy('displayNameHint')}
        </Text>
        {/* No `Field` wrapper: the stamp already reads "Display name". */}
        <Cluster gap={8}>
          <Input
            aria-label={buildAccountCopy('displayName')}
            placeholder={buildAccountCopy('yourAccountName')}
            style={GROW}
            value={value}
            onChange={e => {
              setSaved(false)
              setName(e.target.value)
            }}
            // Enter saves, as Save does (r5 C4).
            onKeyDown={e => {
              if (e.key !== 'Enter' || save.pending || away) return
              e.preventDefault()
              saveName()
            }}
          />
          <Button
            variant="primary"
            size="full"
            className={ACTION}
            disabled={save.pending || away}
            onClick={saveName}
          >
            {save.pending ? buildAccountCopy('saving') : buildAccountCopy('save')}
          </Button>
        </Cluster>
        <FieldError>{save.error}</FieldError>
        <Text as="p" variant="body" role="status" style={NOTE}>
          {saved ? buildAccountCopy('saved') : ''}
        </Text>
      </Section>

      <Section id="account-kith" title={KITH.heading}>
        <Text variant="body" style={NOTE}>
          {KITH.body}
        </Text>
        <Cluster gap={8}>
          <Button className={ACTION} href={KITH.href}>
            {KITH.label}
          </Button>
        </Cluster>
      </Section>

      <Section id="account-data" title={buildAccountCopy('yourData')}>
        <Text variant="body" style={NOTE}>
          {buildAccountCopy('everythingYouOwnCrewmatesCharacters')}{' '}
          {buildAccountCopy('dataIsNotABackup')}
        </Text>
        <Cluster gap={8}>
          {/* Sign-in's export (`GET /auth/export-account`), fetched then saved. */}
          <Button
            className={ACTION}
            disabled={exported.pending || away}
            onClick={() =>
              void exported.run().then(answer => {
                if (answer.ok) saveFile('salvageunion-account-export.json', answer.value)
              })
            }
          >
            {buildAccountCopy('downloadMyData')}
          </Button>
        </Cluster>
        <FieldError>{exported.error}</FieldError>
      </Section>

      <Section id="account-delete" title={buildAccountCopy('deleteAccount')}>
        <Text variant="body" style={NOTE}>
          {buildAccountCopy('deletesYourPilotsAndMechs')}
        </Text>
        <Text variant="body" style={FINAL}>
          {buildAccountCopy('cannotBeUndone')}
        </Text>
        <Cluster gap={8}>
          <Button className={ACTION} disabled={away} onClick={() => setConfirming(true)}>
            {buildAccountCopy('deleteMyAccount')}
          </Button>
        </Cluster>
        <ConfirmDialog
          open={confirming}
          onOpenChange={open => {
            if (!open) erase.clearError()
            setConfirming(open)
          }}
          title={buildAccountCopy('deleteYourAccount')}
          tone="danger"
          loss={{
            gone: buildAccountCopy('yourAccountTakes'),
            kept: buildAccountCopy('yourAccountLeaves')
          }}
          confirmLabel={buildAccountCopy('permanentlyDelete')}
          pendingLabel={buildAccountCopy('deleting')}
          onConfirm={async () => {
            const result = await erase.run()
            if (!result.ok) {
              eraseFailure.current = result.error
              throw new Error('The account was not deleted')
            }
            // The Worker ended every session with the account; this clears the
            // device's hint as any sign-out does.
            await leave()
          }}
          describeError={() => eraseFailure.current}
        />
      </Section>
    </Stack>
  )
}

/** Nobody is known to be here yet: neither the account nor the way in is drawn. */
function AccountUnread() {
  useAwaited(true)
  return <Skeleton shape="rows" label={buildAccountCopy('yourAccount')} />
}

function AccountBody() {
  const { status } = useSync()
  const me = useMe(isSignedIn(status))

  // Once read, it stays through a dropped line, with whatever is being typed in it.
  if (status === 'live' || (status === 'offline' && me != null)) return <SignedInAccount />

  if (status === 'offline') {
    return <EmptyState variant="quiet" body={buildAccountCopy('yourAccountIsUnreachableRight')} />
  }

  if (status === 'syncing') return <AccountUnread />

  return (
    <EmptyState
      variant="quiet"
      body={buildAccountCopy('youAreNotSignedIn')}
      action={<SignInControl />}
    />
  )
}

/** The page's sections, for its side half: each a jump to one, once there are any. */
function AccountContents() {
  const { status } = useSync()
  const me = useMe(isSignedIn(status))
  if (!me) return null
  const sections = [
    { id: 'account-name', label: buildAccountCopy('displayName') },
    { id: 'account-kith', label: KITH.heading },
    { id: 'account-data', label: buildAccountCopy('yourData') },
    { id: 'account-delete', label: buildAccountCopy('deleteAccount') }
  ]
  return (
    <nav aria-label={buildAccountCopy('yourAccountTitle')}>
      <ul className="su-split-page__jumps">
        {sections.map(({ id, label }) => (
          <li key={id}>
            <a href={`#${id}`}>{label}</a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

export function AccountScreen() {
  return (
    <SplitPage
      tone="ink"
      name={buildAccountCopy('yourAccountTitle')}
      sideLabel={buildAccountCopy('yourAccountTitle')}
      facts={<AccountContents />}
    >
      <Together>
        <AccountBody />
      </Together>
    </SplitPage>
  )
}
