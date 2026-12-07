import { useQuery } from '@tanstack/react-query'

import { farmerLabel } from '@/components/farmer-cell'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { apiRequest, getErrorMessage } from '@/lib/api'
import type { AdminDeal } from '@/lib/deals'
import { formatSubmittedAt } from '@/lib/format'
import { queryKeys } from '@/lib/queries'

type DealEvent = {
  id: string
  eventType: string
  oldValues: Record<string, unknown> | null
  newValues: Record<string, unknown> | null
  reason: string | null
  actorType: string
  actorId: string | null
  createdAt: string
}

type DealEventsResponse = {
  dealId: string
  offerId: string
  events: DealEvent[]
}

function formatEventTitle(eventType: string) {
  return eventType
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

function DealEventsList({ deal }: { deal: AdminDeal }) {
  const query = useQuery({
    queryKey: queryKeys.dealEvents(deal.id),
    queryFn: ({ signal }) =>
      apiRequest<DealEventsResponse>(`/api/admin/deals/${encodeURIComponent(deal.id)}/events`, { signal }),
  })

  if (query.isPending) {
    return <p className="py-6 text-center text-sm text-muted-foreground">Loading activity…</p>
  }

  if (query.error) {
    return (
      <p className="py-4 text-sm text-destructive" role="alert">
        {getErrorMessage(query.error)}
      </p>
    )
  }

  const events = query.data?.events ?? []
  if (events.length === 0) {
    return <p className="py-6 text-center text-sm text-muted-foreground">No events recorded yet.</p>
  }

  return (
    <ol className="grid max-h-[60vh] gap-3 overflow-y-auto pr-1">
      {events.map((event) => (
        <li key={event.id} className="grid gap-1 border-b pb-3 last:border-b-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium">{formatEventTitle(event.eventType)}</span>
            <Badge variant="outline" className="text-xs">
              {event.actorType}
            </Badge>
          </div>
          {event.reason ? (
            <p className="text-xs text-foreground">{event.reason}</p>
          ) : null}
          <span className="text-xs text-muted-foreground tabular-nums">
            {formatSubmittedAt(event.createdAt)}
          </span>
        </li>
      ))}
    </ol>
  )
}

export function DealEventsDialog({ deal, onClose }: { deal: AdminDeal | null; onClose: () => void }) {
  return (
    <Dialog open={deal !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Deal activity</DialogTitle>
          <DialogDescription>
            {deal
              ? `Recorded offer and deal events for ${farmerLabel(deal)} (${deal.quantityQuintals} quintals at ₹${deal.offeredPricePerKg}/kg).`
              : ''}
          </DialogDescription>
        </DialogHeader>
        {deal ? <DealEventsList deal={deal} /> : null}
      </DialogContent>
    </Dialog>
  )
}
