import { SIGN_IN_PAGES } from '../../lib/auth/paths'
import { signUpHref } from '../../lib/auth/signUpHref'
import { unionBarCopy } from '../../messages/components-union-bar'
import { Button } from '../index'

type CreateAccountLinkProps = {
  /** The bar's outlined look (`su-union-bar__action`), or the drawer's. */
  className?: string
  variant?: 'ghost' | 'default'
}

/**
 * Create account, beside every Sign in, as on every Kith.town site: this
 * site's own page for a new Kith.town account (`/sign-up/`). A site path,
 * loaded as a document. The press takes the page it was on along (`?to=`), as
 * Sign in does, so a build is there to come back to; the served address has
 * none, since the page is one HTML for every reader. A served page's own copy
 * is watched for (`watchCreateAccount`).
 */
export function CreateAccountLink({ className, variant = 'ghost' }: CreateAccountLinkProps) {
  return (
    <Button
      href={SIGN_IN_PAGES.signUp}
      linkAs="a"
      variant={variant}
      size="compact"
      data-create-account=""
      onClick={e => e.currentTarget.setAttribute('href', signUpHref(window.location))}
      {...(className ? { className } : {})}
    >
      {unionBarCopy('createAccount')}
    </Button>
  )
}
