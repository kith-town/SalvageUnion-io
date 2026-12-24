import type { SheetKind } from 'game-domain/entityKinds'
import type { CSSProperties } from 'react'
import type { HeaderMenuItem } from '../../components/index'
import { Button, HeaderMenu, tokens } from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'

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
  return (
    <div style={ACTIONS}>
      {onShare && (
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
        sections={menu}
        onOpenChange={open => {
          if (open) onMenuOpen()
        }}
      />
    </div>
  )
}
