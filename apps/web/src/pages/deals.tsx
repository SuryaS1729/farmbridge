import { queryOptions, useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { DatePicker } from '@/components/date-picker'
import { FarmerCell, farmerLabel, type FarmerDetails } from '@/components/farmer-cell'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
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
import { formatDateForIndia, formatSubmittedAt, indianDateToIso } from '@/lib/format'
import { invalidateQueries, queryKeys } from '@/lib/queries'
import { toastSuccess } from '@/lib/toast'

type AdminDeal = FarmerDetails & {
  id: string
  offeredPricePerKg: string
  quantityQuintals: string
  moisturePercent: string
  beanCountPer100g: string
  readyOn: string
  status: 'open' | 'completed' | 'cancelled'
  acceptedAt: string
  pickupLocation: string | null
  pickupScheduledOn: string | null
  collectedOn: string | null
  collectedWeightKg: string | null
  collectedWeightQuintals: string | null
}

type CollectionForm = {
  collectedOn: string
  quantity: string
  quantityUnit: 'quintal' | 'kg'
}

// Shared by the page and the route loader, so a preload fills the same cache entry.
export const dealsQueryOptions = queryOptions({
  queryKey: queryKeys.deals,
  queryFn: () => apiRequest<{ deals: AdminDeal[] }>('/api/admin/deals'),
  // Farmers' actions change deals too; poll so the table stays current without a reload.
  // TanStack pauses polling while the browser tab is hidden.
  refetchInterval: 60_000,
})

export function DealsPage() {
  const [pickupInputs, setPickupInputs] = useState<Record<string, string>>({})
  const [pickupEditingDealId, setPickupEditingDealId] = useState<string | null>(null)
  const [collectionEditingDealId, setCollectionEditingDealId] = useState<string | null>(null)
  const [collectionForm, setCollectionForm] = useState<CollectionForm>({ collectedOn: '', quantity: '', quantityUnit: 'quintal' })
  const [dealError, setDealError] = useState<string | null>(null)
  const dealsQuery = useQuery(dealsQueryOptions)
  const deals = dealsQuery.data?.deals ?? []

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
    const enteredDate = pickupInputs[deal.id] ?? (deal.pickupScheduledOn ? formatDateForIndia(deal.pickupScheduledOn) : '')
    const pickupScheduledOn = indianDateToIso(enteredDate.trim())
    if (!pickupScheduledOn) {
      setDealError('Pick the pickup date.')
      return
    }
    setDealError(null)
    try {
      await pickupMutation.mutateAsync({ dealId: deal.id, pickupScheduledOn })
      setPickupEditingDealId(null)
      toastSuccess('Pickup date saved and shown in the farmer’s quote history.')
    } catch (requestError) {
      setDealError(getErrorMessage(requestError))
    }
  }

  function openCollectionEditor(deal: AdminDeal) {
    // Quintal entries allow two decimals; fall back to kg if the saved weight needs more precision.
    const quintals = deal.collectedWeightQuintals ?? ''
    const fitsQuintals = /^\d+(?:\.\d{1,2})?$/.test(quintals) || quintals === ''
    setCollectionForm({
      collectedOn: deal.collectedOn ? formatDateForIndia(deal.collectedOn) : '',
      quantity: fitsQuintals
        ? quintals
        : (deal.collectedWeightKg ?? '').replace(/\.?0+$/, ''),
      quantityUnit: fitsQuintals ? 'quintal' : 'kg',
    })
    setDealError(null)
    setCollectionEditingDealId(deal.id)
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
      setCollectionEditingDealId(null)
      toastSuccess('Collection recorded and shown in the farmer’s quote history.')
    } catch (requestError) {
      setDealError(getErrorMessage(requestError))
    }
  }

  return (
    <section className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-8">
      <div className="mb-6 grid gap-1">
        <h1 className="font-heading text-2xl">Deals</h1>
        <p className="text-sm text-muted-foreground">Schedule pickups and record collections for accepted quotes.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">All deals</CardTitle>
          <CardDescription>The newest 100 deals, with terms copied from the accepted quote.</CardDescription>
        </CardHeader>
        <CardContent>
          {dealsQuery.isPending ? (
            <div className="flex min-h-32 items-center justify-center border border-dashed text-sm text-muted-foreground">
              Loading deals…
            </div>
          ) : dealsQuery.isError && !dealsQuery.data ? (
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
            <div className="flex min-h-32 items-center justify-center border border-dashed text-sm text-muted-foreground">
              No deals have been created yet.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Farmer</TableHead>
                  <TableHead className="text-right">Price / kg</TableHead>
                  <TableHead className="text-right">Quantity</TableHead>
                  <TableHead className="text-right">Moisture</TableHead>
                  <TableHead className="text-right">Beans / 100 g</TableHead>
                  <TableHead>Accepted</TableHead>
                  <TableHead>Pickup location</TableHead>
                  <TableHead>Scheduled pickup</TableHead>
                  <TableHead>Collected</TableHead>
                  <TableHead>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {deals.map((deal) => {
                  const canAct = Boolean(deal.pickupLocation) && deal.status === 'open'
                  const blockedReason = !deal.pickupLocation
                    ? 'Waiting for farmer to share a pickup location'
                    : deal.status !== 'open'
                      ? 'This deal is no longer open'
                      : undefined
                  return (
                    <TableRow key={deal.id}>
                      <TableCell>
                        <FarmerCell farmer={deal} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">₹{deal.offeredPricePerKg}</TableCell>
                      <TableCell className="text-right tabular-nums">{deal.quantityQuintals} qtl</TableCell>
                      <TableCell className="text-right tabular-nums">{deal.moisturePercent}%</TableCell>
                      <TableCell className="text-right tabular-nums">{deal.beanCountPer100g}</TableCell>
                      <TableCell>{formatSubmittedAt(deal.acceptedAt)}</TableCell>
                      <TableCell className="max-w-72 min-w-52 whitespace-normal">
                        {deal.pickupLocation ?? (
                          <span className="text-muted-foreground">Waiting for farmer to share location</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {deal.pickupScheduledOn ? (
                          formatDateForIndia(deal.pickupScheduledOn)
                        ) : (
                          <span className="text-muted-foreground">Not scheduled</span>
                        )}
                        <span className="block text-xs text-muted-foreground">
                          Farmer ready: {formatDateForIndia(deal.readyOn)}
                        </span>
                      </TableCell>
                      <TableCell>
                        {deal.collectedOn && deal.collectedWeightQuintals ? (
                          <>
                            {deal.collectedWeightQuintals} qtl
                            <span className="block text-xs text-muted-foreground">
                              On {formatDateForIndia(deal.collectedOn)}
                            </span>
                          </>
                        ) : (
                          <span className="text-muted-foreground">Not collected</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col items-stretch gap-1" title={blockedReason}>
                          <Button
                            size="xs"
                            variant="outline"
                            disabled={!canAct}
                            onClick={() => {
                              setPickupEditingDealId(deal.id)
                              setPickupInputs((current) => ({
                                ...current,
                                [deal.id]: current[deal.id] ?? (deal.pickupScheduledOn ? formatDateForIndia(deal.pickupScheduledOn) : ''),
                              }))
                              setDealError(null)
                            }}
                          >
                            {deal.pickupScheduledOn ? 'Reschedule pickup' : 'Schedule pickup'}
                          </Button>
                          <Button
                            size="xs"
                            variant={deal.collectedOn ? 'outline' : 'default'}
                            disabled={!canAct}
                            onClick={() => openCollectionEditor(deal)}
                          >
                            {deal.collectedOn ? 'Edit collection' : 'Record collection'}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
          {dealError && !pickupEditingDealId && !collectionEditingDealId ? (
            <p className="mt-3 text-sm text-destructive" role="alert">{dealError}</p>
          ) : null}
        </CardContent>
      </Card>

      <Dialog
        open={pickupEditingDealId !== null}
        onOpenChange={(open) => {
          if (!open) setPickupEditingDealId(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          {(() => {
            const deal = deals.find((item) => item.id === pickupEditingDealId)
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
                    value={pickupInputs[deal.id] ?? (deal.pickupScheduledOn ? formatDateForIndia(deal.pickupScheduledOn) : '')}
                    onChange={(value) => setPickupInputs((current) => ({ ...current, [deal.id]: value }))}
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
        open={collectionEditingDealId !== null}
        onOpenChange={(open) => {
          if (!open) setCollectionEditingDealId(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          {(() => {
            const deal = deals.find((item) => item.id === collectionEditingDealId)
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
    </section>
  )
}
