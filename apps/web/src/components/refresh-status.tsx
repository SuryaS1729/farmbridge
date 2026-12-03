import { ArrowClockwiseIcon } from '@phosphor-icons/react'

import { Button } from '@/components/ui/button'
import { formatTimeForIndia } from '@/lib/format'

type RefreshStatusProps = {
  label: string
  /** When the data on screen was fetched, or 0 before the first load. */
  updatedAt: number
  refreshing: boolean
  onRefresh: () => void
}

/** When a polled list was last updated, with a button to refresh it now. */
export function RefreshStatus({ label, updatedAt, refreshing, onRefresh }: RefreshStatusProps) {
  return (
    <div className="flex items-center gap-1 text-sm text-muted-foreground tabular-nums">
      {updatedAt ? `Updated ${formatTimeForIndia(updatedAt)}` : null}
      <Button variant="ghost" size="icon-sm" aria-label={label} disabled={refreshing} onClick={onRefresh}>
        <ArrowClockwiseIcon className={refreshing ? 'animate-spin' : undefined} aria-hidden />
      </Button>
    </div>
  )
}
