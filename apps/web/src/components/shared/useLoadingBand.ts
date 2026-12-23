import { useActivity } from '../../activity/activityStore'
import type { LoadingBandShape } from './loadingBand.model'
import { loadingBandAt } from './loadingBand.model'

/**
 * The band of the page being opened. None in the Discord Activity: its frame's
 * address never changes, and its own pages (`ActivityHome`) draw no band.
 */
export function useLoadingBand(): LoadingBandShape | null {
  const activity = useActivity()
  return activity === null ? loadingBandAt(window.location.pathname) : null
}
