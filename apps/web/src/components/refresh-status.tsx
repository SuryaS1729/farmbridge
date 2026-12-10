import { ArrowClockwiseIcon } from '@phosphor-icons/react'
import { useEffect, useRef } from 'react'

import { Button } from '@/components/ui/button'
import { formatTimeForIndia } from '@/lib/format'
import { cue } from '@/lib/sound'

type RefreshStatusProps = {
  label: string
  /** When the data on screen was fetched, or 0 before the first load. */
  updatedAt: number
  refreshing: boolean
  onRefresh: () => void
}

/** When a polled list was last updated, with a button to refresh it now. */
export function RefreshStatus({ label, updatedAt, refreshing, onRefresh }: RefreshStatusProps) {
  const manualRefreshPending = useRef(false)
  const wasRefreshing = useRef(refreshing)

  useEffect(() => {
    if (manualRefreshPending.current && wasRefreshing.current && !refreshing) {
      manualRefreshPending.current = false
      cue('ready', { emphasis: 'subtle' })
    }
    wasRefreshing.current = refreshing
  }, [refreshing])

  return (
    <div className="flex items-center gap-1 text-sm text-muted-foreground tabular-nums">
      {updatedAt ? `Updated ${formatTimeForIndia(updatedAt)}` : null}
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={label}
        disabled={refreshing}
        data-cuelume-tap=""
        data-cuelume-emphasis="subtle"
        onClick={() => {
          manualRefreshPending.current = true
          onRefresh()
        }}
      >
        <ArrowClockwiseIcon className={refreshing ? 'animate-spin' : undefined} aria-hidden />
      </Button>
    </div>
  )
}
