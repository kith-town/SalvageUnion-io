import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { iconSize } from '../../design/tokens'
import { cn } from '../../lib/cn'
import { atomsCopy } from '../../messages/components-atoms'

/**
 * NextLabel — what a forward control says (chrome K11), the
 * mirror of `BackLabel`: the place's name ("Stats", "Step 3") and the
 * `ChevronRight` glyph after it at the line's Size, never an arrow character
 * or a sentence. Its accessible name reads "Next: <place>", the visible name
 * inside it (WCAG 2.5.3).
 *
 * Content, not a control: it goes inside the link or button that goes on.
 */
export function NextLabel({
  to,
  size = 'compact',
  said = false,
  wordClassName,
  placeClassName
}: {
  /** The place's name. */
  to: ReactNode
  /** The Size of the line the control sits on. */
  size?: keyof typeof iconSize
  /**
   * The word "Next" is drawn too ("Next: Equipment"), where the control is a
   * step on and not a link to a named page. Drawn or not, it is said once.
   */
  said?: boolean
  /** A host's class on the word, where it shows it only with room to spare. */
  wordClassName?: string
  /** A host's class on the place's name, as above. */
  placeClassName?: string
}) {
  return (
    <>
      {said ? (
        <span>
          <span className={wordClassName}>{atomsCopy('next')}</span>
          <span className={cn(wordClassName, placeClassName)}>: {to}</span>
        </span>
      ) : (
        <>
          <span className="su-sr-only">{atomsCopy('next')}: </span>
          {to}
        </>
      )}
      <ChevronRight size={iconSize[size]} aria-hidden="true" />
    </>
  )
}
