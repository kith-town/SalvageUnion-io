import type { CSSProperties, ReactNode } from 'react'
import { cn } from '../../../lib/cn'
import { activateOnKey, FOCUS_RING } from '../../atoms/interaction'
import type { PeekAttrs } from '../peekContext'
import type { EntityLinkAttrs, EntityMode } from '../types'
import type { LinkTarget } from './linkTarget'

type LinkMode = Extract<EntityMode, { kind: 'link' }>

/**
 * LINK's surface: the whole form is the target — a real `<a href>` for a
 * route, a button for an opener. `attrs` lets a host list own the semantics
 * (a combobox option).
 */
export function LinkSurface({
  target,
  label,
  attrs,
  peek,
  className,
  style,
  children
}: {
  target: LinkTarget
  label: string
  attrs?: LinkMode['attrs']
  /** The Peek trigger's address (`usePeekAttrs`), on the focusable element itself. */
  peek?: PeekAttrs
  className: string
  style?: CSSProperties
  children: ReactNode
}) {
  const cls = cn(className, FOCUS_RING)
  if (target.href) {
    // An in-app path goes through the app's router link; anything else
    // (another site's page) is a plain anchor.
    const Anchor = target.linkAs && target.href.startsWith('/') ? target.linkAs : 'a'
    return (
      <Anchor
        href={target.href}
        aria-label={label}
        className={cls}
        style={style}
        {...attrs}
        {...peek}
      >
        {children}
      </Anchor>
    )
  }
  const open = target.onOpen
  const interaction: EntityLinkAttrs = open
    ? {
        role: 'button',
        tabIndex: 0,
        'aria-label': label,
        onClick: open,
        onKeyDown: activateOnKey(open)
      }
    : {}
  return (
    <div
      className={open ? cls : className}
      style={{ ...style, ...(open ? { cursor: 'pointer' } : {}) }}
      {...interaction}
      {...attrs}
      {...peek}
    >
      {children}
    </div>
  )
}
