import { BankIcon, DotsThreeIcon, DownloadSimpleIcon, PhoneIcon } from '@phosphor-icons/react'
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useState } from 'react'

import { DatePicker } from '@/components/date-picker'
import { DealEventsDialog } from '@/components/deal-events-dialog'
import { DealPaymentDialog } from '@/components/deal-payment-dialog'
import { FarmerCell, farmerLabel } from '@/components/farmer-cell'
import { InspectionDialog } from '@/components/inspection-dialog'
import { RefreshStatus } from '@/components/refresh-status'
import { SearchBox } from '@/components/search-box'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { apiRequest, getErrorMessage } from '@/lib/api'
import {
  dealListQueryOptions,
  dealTabs,
  workStage,
  type AdminDeal,
  type DealsSearch,
  type DealTab,
  type WorkStage,
} from '@/lib/deals'
import {
  convertWeightInput,
  downloadCsv,
  formatDateForIndia,
  formatRupees,
  formatSubmittedAt,
  indianDateToIso,
} from '@/lib/format'
import { invalidateQueries, queryKeys } from '@/lib/queries'
import { toastSuccess } from '@/lib/toast'

type CollectionForm = {
  collectedOn: string
  quantity: string
  quantityUnit: 'quintal' | 'kg'
}

const stageLabels: Record<WorkStage | 'all', string> = {
  needs_location: 'Waiting for location',
  to_schedule: 'To schedule',
  awaiting_collection: 'Awaiting collection',
  to_inspect: 'To inspect',
  awaiting_payment: 'To pay',
  completed: 'Completed',
  cancelled: 'Cancelled',
  closed: 'Closed',
  all: 'All',
}

const tabs = dealTabs
/** Tabs past collection, which show the collected and accepted weight. */
const afterCollection: readonly DealTab[] = ['to_inspect', 'awaiting_payment', 'completed', 'all']
/** Tabs that show what is owed and paid. */
const withPayments: readonly DealTab[] = ['awaiting_payment', 'completed', 'all']

/** Owed and paid for an inspected deal; a dash before inspection. */
function PaymentCell({ deal }: { deal: AdminDeal }) {
  if (!deal.payableAmount) return <span className="text-muted-foreground">—</span>
  if (deal.paymentStatus === 'paid') {
    return (
      <>
        {formatRupees(deal.payableAmount)}
        <span className="block text-xs font-medium text-primary">Paid in full</span>
      </>
    )
  }
  return (
    <>
      <span className="font-medium">{formatRupees(deal.outstandingAmount ?? deal.payableAmount)}</span> to pay
      <span className="block text-xs text-muted-foreground">
        {deal.paymentStatus === 'part_paid'
          ? `${formatRupees(deal.paidAmount)} of ${formatRupees(deal.payableAmount)} paid`
          : `of ${formatRupees(deal.payableAmount)}, nothing paid yet`}
      </span>
    </>
  )
}

const emptyMessages: Record<DealTab, string> = {
  needs_location: 'Every open deal has a pickup location.',
  to_schedule: 'No pickups to schedule.',
  awaiting_collection: 'No pickups are waiting to be collected.',
  to_inspect: 'No collections are waiting for inspection.',
  awaiting_payment: 'No farmers are waiting to be paid.',
  completed: 'No deals have been fully paid yet.',
  cancelled: 'No deals have been cancelled.',
  all: 'No deals have been created yet.',
}

/** The pickup date, flagged when it needs attention. Dates are ISO, so they compare as strings. */
function PickupCell({ deal, today }: { deal: AdminDeal; today: string }) {
  const waiting = deal.stage === 'awaiting_collection'
  if (!deal.pickupScheduledOn) {
    return (
      <>
        <span className="text-muted-foreground">Not scheduled</span>
        <span className="block text-xs text-muted-foreground">
          {deal.readyOn <= today ? 'Ready since' : 'Ready on'} {formatDateForIndia(deal.readyOn)}
        </span>
      </>
    )
  }
  return (
    <>
      {formatDateForIndia(deal.pickupScheduledOn)}
      {waiting && deal.pickupScheduledOn < today ? (
        <span className="block text-xs font-medium text-destructive">Overdue</span>
      ) : waiting && deal.pickupScheduledOn === today ? (
        <span className="block text-xs font-medium text-primary">Today</span>
      ) : null}
    </>
  )
}

type DealActionsProps = {
  deal: AdminDeal
  onSchedule: (deal: AdminDeal) => void
  onCollect: (deal: AdminDeal) => void
  onInspect: (deal: AdminDeal) => void
  onPay: (deal: AdminDeal) => void
  onCancel: (deal: AdminDeal) => void
  onViewHistory: (deal: AdminDeal) => void
}

/** One main button for the deal's next step; the less common action sits in the menu. */
function DealActions({ deal, onSchedule, onCollect, onInspect, onPay, onCancel, onViewHistory }: DealActionsProps) {
  const paid = deal.paymentStatus === 'part_paid' || deal.paymentStatus === 'paid'
  const canCancel = deal.status === 'open' && !paid

  if (deal.stage === 'needs_location') {
    // A link, not a button: the farmer adds the location in the app, so the next step is to ask them.
    return (
      <div className="flex items-center justify-end gap-1">
        {deal.farmerPhoneNumber ? (
          <a href={`tel:${deal.farmerPhoneNumber}`} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
            <PhoneIcon aria-hidden />
            Call farmer
          </a>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" size="icon-sm" aria-label={`More actions for ${farmerLabel(deal)}`} />}
          >
            <DotsThreeIcon weight="bold" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto">
            <DropdownMenuItem onClick={() => onViewHistory(deal)}>View activity</DropdownMenuItem>
            {canCancel ? (
              <DropdownMenuItem variant="destructive" onClick={() => onCancel(deal)}>
                Cancel deal
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    )
  }
  const stage = workStage(deal)
  if (stage === 'to_inspect' || stage === 'awaiting_payment' || stage === 'completed') {
    return (
      <div className="flex items-center justify-end gap-1">
        {stage === 'to_inspect' ? (
          <Button size="sm" onClick={() => onInspect(deal)}>Inspect</Button>
        ) : stage === 'awaiting_payment' ? (
          <Button size="sm" onClick={() => onPay(deal)}>
            <BankIcon aria-hidden />
            Pay farmer
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={() => onPay(deal)}>Payments</Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" size="icon-sm" aria-label={`More actions for ${farmerLabel(deal)}`} />}
          >
            <DotsThreeIcon weight="bold" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto">
            {stage === 'to_inspect' ? (
              <DropdownMenuItem onClick={() => onCollect(deal)}>Edit collection</DropdownMenuItem>
            ) : stage === 'awaiting_payment' ? (
              // The amount owed can't change once money has gone out against it.
              <DropdownMenuItem disabled={paid} onClick={() => onInspect(deal)}>
                {paid ? 'Edit inspection (void payments first)' : 'Edit inspection'}
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem onClick={() => onViewHistory(deal)}>View activity</DropdownMenuItem>
            {canCancel ? (
              <DropdownMenuItem variant="destructive" onClick={() => onCancel(deal)}>
                Cancel deal
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    )
  }
  if (deal.stage === 'closed' || stage === 'cancelled') {
    return (
      <Button size="sm" variant="ghost" onClick={() => onViewHistory(deal)}>
        Activity
      </Button>
    )
  }

  const scheduled = deal.stage === 'awaiting_collection'
  return (
    <div className="flex items-center justify-end gap-1">
      <Button size="sm" onClick={() => (scheduled ? onCollect(deal) : onSchedule(deal))}>
        {scheduled ? 'Record collection' : 'Schedule pickup'}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label={`More actions for ${farmerLabel(deal)}`} />}
        >
          <DotsThreeIcon weight="bold" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          <DropdownMenuItem onClick={() => (scheduled ? onSchedule(deal) : onCollect(deal))}>
            {scheduled ? 'Reschedule pickup' : 'Record collection without scheduling'}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onViewHistory(deal)}>View activity</DropdownMenuItem>
          {canCancel ? (
            <DropdownMenuItem variant="destructive" onClick={() => onCancel(deal)}>
              Cancel deal
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

export function DealsPage() {
  const search = useSearch({ from: '/deals' })
  const navigate = useNavigate({ from: '/deals' })
  const tab: DealTab = search.stage ?? 'awaiting_collection'
  // The dialogs keep their own copy of the deal, because saving moves it out of the list on screen.
  const [pickupDeal, setPickupDeal] = useState<AdminDeal | null>(null)
  const [pickupDate, setPickupDate] = useState('')
  const [collectionDeal, setCollectionDeal] = useState<AdminDeal | null>(null)
  const [collectionForm, setCollectionForm] = useState<CollectionForm>({ collectedOn: '', quantity: '', quantityUnit: 'quintal' })
  const [dealError, setDealError] = useState<string | null>(null)
  const [inspectDeal, setInspectDeal] = useState<AdminDeal | null>(null)
  const [payDeal, setPayDeal] = useState<AdminDeal | null>(null)
  const [cancelDeal, setCancelDeal] = useState<AdminDeal | null>(null)
  const [cancelReason, setCancelReason] = useState('')
  const [historyDeal, setHistoryDeal] = useState<AdminDeal | null>(null)

  const dealsQuery = useQuery({
    ...dealListQueryOptions(search),
    // Keep the current table on screen while another stage or search loads, instead of flashing a spinner.
    placeholderData: keepPreviousData,
  })
  const list = dealsQuery.data
  const deals = list?.deals ?? []

  // Replaces the history entry, so Back leaves the page instead of undoing each change.
  function updateSearch(patch: Partial<DealsSearch>) {
    void navigate({
      to: '/deals',
      search: (current) => ({ ...current, ...patch }),
      replace: true,
      resetScroll: false,
    })
  }

  // Each mutation stays pending until the on-screen data it affects has refetched, so the table
  // never shows the old row after "Saving…" clears. ['farmers'] also covers every farmer detail page.
  const pickupMutation = useMutation({
    mutationFn: ({ dealId, pickupScheduledOn }: { dealId: string; pickupScheduledOn: string }) =>
      apiRequest(`/api/admin/deals/${dealId}/pickup-date`, { method: 'POST', body: { pickupScheduledOn } }),
    onSuccess: () => invalidateQueries(queryKeys.deals, queryKeys.farmers),
  })

  const collectionMutation = useMutation({
    mutationFn: ({ dealId, ...body }: { dealId: string } & CollectionForm) =>
      apiRequest(`/api/admin/deals/${dealId}/collection`, { method: 'POST', body }),
    onSuccess: () => invalidateQueries(queryKeys.deals, queryKeys.farmers),
  })

  const cancelMutation = useMutation({
    mutationFn: ({ dealId, reason }: { dealId: string; reason: string }) =>
      apiRequest(`/api/admin/deals/${dealId}/cancel`, { method: 'POST', body: { reason } }),
    onSuccess: () => invalidateQueries(queryKeys.deals, queryKeys.farmers),
  })

  function openCancelDialog(deal: AdminDeal) {
    setCancelReason('')
    setDealError(null)
    setCancelDeal(deal)
  }

  async function submitCancelDeal(deal: AdminDeal) {
    const reason = cancelReason.trim()
    if (!reason) {
      setDealError('Enter a reason for cancelling this deal.')
      return
    }
    setDealError(null)
    try {
      await cancelMutation.mutateAsync({ dealId: deal.id, reason })
      setCancelDeal(null)
      toastSuccess(`Deal with ${farmerLabel(deal)} cancelled.`)
    } catch (requestError) {
      setDealError(getErrorMessage(requestError))
    }
  }

  function exportDealsCsv() {
    if (!deals.length) return
    downloadCsv(
      `farmbridge-deals-${tab}-${list?.businessDate ?? 'export'}.csv`,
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
      deals.map((deal) => [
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
    toastSuccess(`Exported ${deals.length} deals to CSV.`)
  }

  // Validation messages and API errors share one message slot per area, so the
  // handlers below use mutateAsync and route failures into that slot.
  async function schedulePickupDate(deal: AdminDeal) {
    const pickupScheduledOn = indianDateToIso(pickupDate.trim())
    if (!pickupScheduledOn) {
      setDealError('Pick the pickup date.')
      return
    }
    setDealError(null)
    try {
      await pickupMutation.mutateAsync({ dealId: deal.id, pickupScheduledOn })
      setPickupDeal(null)
      toastSuccess(`Pickup from ${farmerLabel(deal)} set for ${formatDateForIndia(pickupScheduledOn)}. The farmer can see the date.`)
    } catch (requestError) {
      setDealError(getErrorMessage(requestError))
    }
  }

  function openPickupEditor(deal: AdminDeal) {
    setPickupDate(deal.pickupScheduledOn ? formatDateForIndia(deal.pickupScheduledOn) : '')
    setDealError(null)
    setPickupDeal(deal)
  }

  function openCollectionEditor(deal: AdminDeal) {
    // Quintal entries allow two decimals; fall back to kg if the saved weight needs more precision.
    const quintals = deal.collectedWeightQuintals ?? ''
    const fitsQuintals = /^\d+(?:\.\d{1,2})?$/.test(quintals) || quintals === ''
    setCollectionForm({
      // Most collections are recorded the same day, so start from today in India.
      collectedOn: formatDateForIndia(deal.collectedOn ?? list?.businessDate ?? ''),
      quantity: fitsQuintals
        ? quintals
        : (deal.collectedWeightKg ?? '').replace(/\.?0+$/, ''),
      quantityUnit: fitsQuintals ? 'quintal' : 'kg',
    })
    setDealError(null)
    setCollectionDeal(deal)
  }

  async function recordCollection(deal: AdminDeal) {
    const collectedOn = indianDateToIso(collectionForm.collectedOn.trim())
    if (!collectedOn) {
      setDealError('Pick the collection date.')
      return
    }
    const quantity = collectionForm.quantity.trim()
    if (!quantity) {
      setDealError('Enter the collected weight.')
      return
    }
    setDealError(null)
    try {
      await collectionMutation.mutateAsync({
        dealId: deal.id,
        collectedOn,
        quantity,
        quantityUnit: collectionForm.quantityUnit,
      })
      setCollectionDeal(null)
      toastSuccess(`Collection from ${farmerLabel(deal)} saved. The farmer can see it.`)
    } catch (requestError) {
      setDealError(getErrorMessage(requestError))
    }
  }

  return (
    <section className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="font-heading text-2xl">Deals</h1>
          <p className="text-sm text-muted-foreground">Schedule pickups, record collections and inspections, and pay farmers.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" disabled={deals.length === 0} onClick={exportDealsCsv}>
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

      <Card>
        <CardContent className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1" role="group" aria-label="Show deals">
              {tabs.map((item) => (
                <Button
                  key={item}
                  size="sm"
                  variant={tab === item ? 'secondary' : 'ghost'}
                  aria-pressed={tab === item}
                  onClick={() =>
                    updateSearch({
                      stage: item === 'awaiting_collection' ? undefined : item,
                      due: undefined,
                      offset: undefined,
                    })
                  }
                >
                  {stageLabels[item]}
                  {list ? <span className="text-muted-foreground tabular-nums">{list.counts[item]}</span> : null}
                </Button>
              ))}
            </div>
            <SearchBox
              label="Search deals by farmer"
              value={search.q ?? ''}
              onSearch={(q) => updateSearch({ q: q || undefined, offset: undefined })}
            />
          </div>
          {search.due ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Badge variant={search.due === 'overdue' ? 'destructive' : 'secondary'}>
                {search.due === 'overdue' ? 'Overdue pickups only' : 'Pickups scheduled for today only'}
              </Badge>
              <Button
                size="xs"
                variant="ghost"
                onClick={() => updateSearch({ due: undefined, offset: undefined })}
              >
                Show all awaiting collection
              </Button>
            </div>
          ) : null}

          {dealsQuery.isPending ? (
            <div className="flex min-h-32 items-center justify-center border border-dashed text-sm text-muted-foreground">
              Loading deals…
            </div>
          ) : !list ? (
            <div className="flex min-h-32 items-center justify-center gap-3 border border-dashed text-sm text-destructive" role="alert">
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
            <div className="flex min-h-32 items-center justify-center gap-3 border border-dashed text-sm text-muted-foreground">
              {search.q ? (
                <>
                  No deals match in this stage.
                  <Button size="xs" variant="outline" onClick={() => updateSearch({ q: undefined })}>
                    Clear search
                  </Button>
                </>
              ) : (
                emptyMessages[tab]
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
                    <TableHead>Farmer</TableHead>
                    <TableHead>Agreed terms</TableHead>
                    <TableHead>Pickup location</TableHead>
                    <TableHead>Pickup date</TableHead>
                    {afterCollection.includes(tab) ? <TableHead>Collected</TableHead> : null}
                    {withPayments.includes(tab) ? <TableHead>Payment</TableHead> : null}
                    {tab === 'all' ? <TableHead>Stage</TableHead> : null}
                    <TableHead>
                      <span className="sr-only">Next step</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {deals.map((deal) => (
                    <TableRow key={deal.id}>
                      <TableCell>
                        <FarmerCell farmer={deal} />
                      </TableCell>
                      <TableCell className="tabular-nums">
                        <span className="font-medium">{deal.quantityQuintals} qtl</span> at ₹{deal.offeredPricePerKg} / kg
                        <span className="block text-xs text-muted-foreground">
                          {deal.moisturePercent}% moisture · {deal.beanCountPer100g} beans / 100 g
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          Accepted {formatSubmittedAt(deal.acceptedAt)}
                        </span>
                      </TableCell>
                      <TableCell className="max-w-72 min-w-52 whitespace-normal">
                        {deal.pickupLocation ?? <span className="text-muted-foreground">Not shared yet</span>}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        <PickupCell deal={deal} today={list.businessDate} />
                      </TableCell>
                      {afterCollection.includes(tab) ? (
                        <TableCell className="tabular-nums">
                          {deal.collectedOn && deal.collectedWeightQuintals ? (
                            <>
                              {deal.collectedWeightQuintals} qtl
                              <span className="block text-xs text-muted-foreground">
                                On {formatDateForIndia(deal.collectedOn)}
                              </span>
                              {deal.acceptedWeightQuintals ? (
                                <span className="block text-xs text-muted-foreground">
                                  {deal.acceptedWeightQuintals === deal.collectedWeightQuintals
                                    ? 'All accepted'
                                    : `${deal.acceptedWeightQuintals} qtl accepted`}
                                </span>
                              ) : null}
                            </>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      ) : null}
                      {withPayments.includes(tab) ? (
                        <TableCell className="tabular-nums">
                          <PaymentCell deal={deal} />
                        </TableCell>
                      ) : null}
                      {tab === 'all' ? (
                        <TableCell>
                          <Badge variant={workStage(deal) === 'completed' ? 'default' : 'secondary'}>
                            {stageLabels[workStage(deal)]}
                          </Badge>
                        </TableCell>
                      ) : null}
                      <TableCell className="text-right">
                        <DealActions
                          deal={deal}
                          onSchedule={openPickupEditor}
                          onCollect={openCollectionEditor}
                          onInspect={setInspectDeal}
                          onPay={setPayDeal}
                          onCancel={openCancelDialog}
                          onViewHistory={setHistoryDeal}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground tabular-nums">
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
        </CardContent>
      </Card>

      <Dialog
        open={pickupDeal !== null}
        onOpenChange={(open) => {
          if (!open && !pickupMutation.isPending) setPickupDeal(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          {(() => {
            const deal = pickupDeal
            if (!deal) return null
            return (
              <form
                className="grid gap-4"
                onSubmit={(event) => {
                  event.preventDefault()
                  void schedulePickupDate(deal)
                }}
              >
                <DialogHeader>
                  <DialogTitle>{deal.pickupScheduledOn ? 'Reschedule pickup' : 'Schedule pickup'}</DialogTitle>
                  <DialogDescription>
                    Set the date for the driver to collect cocoa from {farmerLabel(deal)}.
                  </DialogDescription>
                </DialogHeader>
                <p className="bg-muted px-3 py-2 text-sm whitespace-pre-wrap">
                  <strong>Pickup location:</strong> {deal.pickupLocation}
                </p>
                <div className="grid gap-2">
                  <Label htmlFor="pickup-scheduled-on">Pickup date</Label>
                  <DatePicker
                    id="pickup-scheduled-on"
                    placeholder="Pick the pickup date"
                    value={pickupDate}
                    onChange={setPickupDate}
                  />
                </div>
                {dealError ? <p className="text-sm text-destructive" role="alert">{dealError}</p> : null}
                <DialogFooter>
                  <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
                  <Button type="submit" disabled={pickupMutation.isPending}>
                    {pickupMutation.isPending ? 'Saving…' : deal.pickupScheduledOn ? 'Save new pickup date' : 'Save pickup date'}
                  </Button>
                </DialogFooter>
              </form>
            )
          })()}
        </DialogContent>
      </Dialog>
      <Dialog
        open={collectionDeal !== null}
        onOpenChange={(open) => {
          if (!open && !collectionMutation.isPending) setCollectionDeal(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          {(() => {
            const deal = collectionDeal
            if (!deal) return null
            return (
              <form
                className="grid gap-4"
                onSubmit={(event) => {
                  event.preventDefault()
                  void recordCollection(deal)
                }}
              >
                <DialogHeader>
                  <DialogTitle>{deal.collectedOn ? 'Edit collection' : 'Record collection'}</DialogTitle>
                  <DialogDescription>
                    Record the date the driver collected cocoa from {farmerLabel(deal)} and the weight on the scale.
                  </DialogDescription>
                </DialogHeader>
                <p className="bg-muted px-3 py-2 text-sm">
                  <strong>Accepted quote quantity:</strong> {deal.quantityQuintals} quintals
                </p>
                <div className="grid gap-2">
                  <Label htmlFor="collected-on">Collection date</Label>
                  <DatePicker
                    id="collected-on"
                    placeholder="Pick the collection date"
                    disableFuture
                    value={collectionForm.collectedOn}
                    onChange={(collectedOn) => setCollectionForm((current) => ({ ...current, collectedOn }))}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="collected-weight">
                    Collected weight{' '}
                    <span className="text-muted-foreground">
                      ({collectionForm.quantityUnit === 'quintal' ? 'quintals' : 'kg'})
                    </span>
                  </Label>
                  <div className="flex gap-1" role="group" aria-label="Weight unit">
                    {(['quintal', 'kg'] as const).map((unit) => (
                      <Button
                        key={unit}
                        type="button"
                        size="sm"
                        variant={collectionForm.quantityUnit === unit ? 'default' : 'outline'}
                        aria-pressed={collectionForm.quantityUnit === unit}
                        onClick={() =>
                          setCollectionForm((current) => ({
                            ...current,
                            quantity: convertWeightInput(current.quantity, current.quantityUnit, unit),
                            quantityUnit: unit,
                          }))
                        }
                      >
                        {unit === 'quintal' ? 'Quintals' : 'Kg'}
                      </Button>
                    ))}
                  </div>
                  <Input
                    id="collected-weight"
                    inputMode="decimal"
                    placeholder={collectionForm.quantityUnit === 'quintal' ? 'e.g. 12.5' : 'e.g. 1250'}
                    value={collectionForm.quantity}
                    onChange={(event) => setCollectionForm((current) => ({ ...current, quantity: event.target.value }))}
                  />
                </div>
                {dealError ? <p className="text-sm text-destructive" role="alert">{dealError}</p> : null}
                <DialogFooter>
                  <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
                  <Button type="submit" disabled={collectionMutation.isPending}>
                    {collectionMutation.isPending ? 'Saving…' : deal.collectedOn ? 'Save changes' : 'Save collection'}
                  </Button>
                </DialogFooter>
              </form>
            )
          })()}
        </DialogContent>
      </Dialog>
      <Dialog
        open={cancelDeal !== null}
        onOpenChange={(open) => {
          if (!open && !cancelMutation.isPending) setCancelDeal(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          {cancelDeal ? (
            <form
              className="grid gap-4"
              onSubmit={(event) => {
                event.preventDefault()
                void submitCancelDeal(cancelDeal)
              }}
            >
              <DialogHeader>
                <DialogTitle>Cancel deal</DialogTitle>
                <DialogDescription>
                  Cancel the open deal with {farmerLabel(cancelDeal)} ({cancelDeal.quantityQuintals} quintals at ₹
                  {cancelDeal.offeredPricePerKg}/kg). This cannot be undone.
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-2">
                <Label htmlFor="cancel-deal-reason">Reason</Label>
                <Textarea
                  id="cancel-deal-reason"
                  maxLength={500}
                  placeholder="e.g. Farmer withdrew lot or quality rejected in full"
                  value={cancelReason}
                  onChange={(event) => setCancelReason(event.target.value)}
                  required
                />
              </div>
              {dealError ? <p className="text-sm text-destructive" role="alert">{dealError}</p> : null}
              <DialogFooter>
                <DialogClose render={<Button type="button" variant="outline" />}>Keep deal</DialogClose>
                <Button type="submit" variant="destructive" disabled={cancelMutation.isPending}>
                  {cancelMutation.isPending ? 'Cancelling…' : 'Cancel deal'}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
      <DealEventsDialog deal={historyDeal} onClose={() => setHistoryDeal(null)} />
      <InspectionDialog deal={inspectDeal} onClose={() => setInspectDeal(null)} />
      <DealPaymentDialog deal={payDeal} today={list?.businessDate ?? ''} onClose={() => setPayDeal(null)} />
    </section>
  )
}
