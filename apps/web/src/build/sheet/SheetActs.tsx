import type { SheetKind } from 'game-domain/entityKinds'
import type { CSSProperties } from 'react'
import type { HeaderMenuItem } from '../../components/index'
import { Button, HeaderMenu, tokens } from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'
import { usePhone } from './usePhone'

const ACTIONS = {
  alignItems: 'center',
  display: 'flex',
  gap: tokens.space[8]
} satisfies CSSProperties

/** The bar's trailing cluster: Share (while this sheet can write) and ⋯. */
export function SheetActs({
  kind,
  menu,
  onShare,
  onMenuOpen
}: {
  kind: SheetKind
  menu: HeaderMenuItem[][]
  onShare: (() => void) | undefined
  onMenuOpen: () => void
}) {
  // Beside a name in one column there is room for the ⋯ alone, so Share is its first line.
  const phone = usePhone()
  const share =
    phone && onShare ? [[{ id: 'share', label: buildSheetCopy('share'), onSelect: onShare }]] : []
  return (
    <div style={ACTIONS}>
      {onShare && !phone && (
        <Button
          aria-label={buildSheetCopy('shareThis', { kind })}
          onClick={onShare}
          className="su-page-action"
        >
          {buildSheetCopy('share')}
        </Button>
      )}
      <HeaderMenu
        variant="overflow"
        size="compact"
        className="su-page-action"
        trigger={null}
        label={buildSheetCopy('moreActions')}
        sections={[...share, ...menu]}
        onOpenChange={open => {
          if (open) onMenuOpen()
        }}
      />
    </div>
  )
}
