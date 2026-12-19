import { Toggle } from '@base-ui/react/toggle'
import { ToggleGroup } from '@base-ui/react/toggle-group'
import {
  ArrowRightIcon,
  BankIcon,
  DownloadSimpleIcon,
  KanbanIcon,
  PaperPlaneTiltIcon,
  PhoneIcon,
  RowsIcon,
  TruckIcon,
} from '@phosphor-icons/react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useMemo, useState } from 'react'

import { DealWorkspacePanel } from '@/components/deal-workspace-panel'
import { FarmerAvatar } from '@/components/farmer-avatar'
import { FarmerCell, farmerLabel } from '@/components/farmer-cell'
import { RefreshStatus } from '@/components/refresh-status'
import { SearchBox } from '@/components/search-box'
import { SendToDriverDialog } from '@/components/send-to-driver-dialog'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { getErrorMessage } from '@/lib/api'
import {
  dealListQueryOptions,
  isHistoryStage,
  nextActionLabel,
  stageLabels,
  workStage,
  type AdminDeal,
  type DealsSearch,
  type DealStageFilter,
  type DealsViewMode,
} from '@/lib/deals'
import type { DispatchStopPreview } from '@/lib/drivers'
import { downloadCsv, formatDateForIndia, formatPrice, formatRupees, formatSubmittedAt } from '@/lib/format'
import { toastSuccess } from '@/lib/toast'
import { cn } from '@/lib/utils'

function dealToStop(deal: AdminDeal): DispatchStopPreview {
  return {
    dealId: deal.id,
    farmerName: deal.farmerName,
    farmerPhoneNumber: deal.farmerPhoneNumber,
    farmerVillage: deal.farmerVillage,
    farmerMandal: deal.farmerMandal,
    pickupScheduledOn: deal.pickupScheduledOn,
    pickupLocation: deal.pickupLocation,
    pickupLatitude: deal.pickupLatitude,
    pickupLongitude: deal.pickupLongitude,
    pickupMapsUrl: deal.pickupMapsUrl,
    quantityKg: deal.quantityKg,
    quantityQuintals: deal.quantityQuintals,
    dispatch: deal.dispatch,
  }
}

const VIEW_STORAGE_KEY = 'farmbridge.deals.view'

const SEGMENTED_TRAY_CLASS = 'inline-flex flex-wrap items-center gap-0.5 border bg-background p-1'

const SEGMENTED_ITEM_CLASS =
  'inline-flex items-center gap-1.5 px-2.5 py-1 text-sm font-medium text-muted-foreground transition-colors outline-none select-none hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 data-pressed:bg-secondary data-pressed:text-secondary-foreground [&_svg]:size-4 [&_svg]:shrink-0'

function readPreferredView(): DealsViewMode {
  try {
    return window.localStorage.getItem(VIEW_STORAGE_KEY) === 'list' ? 'list' : 'board'
  } catch {
    return 'board'
  }
}

function savePreferredView(view: DealsViewMode) {
  try {
    window.localStorage.setItem(VIEW_STORAGE_KEY, view)
  } catch {
    // Ignore storage errors in restricted browsing modes.
  }
}

type BoardColumnId = 'prep' | 'scheduled' | 'inspect' | 'pay'

const BOARD_COLUMNS: ReadonlyArray<{
  id: BoardColumnId
  title: string
  hint: string
  empty: string
}> = [
  {
    id: 'prep',
    title: 'Pickup prep',
    hint: 'Needs address or date',
    empty: 'All accepted deals are scheduled.',
  },
  {
    id: 'scheduled',
    title: 'Scheduled',
    hint: 'Driver pickup at farm',
    empty: 'No pickups waiting for collection.',
  },
  {
    id: 'inspect',
    title: 'To inspect',
    hint: 'Collected · heading to godown',
    empty: 'No collections waiting for inspection.',
  },
  {
    id: 'pay',
    title: 'To pay',
    hint: 'Inspected · awaiting payout',
    empty: 'No farmers waiting to be paid.',
  },
]

const ACTIVE_LIST_FILTERS: ReadonlyArray<{ stage: DealStageFilter; label: string }> = [
  { stage: 'active', label: 'All active' },
  { stage: 'prep', label: 'Pickup prep' },
  { stage: 'awaiting_collection', label: 'Scheduled' },
  { stage: 'to_inspect', label: 'To inspect' },
  { stage: 'awaiting_payment', label: 'To pay' },
]

const HISTORY_FILTERS: ReadonlyArray<{ stage: DealStageFilter; label: string }> = [
  { stage: 'closed', label: 'All history' },
  { stage: 'completed', label: 'Completed' },
  { stage: 'cancelled', label: 'Cancelled' },
]

function completedStepCount(deal: AdminDeal): number {
  if (deal.status === 'completed' || deal.paymentStatus === 'paid') return 5
  if (deal.acceptedWeightKg) return 4
  if (deal.collectedOn) return 3
  if (deal.pickupScheduledOn) return 2
  if (deal.pickupLocation) return 1
  return 0
}

/** Sums decimal strings using exact integer math at the given decimal scale (2 = paise / 0.01 qtl). */
function sumDecimalStrings(values: ReadonlyArray<string | null | undefined>, scale = 2): string {
  const factor = 10n ** BigInt(scale)
  let total = 0n
  for (const raw of values) {
    if (!raw) continue
    const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(raw.trim())
    if (!match) continue
    const [, sign, whole, frac = ''] = match
    const padded = frac.padEnd(scale, '0').slice(0, scale)
    const scaled = BigInt(whole) * factor + BigInt(padded)
    total += sign === '-' ? -scaled : scaled
  }
  const negative = total < 0n
  const abs = negative ? -total : total
  const wholePart = abs / factor
  const fracPart = (abs % factor).toString().padStart(scale, '0')
  return `${negative ? '-' : ''}${wholePart}.${fracPart}`
}

function columnRollupLabel(columnId: BoardColumnId, items: readonly AdminDeal[]): string | null {
  if (items.length === 0) return null
  if (columnId === 'pay') {
    const totalRupees = sumDecimalStrings(
      items.map((deal) => deal.outstandingAmount ?? deal.payableAmount ?? '0'),
      2,
    )
    return formatRupees(totalRupees)
  }
  const totalQuintals = sumDecimalStrings(
    items.map((deal) =>
      columnId === 'inspect' ? (deal.collectedWeightQuintals ?? deal.quantityQuintals) : deal.quantityQuintals,
    ),
    2,
  )
  return `${formatPrice(totalQuintals)} qtl`
}

function DealStageCell({ deal }: { deal: AdminDeal }) {
  const stage = workStage(deal)
  const done = completedStepCount(deal)
  return (
    <div className="grid gap-1">
      <Badge
        variant={
          stage === 'completed'
            ? 'default'
            : stage === 'cancelled' || stage === 'needs_location'
              ? 'destructive'
              : 'secondary'
        }
        className="w-fit text-[11px]"
      >
        {stageLabels[stage]}
      </Badge>
      {deal.status === 'open' ? (
        <span className="text-xs text-muted-foreground tabular-nums">Step {done} of 5</span>
      ) : null}
    </div>
  )
}

function boardColumnFor(deal: AdminDeal): BoardColumnId | null {
  const stage = workStage(deal)
  switch (stage) {
    case 'needs_location':
    case 'to_schedule':
      return 'prep'
    case 'awaiting_collection':
      return 'scheduled'
    case 'to_inspect':
      return 'inspect'
    case 'awaiting_payment':
      return 'pay'
    default:
      return null
  }
}

function DealBoardCard({
  deal,
  today,
  selected,
  onOpen,
  onDispatch,
}: {
  deal: AdminDeal
  today: string
  selected: boolean
  onOpen: (dealId: string) => void
  onDispatch: (deal: AdminDeal, mode: 'dispatch' | 'resend') => void
}) {
  const stage = workStage(deal)
  const place = [deal.farmerVillage, deal.farmerMandal].filter(Boolean).join(', ')
  const hasReschedule = deal.rescheduleRequest?.status === 'pending'
  const isOverdue = Boolean(
    stage === 'awaiting_collection' && deal.pickupScheduledOn && deal.pickupScheduledOn < today,
  )
  const isToday = Boolean(
    stage === 'awaiting_collection' && deal.pickupScheduledOn && deal.pickupScheduledOn === today,
  )
  const isStaleDispatch = Boolean(stage === 'awaiting_collection' && deal.dispatch?.isStale)
  const isUrgent = isOverdue || isStaleDispatch
  const missingBank = stage === 'awaiting_payment' && !deal.bankDetailId

  const statusBadge = hasReschedule ? (
    <Badge
      variant="outline"
      className="shrink-0 border-amber-500/50 text-amber-700 dark:text-amber-300"
    >
      Reschedule
    </Badge>
  ) : isOverdue ? (
    <Badge variant="destructive" className="shrink-0">
      Overdue
    </Badge>
  ) : isToday ? (
    <Badge className="shrink-0">Today</Badge>
  ) : stage === 'needs_location' ? (
    <Badge variant="outline" className="shrink-0 border-destructive/40 text-destructive">
      Needs address
    </Badge>
  ) : stage === 'awaiting_payment' && deal.paymentStatus === 'part_paid' ? (
    <Badge variant="secondary" className="shrink-0">
      Part paid
    </Badge>
  ) : null

  const hasInlineQuickAction =
    (stage === 'needs_location' && Boolean(deal.farmerPhoneNumber)) ||
    (stage === 'awaiting_collection' && (!deal.dispatch || deal.dispatch.isStale))

  return (
    <article
      data-selected={selected || undefined}
      className={cn(
        'group/card relative grid min-w-0 gap-2.5 border bg-card p-3.5 text-left transition-colors has-[button[data-card-primary]:focus-visible]:ring-2 has-[button[data-card-primary]:focus-visible]:ring-ring',
        selected
          ? 'border-primary bg-primary/[0.04] ring-1 ring-primary/40'
          : isUrgent
            ? 'border-destructive/50 bg-destructive/[0.03] hover:border-destructive/70 hover:bg-destructive/[0.06]'
            : hasReschedule
              ? 'border-amber-500/50 bg-amber-500/[0.04] hover:border-amber-500/70 hover:bg-amber-500/[0.07]'
              : 'hover:border-foreground/30 hover:bg-muted/30',
      )}
    >
      {/* Full-width farmer identity so long names never get crushed by status badges. */}
      <div className="flex min-w-0 items-center gap-2.5">
        <FarmerAvatar avatarUrl={deal.farmerAvatarUrl} name={deal.farmerName} size="sm" />
        <div className="min-w-0 flex-1">
          <button
            type="button"
            data-card-primary=""
            onClick={() => onOpen(deal.id)}
            className="block max-w-full cursor-pointer truncate text-left text-sm font-medium text-foreground outline-none after:absolute after:inset-0 after:content-[''] group-hover/card:text-foreground focus-visible:underline"
          >
            {farmerLabel(deal, 'Unknown farmer')}
          </button>
          <p className="truncate text-xs text-muted-foreground">{place || 'Village not provided'}</p>
        </div>
      </div>

      {/* Key deal terms + single priority status badge */}
      <div className="flex min-w-0 items-center justify-between gap-2">
        <p className="truncate text-xs text-muted-foreground tabular-nums">
          <span className="font-medium text-foreground">{deal.quantityQuintals} qtl</span> · ₹
          {deal.offeredPricePerKg}/kg
        </p>
        {statusBadge}
      </div>

      {/* Stage-specific operational signal */}
      <div className="min-w-0 border-t pt-2 text-xs tabular-nums">
        {stage === 'needs_location' ? (
          <p className="text-muted-foreground">
            Waiting on pickup address · Ready {formatDateForIndia(deal.readyOn)}
          </p>
        ) : stage === 'to_schedule' ? (
          <div className="grid min-w-0 gap-0.5">
            <p className="truncate text-foreground">{deal.pickupLocation}</p>
            <p className="text-muted-foreground">
              {deal.readyOn <= today ? 'Ready since' : 'Ready on'} {formatDateForIndia(deal.readyOn)}
            </p>
          </div>
        ) : stage === 'awaiting_collection' ? (
          <div className="grid min-w-0 gap-1">
            <p className="font-medium text-foreground">
              Pickup {deal.pickupScheduledOn ? formatDateForIndia(deal.pickupScheduledOn) : '—'}
            </p>
            {deal.rescheduleRequest?.status === 'pending' ? (
              <p className="font-medium text-amber-700 dark:text-amber-400">
                Requested → {formatDateForIndia(deal.rescheduleRequest.requestedPickupDate)}
              </p>
            ) : null}
            {deal.pickupLocation ? (
              <p className="truncate text-muted-foreground">{deal.pickupLocation}</p>
            ) : null}
            {deal.dispatch ? (
              <p
                className={`inline-flex items-center gap-1 truncate font-medium ${
                  deal.dispatch.isStale ? 'text-destructive' : 'text-primary'
                }`}
              >
                <TruckIcon className="size-3.5 shrink-0" aria-hidden />
                <span className="truncate">
                  {deal.dispatch.driverReport
                    ? `Picked up ${deal.dispatch.driverReport.weightQuintals} qtl · Confirm`
                    : deal.dispatch.isStale
                      ? `Update needed · ${deal.dispatch.driverName}`
                      : `Sent to ${deal.dispatch.driverName}`}
                </span>
              </p>
            ) : null}
          </div>
        ) : stage === 'to_inspect' ? (
          <div className="grid gap-0.5">
            <p className="font-medium text-foreground">
              Collected {deal.collectedWeightQuintals} qtl
            </p>
            <p className="text-muted-foreground">
              {deal.collectedOn ? `On ${formatDateForIndia(deal.collectedOn)}` : ''}
            </p>
          </div>
        ) : stage === 'awaiting_payment' ? (
          <div className="grid gap-0.5">
            <p className="text-sm font-medium text-foreground">
              {formatRupees(deal.outstandingAmount ?? deal.payableAmount ?? '0')}{' '}
              <span className="text-xs font-normal text-muted-foreground">to pay</span>
            </p>
            <p className="text-muted-foreground">
              {deal.paymentStatus === 'part_paid'
                ? `${formatRupees(deal.paidAmount)} of ${formatRupees(deal.payableAmount ?? '0')} paid`
                : `${deal.acceptedWeightQuintals} qtl accepted`}
              {missingBank ? (
                <span className="font-medium text-amber-700 dark:text-amber-400">
                  {' '}
                  · No bank account
                </span>
              ) : null}
            </p>
          </div>
        ) : null}
      </div>

      {/* Footer: secondary quick actions elevated above the stretched primary button */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        {stage === 'needs_location' && deal.farmerPhoneNumber ? (
          <a
            href={`tel:${deal.farmerPhoneNumber}`}
            className={cn(buttonVariants({ size: 'xs', variant: 'outline' }), 'relative z-10')}
          >
            <PhoneIcon aria-hidden />
            Call farmer
          </a>
        ) : stage === 'awaiting_collection' && !deal.dispatch ? (
          <Button
            type="button"
            size="xs"
            variant={isToday || isOverdue ? 'default' : 'outline'}
            className="relative z-10"
            onClick={() => onDispatch(deal, 'dispatch')}
          >
            <PaperPlaneTiltIcon aria-hidden />
            Send to driver
          </Button>
        ) : stage === 'awaiting_collection' && deal.dispatch?.isStale ? (
          <Button
            type="button"
            size="xs"
            variant="destructive"
            className="relative z-10"
            onClick={() => onDispatch(deal, 'resend')}
          >
            <PaperPlaneTiltIcon aria-hidden />
            Update driver
          </Button>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-primary group-hover/card:underline">
            {nextActionLabel(deal)}
            <ArrowRightIcon
              className="size-3.5 transition-transform group-hover/card:translate-x-0.5"
              aria-hidden
            />
          </span>
        )}
        {hasInlineQuickAction ? (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground group-hover/card:text-foreground">
            {stage === 'needs_location' ? 'Open' : 'Record'}
            <ArrowRightIcon
              className="size-3 transition-transform group-hover/card:translate-x-0.5"
              aria-hidden
            />
          </span>
        ) : null}
      </div>
    </article>
  )
}

function BoardSkeleton() {
  return (
    <div
      className="grid grid-cols-1 items-start gap-4 sm:grid-flow-col sm:auto-cols-[minmax(18.5rem,1fr)] sm:overflow-x-auto sm:pb-2 xl:grid-flow-row xl:grid-cols-4 xl:overflow-visible xl:pb-0"
      aria-label="Loading deals board"
      aria-busy="true"
    >
      {BOARD_COLUMNS.map((column) => (
        <section
          key={column.id}
          className="grid min-w-0 gap-3 border bg-background/70 p-3"
        >
          <header className="grid gap-1 border-b pb-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading text-sm font-semibold">{column.title}</h2>
              <span className="h-4 w-10 animate-pulse bg-muted" />
            </div>
            <p className="text-xs text-muted-foreground">{column.hint}</p>
          </header>
          <div className="grid gap-2.5">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="grid gap-2.5 border bg-card p-3.5"
              >
                <div className="flex items-center gap-2.5">
                  <span className="size-7 animate-pulse rounded-full bg-muted" />
                  <div className="grid flex-1 gap-1.5">
                    <span className="h-3.5 w-2/3 animate-pulse bg-muted" />
                    <span className="h-3 w-1/2 animate-pulse bg-muted" />
                  </div>
                </div>
                <span className="h-3 w-1/2 animate-pulse bg-muted" />
                <div className="border-t pt-2">
                  <span className="block h-3 w-3/4 animate-pulse bg-muted" />
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

function KeyInfoCell({ deal, today }: { deal: AdminDeal; today: string }) {
  const stage = workStage(deal)
  if (stage === 'needs_location') {
    return (
      <div className="grid gap-0.5 text-xs">
        <span className="text-muted-foreground">No pickup location yet</span>
        <span className="text-muted-foreground tabular-nums">
          Ready {formatDateForIndia(deal.readyOn)}
        </span>
      </div>
    )
  }
  if (stage === 'to_schedule') {
    return (
      <div className="grid max-w-64 gap-0.5 text-xs">
        <span className="truncate font-medium">{deal.pickupLocation}</span>
        <span className="text-muted-foreground tabular-nums">
          {deal.readyOn <= today ? 'Ready since' : 'Ready on'} {formatDateForIndia(deal.readyOn)}
        </span>
      </div>
    )
  }
  if (stage === 'awaiting_collection') {
    const isOverdue = deal.pickupScheduledOn && deal.pickupScheduledOn < today
    const isToday = deal.pickupScheduledOn && deal.pickupScheduledOn === today
    return (
      <div className="grid max-w-64 gap-0.5 text-xs tabular-nums">
        <div className="flex items-center gap-1.5">
          <span className="font-medium">
            Pickup {deal.pickupScheduledOn ? formatDateForIndia(deal.pickupScheduledOn) : '—'}
          </span>
          {deal.rescheduleRequest?.status === 'pending' ? (
            <span className="font-medium text-amber-700 dark:text-amber-400">
              Reschedule → {formatDateForIndia(deal.rescheduleRequest.requestedPickupDate)}
            </span>
          ) : isOverdue ? (
            <span className="font-medium text-destructive">Overdue</span>
          ) : isToday ? (
            <span className="font-medium text-primary">Today</span>
          ) : null}
        </div>
        {deal.pickupLocation ? (
          <span className="truncate text-muted-foreground">{deal.pickupLocation}</span>
        ) : null}
        {deal.dispatch ? (
          <span
            className={`inline-flex items-center gap-1 font-medium ${
              deal.dispatch.isStale ? 'text-destructive' : 'text-primary'
            }`}
          >
            <TruckIcon className="size-3 shrink-0" aria-hidden />
            {deal.dispatch.driverReport
              ? `Picked up ${deal.dispatch.driverReport.weightQuintals} qtl · Confirm`
              : deal.dispatch.isStale
                ? `Update needed · ${deal.dispatch.driverName}`
                : `Sent to ${deal.dispatch.driverName}`}
          </span>
        ) : null}
      </div>
    )
  }
  if (stage === 'to_inspect') {
    return (
      <div className="grid gap-0.5 text-xs tabular-nums">
        <span className="font-medium">Collected {deal.collectedWeightQuintals} qtl</span>
        <span className="text-muted-foreground">
          On {deal.collectedOn ? formatDateForIndia(deal.collectedOn) : '—'}
        </span>
      </div>
    )
  }
  if (stage === 'awaiting_payment') {
    return (
      <div className="grid gap-0.5 text-xs tabular-nums">
        <span className="font-medium">
          {formatRupees(deal.outstandingAmount ?? deal.payableAmount ?? '0')} to pay
        </span>
        <span className="text-muted-foreground">
          {deal.paymentStatus === 'part_paid'
            ? `${formatRupees(deal.paidAmount)} of ${formatRupees(deal.payableAmount ?? '0')} paid`
            : `${deal.acceptedWeightQuintals} qtl accepted`}
          {!deal.bankDetailId ? (
            <span className="font-medium text-amber-700 dark:text-amber-400"> · No bank account</span>
          ) : null}
        </span>
      </div>
    )
  }
  if (stage === 'completed') {
    return (
      <div className="grid gap-0.5 text-xs tabular-nums">
        <span className="font-medium text-primary">
          Paid {deal.payableAmount ? formatRupees(deal.payableAmount) : '—'}
        </span>
        <span className="text-muted-foreground">
          {deal.acceptedWeightQuintals ? `${deal.acceptedWeightQuintals} qtl accepted` : 'Completed'}
        </span>
      </div>
    )
  }
  return (
    <span className="text-xs text-muted-foreground tabular-nums">
      Accepted {formatSubmittedAt(deal.acceptedAt).split(' · ')[0]}
    </span>
  )
}

function RowAction({
  deal,
  selected,
  onOpen,
  onDispatch,
}: {
  deal: AdminDeal
  selected: boolean
  onOpen: (dealId: string) => void
  onDispatch: (deal: AdminDeal, mode: 'dispatch' | 'resend') => void
}) {
  const stage = workStage(deal)
  if (stage === 'needs_location') {
    return (
      <div className="flex items-center justify-end gap-1.5">
        {deal.farmerPhoneNumber ? (
          <a
            href={`tel:${deal.farmerPhoneNumber}`}
            className={buttonVariants({ size: 'sm', variant: 'outline' })}
          >
            <PhoneIcon aria-hidden />
            Call
          </a>
        ) : null}
        <Button size="sm" variant={selected ? 'secondary' : 'ghost'} onClick={() => onOpen(deal.id)}>
          Open
        </Button>
      </div>
    )
  }
  if (stage === 'awaiting_collection') {
    return (
      <div className="flex items-center justify-end gap-1.5">
        {!deal.dispatch ? (
          <Button size="sm" variant="outline" onClick={() => onDispatch(deal, 'dispatch')}>
            <PaperPlaneTiltIcon aria-hidden />
            Send to driver
          </Button>
        ) : deal.dispatch.isStale ? (
          <Button size="sm" variant="destructive" onClick={() => onDispatch(deal, 'resend')}>
            <PaperPlaneTiltIcon aria-hidden />
            Update driver
          </Button>
        ) : null}
        <Button size="sm" variant={selected ? 'secondary' : 'default'} onClick={() => onOpen(deal.id)}>
          {nextActionLabel(deal)}
        </Button>
      </div>
    )
  }
  if (stage === 'completed' || stage === 'cancelled' || stage === 'closed') {
    return (
      <Button size="sm" variant={selected ? 'secondary' : 'outline'} onClick={() => onOpen(deal.id)}>
        {nextActionLabel(deal)}
      </Button>
    )
  }
  return (
    <Button size="sm" variant={selected ? 'secondary' : 'default'} onClick={() => onOpen(deal.id)}>
      {stage === 'awaiting_payment' ? <BankIcon aria-hidden /> : null}
      {nextActionLabel(deal)}
    </Button>
  )
}

export function DealsPage() {
  const search = useSearch({ from: '/deals' })
  const navigate = useNavigate({ from: '/deals' })
  const [preferredView, setPreferredView] = useState<DealsViewMode>(readPreferredView)
  const [quickDispatch, setQuickDispatch] = useState<{
    deal: AdminDeal
    mode: 'dispatch' | 'resend'
  } | null>(null)

  const inHistory = isHistoryStage(search.stage)
  const hasNarrowActiveFilter =
    !inHistory &&
    (Boolean(search.due) ||
      (search.stage !== undefined && search.stage !== 'all'))

  // If the admin clicked a specific Today shortcut (e.g. Overdue pickups or Collections to inspect),
  // land on List view so the exact filtered deals are front and center; otherwise use their chosen view.
  const activeView: DealsViewMode = inHistory
    ? 'list'
    : search.view ?? (hasNarrowActiveFilter ? 'list' : preferredView)

  const queryStage: DealStageFilter = inHistory
    ? (search.stage ?? 'closed')
    : activeView === 'board'
      ? 'active'
      : (search.stage ?? 'active')

  const dealsQuery = useQuery({
    ...dealListQueryOptions(search, {
      stageOverride: activeView === 'board' && !inHistory ? 'active' : undefined,
      limit: activeView === 'board' && !inHistory ? 100 : undefined,
    }),
    placeholderData: keepPreviousData,
  })
  const list = dealsQuery.data
  const deals = useMemo(() => list?.deals ?? [], [list?.deals])

  // Replaces the history entry, so Back leaves the page instead of undoing every filter click.
  function updateSearch(patch: Partial<DealsSearch>) {
    void navigate({
      to: '/deals',
      search: (current) => ({ ...current, ...patch }),
      replace: true,
      resetScroll: false,
    })
  }

  function switchView(nextView: DealsViewMode) {
    setPreferredView(nextView)
    savePreferredView(nextView)
    if (nextView === 'board') {
      // Switching to Board shows all active columns together.
      updateSearch({ view: 'board', stage: undefined, due: undefined, offset: undefined })
    } else {
      updateSearch({ view: 'list', offset: undefined })
    }
  }

  function switchMode(mode: 'active' | 'history') {
    if (mode === 'history') {
      updateSearch({ stage: 'closed', view: undefined, due: undefined, offset: undefined })
    } else {
      updateSearch({ stage: undefined, view: preferredView, due: undefined, offset: undefined })
    }
  }

  // Group active deals into the 4 operational board columns, sorted by urgency within each column.
  const boardColumns = useMemo(() => {
    const groups: Record<BoardColumnId, AdminDeal[]> = {
      prep: [],
      scheduled: [],
      inspect: [],
      pay: [],
    }
    for (const deal of deals) {
      const col = boardColumnFor(deal)
      if (col) groups[col].push(deal)
    }
    // Prep: actionable "to_schedule" first, then "needs_location" (waiting on farmer).
    groups.prep.sort((a, b) => {
      const aWaiting = workStage(a) === 'needs_location' ? 1 : 0
      const bWaiting = workStage(b) === 'needs_location' ? 1 : 0
      if (aWaiting !== bWaiting) return aWaiting - bWaiting
      return a.readyOn.localeCompare(b.readyOn) || a.acceptedAt.localeCompare(b.acceptedAt)
    })
    // Scheduled: earliest pickup date first (overdue -> today -> upcoming).
    groups.scheduled.sort((a, b) =>
      (a.pickupScheduledOn ?? '9999').localeCompare(b.pickupScheduledOn ?? '9999'),
    )
    // To inspect: oldest collected first.
    groups.inspect.sort((a, b) =>
      (a.collectedOn ?? '').localeCompare(b.collectedOn ?? '') || a.acceptedAt.localeCompare(b.acceptedAt),
    )
    // To pay: oldest inspected first.
    groups.pay.sort((a, b) =>
      (a.inspectedAt ?? '').localeCompare(b.inspectedAt ?? '') || a.acceptedAt.localeCompare(b.acceptedAt),
    )
    return groups
  }, [deals])

  // Flat list in board reading order so Previous/Next in the workspace panel steps sensibly.
  const orderedDeals = useMemo(
    () =>
      activeView === 'board' && !inHistory
        ? [
            ...boardColumns.prep,
            ...boardColumns.scheduled,
            ...boardColumns.inspect,
            ...boardColumns.pay,
          ]
        : deals,
    [activeView, inHistory, boardColumns, deals],
  )

  function exportDealsCsv() {
    if (!orderedDeals.length) return
    downloadCsv(
      `farmbridge-deals-${queryStage}-${list?.businessDate ?? 'export'}.csv`,
      [
        'Deal ID',
        'Stage',
        'Farmer',
        'Phone',
        'Village',
        'Mandal',
        'Price (INR/kg)',
        'Quoted (quintals)',
        'Pickup Date',
        'Collected Date',
        'Collected (quintals)',
        'Accepted (quintals)',
        'Payable (INR)',
        'Paid (INR)',
        'Outstanding (INR)',
        'Payment Status',
        'Bank Account',
      ],
      orderedDeals.map((deal) => [
        deal.id,
        stageLabels[workStage(deal)],
        farmerLabel(deal),
        deal.farmerPhoneNumber ?? '',
        deal.farmerVillage ?? '',
        deal.farmerMandal ?? '',
        deal.offeredPricePerKg,
        deal.quantityQuintals,
        deal.pickupScheduledOn ? formatDateForIndia(deal.pickupScheduledOn) : '',
        deal.collectedOn ? formatDateForIndia(deal.collectedOn) : '',
        deal.collectedWeightQuintals ?? '',
        deal.acceptedWeightQuintals ?? '',
        deal.payableAmount ?? '',
        deal.paidAmount,
        deal.outstandingAmount ?? '',
        deal.paymentStatus,
        deal.bankAccountLast4 ? `${deal.bankAccountLabel ?? ''} (••••${deal.bankAccountLast4})` : '',
      ]),
    )
    toastSuccess(`Exported ${orderedDeals.length} deals to CSV.`)
  }

  function countForFilter(stage: DealStageFilter): number | null {
    if (!list) return null
    return list.counts[stage] ?? null
  }

  const listFilters = inHistory ? HISTORY_FILTERS : ACTIVE_LIST_FILTERS
  const selectedListFilter =
    !search.due && listFilters.some((chip) => chip.stage === queryStage) ? [queryStage] : []

  return (
    <section className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="font-heading text-2xl">Deals</h1>
          <p className="text-sm text-muted-foreground">
            Track every accepted deal from pickup to payment. Click any deal to work through its next step.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" disabled={orderedDeals.length === 0} onClick={exportDealsCsv}>
            <DownloadSimpleIcon data-icon="inline-start" aria-hidden />
            Export CSV
          </Button>
          <RefreshStatus
            label="Refresh deals"
            updatedAt={dealsQuery.dataUpdatedAt}
            refreshing={dealsQuery.isFetching}
            onRefresh={() => void dealsQuery.refetch()}
          />
        </div>
      </div>

      {/* Top toolbar: Active vs History, Board vs List toggle, and global search */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            value={[inHistory ? 'history' : 'active']}
            onValueChange={(next) => {
              const mode = next[0]
              if (mode === 'active' || mode === 'history') switchMode(mode)
            }}
            aria-label="Deal status scope"
            data-cuelume-emphasis="subtle"
            className={SEGMENTED_TRAY_CLASS}
          >
            <Toggle value="active" data-cuelume-select="" className={SEGMENTED_ITEM_CLASS}>
              <span>Active</span>
              {list ? (
                <span className="text-xs text-muted-foreground tabular-nums">{list.counts.active}</span>
              ) : null}
            </Toggle>
            <Toggle value="history" data-cuelume-select="" className={SEGMENTED_ITEM_CLASS}>
              <span>History</span>
              {list ? (
                <span className="text-xs text-muted-foreground tabular-nums">{list.counts.closed}</span>
              ) : null}
            </Toggle>
          </ToggleGroup>

          {!inHistory ? (
            <ToggleGroup
              value={[activeView]}
              onValueChange={(next) => {
                const view = next[0]
                if (view === 'board' || view === 'list') switchView(view)
              }}
              aria-label="Layout view"
              data-cuelume-emphasis="subtle"
              className={SEGMENTED_TRAY_CLASS}
            >
              <Toggle value="board" data-cuelume-select="" className={SEGMENTED_ITEM_CLASS}>
                <KanbanIcon aria-hidden />
                <span>Board</span>
              </Toggle>
              <Toggle value="list" data-cuelume-select="" className={SEGMENTED_ITEM_CLASS}>
                <RowsIcon aria-hidden />
                <span>List</span>
              </Toggle>
            </ToggleGroup>
          ) : null}
        </div>

        <SearchBox
          label="Search deals by farmer"
          value={search.q ?? ''}
          onSearch={(q) => updateSearch({ q: q || undefined, offset: undefined })}
        />
      </div>

      {/* Main workspace area */}
      {activeView === 'board' && !inHistory ? (
        dealsQuery.isPending ? (
          <BoardSkeleton />
        ) : !list ? (
          <Card className="rounded-none border py-0 shadow-none ring-0">
            <div
              className="flex min-h-44 items-center justify-center gap-3 px-4 text-sm text-destructive"
              role="alert"
            >
              <span>{getErrorMessage(dealsQuery.error)}</span>
              <Button
                size="xs"
                variant="outline"
                disabled={dealsQuery.isFetching}
                onClick={() => void dealsQuery.refetch()}
              >
                Retry
              </Button>
            </div>
          </Card>
        ) : (
          <div
            aria-busy={dealsQuery.isPlaceholderData}
            className={dealsQuery.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}
          >
            {deals.length === 0 ? (
              <Card className="rounded-none border py-0 shadow-none ring-0">
                <div className="flex min-h-44 flex-wrap items-center justify-center gap-3 px-4 text-sm text-muted-foreground">
                  {search.q ? (
                    <>
                      <span>No active deals match “{search.q}”.</span>
                      <Button size="xs" variant="outline" onClick={() => updateSearch({ q: undefined })}>
                        Clear search
                      </Button>
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => updateSearch({ stage: 'closed', view: undefined, offset: undefined })}
                      >
                        Search in History
                      </Button>
                    </>
                  ) : (
                    'All caught up. No open deals right now.'
                  )}
                </div>
              </Card>
            ) : (
              <>
                <div className="grid grid-cols-1 items-start gap-4 sm:grid-flow-col sm:auto-cols-[minmax(18.5rem,1fr)] sm:overflow-x-auto sm:pb-2 xl:grid-flow-row xl:grid-cols-4 xl:overflow-visible xl:pb-0">
                  {BOARD_COLUMNS.map((column) => {
                    const items = boardColumns[column.id]
                    const rollup = columnRollupLabel(column.id, items)
                    return (
                      <section
                        key={column.id}
                        aria-label={column.title}
                        className="grid min-w-0 gap-3 border bg-background/70 p-3"
                      >
                        <header className="grid gap-0.5 border-b pb-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <h2 className="truncate font-heading text-sm font-semibold">{column.title}</h2>
                              <Badge variant="secondary" className="h-5 min-w-5 px-1.5 text-[11px] tabular-nums">
                                {items.length}
                              </Badge>
                            </div>
                            {rollup ? (
                              <span className="shrink-0 text-xs font-medium text-foreground tabular-nums">
                                {rollup}
                              </span>
                            ) : null}
                          </div>
                          <p className="text-xs text-muted-foreground">{column.hint}</p>
                        </header>
                        {items.length === 0 ? (
                          <p className="border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">
                            {column.empty}
                          </p>
                        ) : (
                          <div className="grid min-w-0 gap-2.5">
                            {items.map((deal) => (
                              <DealBoardCard
                                key={deal.id}
                                deal={deal}
                                today={list.businessDate}
                                selected={search.deal === deal.id}
                                onOpen={(dealId) => updateSearch({ deal: dealId })}
                                onDispatch={(target, mode) => setQuickDispatch({ deal: target, mode })}
                              />
                            ))}
                          </div>
                        )}
                      </section>
                    )
                  })}
                </div>
                {list.hasMore ? (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border bg-background px-4 py-2.5 text-xs text-muted-foreground">
                    <span className="tabular-nums">
                      Showing the first {deals.length} of {list.total} active deals on the board.
                    </span>
                    <Button size="xs" variant="outline" onClick={() => switchView('list')}>
                      Switch to List to view all
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </div>
        )
      ) : (
        <Card className="gap-0 overflow-hidden rounded-none border py-0 shadow-none ring-0">
          {/* Flush toolbar header matching Quotes page */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-6">
            <ToggleGroup
              value={selectedListFilter}
              onValueChange={(next) => {
                const nextStage = next[0] as DealStageFilter | undefined
                if (!nextStage) return
                updateSearch({
                  stage: nextStage === 'active' ? undefined : nextStage,
                  due: undefined,
                  offset: undefined,
                })
              }}
              aria-label="Filter deals by stage"
              data-cuelume-emphasis="subtle"
              className={SEGMENTED_TRAY_CLASS}
            >
              {listFilters.map((chip) => {
                const count = countForFilter(chip.stage)
                return (
                  <Toggle
                    key={chip.stage}
                    value={chip.stage}
                    data-cuelume-select=""
                    className={SEGMENTED_ITEM_CLASS}
                  >
                    <span>{chip.label}</span>
                    {count !== null ? (
                      <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
                    ) : null}
                  </Toggle>
                )
              })}
            </ToggleGroup>

            {/* Sub-filter banner when linked from Today page (overdue / today / needs_location / to_schedule) */}
            {search.due || search.stage === 'needs_location' || search.stage === 'to_schedule' ? (
              <div className="flex items-center gap-2 text-xs">
                <Badge variant={search.due === 'overdue' ? 'destructive' : 'secondary'}>
                  {search.due === 'overdue'
                    ? 'Overdue pickups only'
                    : search.due === 'today'
                      ? 'Pickups due today'
                      : search.stage === 'needs_location'
                        ? 'Waiting for location'
                        : 'To schedule'}
                </Badge>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => updateSearch({ stage: undefined, due: undefined, offset: undefined })}
                >
                  Show all active
                </Button>
              </div>
            ) : null}
          </div>

          {dealsQuery.isPending ? (
            <div className="flex min-h-44 items-center justify-center text-sm text-muted-foreground">
              Loading deals…
            </div>
          ) : !list ? (
            <div
              className="flex min-h-44 items-center justify-center gap-3 px-4 text-sm text-destructive"
              role="alert"
            >
              <span>{getErrorMessage(dealsQuery.error)}</span>
              <Button
                size="xs"
                variant="outline"
                disabled={dealsQuery.isFetching}
                onClick={() => void dealsQuery.refetch()}
              >
                Retry
              </Button>
            </div>
          ) : deals.length === 0 ? (
            <div className="flex min-h-44 flex-wrap items-center justify-center gap-3 px-4 text-sm text-muted-foreground">
              {search.q ? (
                <>
                  <span>
                    No {inHistory ? 'closed' : 'active'} deals match “{search.q}”.
                  </span>
                  <Button size="xs" variant="outline" onClick={() => updateSearch({ q: undefined })}>
                    Clear search
                  </Button>
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={() => switchMode(inHistory ? 'active' : 'history')}
                  >
                    {inHistory ? 'Search in Active deals' : 'Search in History'}
                  </Button>
                </>
              ) : inHistory ? (
                'No completed or cancelled deals here yet.'
              ) : (
                'No deals in this stage right now.'
              )}
            </div>
          ) : (
            <>
              <Table
                aria-busy={dealsQuery.isPlaceholderData}
                className={dealsQuery.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}
              >
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-4 sm:pl-6">Farmer</TableHead>
                    <TableHead>Agreed terms</TableHead>
                    <TableHead>Stage</TableHead>
                    <TableHead>Details</TableHead>
                    <TableHead className="pr-4 sm:pr-6">
                      <span className="sr-only">Next step</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {deals.map((deal) => {
                    const selected = search.deal === deal.id
                    const stage = workStage(deal)
                    const isUrgent =
                      stage === 'awaiting_collection' &&
                      (Boolean(deal.pickupScheduledOn && deal.pickupScheduledOn < list.businessDate) ||
                        Boolean(deal.dispatch?.isStale))
                    return (
                      <TableRow
                        key={deal.id}
                        data-selected={selected || undefined}
                        className={cn(
                          'cursor-pointer',
                          selected
                            ? 'bg-primary/[0.06] hover:bg-primary/[0.08]'
                            : isUrgent
                              ? 'bg-destructive/[0.03] hover:bg-destructive/[0.06]'
                              : undefined,
                        )}
                        onClick={(event) => {
                          if ((event.target as Element).closest('a, button')) return
                          updateSearch({ deal: deal.id })
                        }}
                      >
                        <TableCell className="pl-4 sm:pl-6">
                          <FarmerCell farmer={deal} compact />
                        </TableCell>
                        <TableCell className="tabular-nums">
                          <span className="font-medium">{deal.quantityQuintals} qtl</span> at ₹
                          {deal.offeredPricePerKg}/kg
                          <span className="block text-xs text-muted-foreground">
                            {deal.moisturePercent}% moisture · {deal.beanCountPer100g} beans/100g
                          </span>
                        </TableCell>
                        <TableCell>
                          <DealStageCell deal={deal} />
                        </TableCell>
                        <TableCell>
                          <KeyInfoCell deal={deal} today={list.businessDate} />
                        </TableCell>
                        <TableCell className="pr-4 text-right sm:pr-6">
                          <RowAction
                            deal={deal}
                            selected={selected}
                            onOpen={(dealId) => updateSearch({ deal: dealId })}
                            onDispatch={(target, mode) => setQuickDispatch({ deal: target, mode })}
                          />
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 sm:px-6">
                <p className="text-xs text-muted-foreground tabular-nums">
                  Showing {list.offset + 1}–{list.offset + deals.length} of {list.total}
                </p>
                {list.offset > 0 || list.hasMore ? (
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={list.offset === 0}
                      onClick={() =>
                        updateSearch({ offset: Math.max(0, list.offset - list.limit) || undefined })
                      }
                    >
                      Previous
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!list.hasMore}
                      onClick={() => updateSearch({ offset: list.offset + list.limit })}
                    >
                      Next
                    </Button>
                  </div>
                ) : null}
              </div>
            </>
          )}
        </Card>
      )}

      <DealWorkspacePanel
        dealId={search.deal}
        deals={orderedDeals}
        businessDate={list?.businessDate}
        onSelect={(deal) => updateSearch({ deal })}
      />

      <SendToDriverDialog
        open={quickDispatch !== null}
        onOpenChange={(open) => {
          if (!open) setQuickDispatch(null)
        }}
        stops={quickDispatch ? [dealToStop(quickDispatch.deal)] : []}
        businessDate={list?.businessDate}
        mode={quickDispatch?.mode ?? 'dispatch'}
      />
    </section>
  )
}
