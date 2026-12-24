import { useEffect, useState } from 'react'
import { widthAtLeast } from '../../design/breakpoint'
import { documentToaster, placeToasts } from './toast'
import { useToastsOnTop } from './toastPlacement'

/** A dialog that is open: its head (title, close) stands at the top. */
const DIALOG = '[role="dialog"], [role="alertdialog"]'

/** A phone, below the ladder's first rung (chrome K2). */
const PHONE = `not ${widthAtLeast('sm')}`

/**
 * Whether a dialog is open on a phone (r7 A4): its toasts then stand at the
 * foot, clear of its title and close. Read off the document, as every dialog
 * portals into it, so no dialog has to tell the toaster.
 */
function useDialogOnPhone(): boolean {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (typeof MutationObserver === 'undefined' || typeof window.matchMedia !== 'function') return
    const phone = window.matchMedia(PHONE)
    // A mutation record batch arrives once per task: one look a batch.
    const read = () => setOpen(phone.matches && document.querySelector(DIALOG) !== null)
    const watch = new MutationObserver(read)
    watch.observe(document.body, { childList: true, subtree: true })
    phone.addEventListener('change', read)
    read()
    return () => {
      watch.disconnect()
      phone.removeEventListener('change', read)
    }
  }, [])
  return open
}

/**
 * The document's one `st-toaster`, put in as it mounts (`toast.ts` makes it
 * and loads the kit's toaster for it, so the empty region has settled, and is
 * read out, by the first toast), and told where to stand. Render it only
 * through `ToasterMount`, which keeps it to one per document (chrome K5). It
 * draws nothing in the tree: the toaster is fixed in the body.
 */
export function Toaster(): null {
  // A screen may hold its toasts at the top, off its controls (`toastPlacement.ts`).
  // A dialog's head is never under a toast (r7 A4): over one, a phone's toasts stand at the foot.
  const overDialog = useDialogOnPhone()
  const onTop = useToastsOnTop() && !overDialog
  const position = onTop ? 'top-center' : 'bottom-right'
  // In the mount's own commit, so its load is not a request chained after it.
  useEffect(() => {
    documentToaster()
  }, [])
  useEffect(() => {
    placeToasts(position)
  }, [position])
  return null
}
