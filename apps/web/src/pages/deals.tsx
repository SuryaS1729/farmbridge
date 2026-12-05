import { BankIcon, DotsThreeIcon, PhoneIcon } from '@phosphor-icons/react'
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useState } from 'react'

import { BankDetailsPanel } from '@/components/bank-details-panel'
import { DatePicker } from '@/components/date-picker'
import { FarmerCell, farmerLabel } from '@/components/farmer-cell'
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
import { apiRequest, getErrorMessage } from '@/lib/api'
import { dealListQueryOptions, dealStages, type AdminDeal, type DealsSearch, type DealTab } from '@/lib/deals'
import { formatDateForIndia, formatSubmittedAt, indianDateToIso } from '@/lib/format'
import { invalidateQueries, queryKeys } from '@/lib/queries'
import { toastSuccess } from '@/lib/toast'

type CollectionForm = {
  collectedOn: string
  quantity: string
  quantityUnit: 'quintal' | 'kg'
}

const stageLabels: Record<AdminDeal['stage'] | 'all', string> = {
  needs_location: 'Waiting for location',
  to_schedule: 'To schedule',
  awaiting_collection: 'Awaiting collection',
  collected: 'Collected',
  closed: 'Closed',
  all: 'All',
}

const tabs: readonly DealTab[] = [...dealStages, 'all']

const emptyMessages: Record<DealTab, string> = {
  needs_location: 'Every open deal has a pickup location.',
  to_schedule: 'No pickups to schedule.',
  awaiting_collection: 'No pickups are waiting to be collected.',
  collected: 'Nothing has been collected yet.',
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
  onBankDetails: (deal: AdminDeal) => void
}

/** One main button for the deal's next step; the less common action sits in the menu. */
function DealActions({ deal, onSchedule, onCollect, onBankDetails }: DealActionsProps) {
  if (deal.stage === 'needs_location') {
    // A link, not a button: the farmer adds the location in the app, so the next step is to ask them.
    return deal.farmerPhoneNumber ? (
      <a href={`tel:${deal.farmerPhoneNumber}`} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
        <PhoneIcon aria-hidden />
        Call farmer
      </a>
    ) : null
  }
  if (deal.stage === 'collected') {
    // After collection the next step is paying the farmer, from your own bank or UPI app.
    return (
      <div className="flex items-center justify-end gap-1">
        <Button size="sm" variant="outline" onClick={() => onBankDetails(deal)}>
          <BankIcon aria-hidden />
          Bank details
        </Button>
        {deal.status === 'open' ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon-sm" aria-label={`More actions for ${farmerLabel(deal)}`} />}
            >
              <DotsThreeIcon weight="bold" aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-auto">
              <DropdownMenuItem onClick={() => onCollect(deal)}>Edit collection</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    )
  }
  if (deal.stage === 'closed') return null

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
  const [bankDeal, setBankDeal] = useState<AdminDeal | null>(null)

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
          <p className="text-sm text-muted-foreground">Record collections and manage pickups for accepted quotes.</p>
        </div>
        <RefreshStatus
          label="Refresh deals"
          updatedAt={dealsQuery.dataUpdatedAt}
          refreshing={dealsQuery.isFetching}
          onRefresh={() => void dealsQuery.refetch()}
        />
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
                  onClick={() => updateSearch({ stage: item === 'awaiting_collection' ? undefined : item })}
                >
                  {stageLabels[item]}
                  {list ? <span className="text-muted-foreground tabular-nums">{list.counts[item]}</span> : null}
                </Button>
              ))}
            </div>
            <SearchBox
              label="Search deals by farmer"
              value={search.q ?? ''}
              onSearch={(q) => updateSearch({ q: q || undefined })}
            />
          </div>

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
                    {tab === 'collected' || tab === 'all' ? <TableHead>Collected</TableHead> : null}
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
                      {tab === 'collected' || tab === 'all' ? (
                        <TableCell className="tabular-nums">
                          {deal.collectedOn && deal.collectedWeightQuintals ? (
                            <>
                              {deal.collectedWeightQuintals} qtl
                              <span className="block text-xs text-muted-foreground">
                                On {formatDateForIndia(deal.collectedOn)}
                              </span>
                            </>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      ) : null}
                      {tab === 'all' ? (
                        <TableCell>
                          <Badge variant={deal.stage === 'collected' ? 'default' : 'secondary'}>
                            {stageLabels[deal.stage]}
                          </Badge>
                        </TableCell>
                      ) : null}
                      <TableCell className="text-right">
                        <DealActions
                          deal={deal}
                          onSchedule={openPickupEditor}
                          onCollect={openCollectionEditor}
                          onBankDetails={setBankDeal}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <p className="text-sm text-muted-foreground tabular-nums">
                Showing {deals.length} of {list.total}
                {list.total > deals.length ? '. Search to find the rest.' : ''}
              </p>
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
                        onClick={() => setCollectionForm((current) => ({ ...current, quantityUnit: unit }))}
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
      <Dialog open={bankDeal !== null} onOpenChange={(open) => (open ? null : setBankDeal(null))}>
        <DialogContent className="sm:max-w-md">
          {bankDeal ? (
            <>
              <DialogHeader>
                <DialogTitle>Pay {farmerLabel(bankDeal)}</DialogTitle>
                <DialogDescription className="tabular-nums">
                  {bankDeal.collectedWeightQuintals
                    ? `Collected ${bankDeal.collectedWeightQuintals} qtl at ₹${bankDeal.offeredPricePerKg} / kg`
                    : `Agreed ${bankDeal.quantityQuintals} qtl at ₹${bankDeal.offeredPricePerKg} / kg`}
                  {bankDeal.collectedOn ? ` on ${formatDateForIndia(bankDeal.collectedOn)}` : ''}. Send the
                  payment from your bank or UPI app.
                </DialogDescription>
              </DialogHeader>
              <BankDetailsPanel farmerUserId={bankDeal.farmerUserId} />
              <DialogFooter>
                <DialogClose render={<Button type="button" variant="outline" />}>Close</DialogClose>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  )
}
