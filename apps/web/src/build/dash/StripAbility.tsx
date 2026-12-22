/**
 * StripAbility — an ability's words on a sheet's strip, at four lines. More
 * opens the whole of it over the page, so reading on never moves the sheet.
 */

import type { ComponentProps } from 'react'
import { useEffect, useRef, useState } from 'react'
import type { EntityRef } from 'salvageunion-reference'
import { Content, capsLabel, Mention } from '../../components/index'
import { cn } from '../../lib/cn'
import { buildSheetCopy } from '../../messages/build-sheet'

const CAPS = capsLabel({ weight: 'inherit', tracking: 'inherit' })

export function StripAbility({
  entityRef,
  content,
  chassisName
}: {
  entityRef: EntityRef | undefined
  content: ComponentProps<typeof Content>['body']
  /** A chassis ability names its chassis by a token; this fills it. */
  chassisName?: string | undefined
}) {
  const words = useRef<HTMLDivElement>(null)
  const [cut, setCut] = useState(false)
  // Only words that overflow their lines offer More; a turned phone asks again,
  // and so do another ability's words (a changed chassis or type).
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measured when the words change
  useEffect(() => {
    const node = words.current
    if (!node) return
    const measure = () => setCut(node.scrollHeight > node.clientHeight + 1)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [content])
  return (
    <>
      <div ref={words} className="su-dash-prose" data-clamp="">
        <Content body={content} fontSize="sm" {...(chassisName ? { chassisName } : {})} />
      </div>
      {cut && (
        <p className={cn('su-mast__more', CAPS)}>
          <Mention entityRef={entityRef}>{buildSheetCopy('more')}</Mention>
        </p>
      )}
    </>
  )
}
