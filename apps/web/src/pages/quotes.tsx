import { CaretDownIcon } from '@phosphor-icons/react'
import { keepPreviousData, queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { DatePicker } from '@/components/date-picker'
import { FarmerCell, farmerLabel, type FarmerDetails } from '@/components/farmer-cell'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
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
import { formatDateForIndia, formatExpiry, formatPrice, formatSubmittedAt, indianDateToIso } from '@/lib/format'
import { invalidateQueries, queryKeys } from '@/lib/queries'
import { toastSuccess } from '@/lib/toast'
import { useNow } from '@/lib/use-now'

type OfferFilter = 'open' | 'pending' | 'invalid_needs_revision'

type AdminOffer = FarmerDetails & {
  id: string
  offeredPricePerKg: string
  basePricePerKg: string
  quantityKg: string
  quantityQuintals: string
  moisturePercent: string
  beanCountPer100g: string
  readyOn: string
  pickupLocation: string | null
  status: 'pending' | 'invalid_needs_revision'
  submittedAt: string
  expiresAt: string
  updatedAt: string
}

type OfferQueue = {
  status: OfferFilter
  limit: number
  offers: AdminOffer[]
}

type OfferFilters = {
  minOfferedPricePerKg: string
  maxOfferedPricePerKg: string
  minQuantityQuintals: string
  maxQuantityQuintals: string
  minMoisturePercent: string
  maxMoisturePercent: string
  minBeanCountPer100g: string
  maxBeanCountPer100g: string
  readyFrom: string
  readyTo: string
}

const emptyOfferFilters: OfferFilters = {
  minOfferedPricePerKg: '',
  maxOfferedPricePerKg: '',
  minQuantityQuintals: '',
  maxQuantityQuintals: '',
  minMoisturePercent: '',
  maxMoisturePercent: '',
  minBeanCountPer100g: '',
  maxBeanCountPer100g: '',
  readyFrom: '',
  readyTo: '',
}

const offerFilterOptions: Record<OfferFilter, string> = {
  open: 'Open quotes',
  pending: 'Pending review',
  invalid_needs_revision: 'Needs price revision',
}

// Each pair renders as a "minimum / maximum" row in the filter panel.
const offerFilterFields: ReadonlyArray<{
  key: keyof OfferFilters
  label: string
  date?: boolean
}> = [
  { key: 'minOfferedPricePerKg', label: 'Minimum offer price · ₹/kg' },
  { key: 'maxOfferedPricePerKg', label: 'Maximum offer price · ₹/kg' },
  { key: 'minQuantityQuintals', label: 'Minimum quantity · quintals' },
  { key: 'maxQuantityQuintals', label: 'Maximum quantity · quintals' },
  { key: 'minMoisturePercent', label: 'Minimum moisture · %' },
  { key: 'maxMoisturePercent', label: 'Maximum moisture · %' },
  { key: 'minBeanCountPer100g', label: 'Minimum bean count · per 100 g' },
  { key: 'maxBeanCountPer100g', label: 'Maximum bean count · per 100 g' },
  { key: 'readyFrom', label: 'Ready on or after', date: true },
  { key: 'readyTo', label: 'Ready on or before', date: true },
]

/** Turns the filter form into API params, or explains which date is malformed. */
function buildOfferParams(
  filters: OfferFilters,
): { params: Record<string, string> } | { error: string } {
  const params: Record<string, string> = {}
  for (const [key, value] of Object.entries(filters)) {
    if (!value.trim()) continue
    if (key === 'readyFrom' || key === 'readyTo') {
      const isoDate = indianDateToIso(value.trim())
      if (!isoDate) return { error: 'Pick valid filter dates.' }
      params[key] = isoDate
    } else {
      params[key] = value.trim()
    }
  }
  return { params }
}

export function offerQueueQueryOptions(status: OfferFilter, params: Record<string, string>) {
  return queryOptions({
    queryKey: queryKeys.offerQueue(status, params),
    queryFn: () =>
      apiRequest<OfferQueue>('/api/admin/offers?' + new URLSearchParams({ status, ...params }).toString()),
    // Farmers submit quotes at any time; poll so new ones appear without a reload.
    // TanStack pauses polling while the browser tab is hidden.
    refetchInterval: 30_000,
  })
}

/** Open quotes with no filters: the Quotes page's first view, and the source of the menu count. */
export const defaultOfferQueueQueryOptions = offerQueueQueryOptions('open', {})

export function QuotesPage() {
  const queryClient = useQueryClient()
  const now = useNow()
  const [offerFilter, setOfferFilter] = useState<OfferFilter>('open')
  // `offerFilters` is the form being typed; `appliedOfferParams` is what the query uses.
  const [offerFilters, setOfferFilters] = useState<OfferFilters>(emptyOfferFilters)
  const [appliedOfferParams, setAppliedOfferParams] = useState<Record<string, string>>({})
  const [offerFilterError, setOfferFilterError] = useState<string | null>(null)
  const [acceptingOffer, setAcceptingOffer] = useState<AdminOffer | null>(null)
  const [rejectingOffer, setRejectingOffer] = useState<AdminOffer | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [decisionError, setDecisionError] = useState<string | null>(null)

  const offersQuery = useQuery({
    ...offerQueueQueryOptions(offerFilter, appliedOfferParams),
    // Keep the current table on screen while a new status/filter loads, instead of flashing a spinner.
    placeholderData: keepPreviousData,
  })
  const offers = offersQuery.data?.offers ?? []
  const loadingOffers = offersQuery.isPending || (offersQuery.isError && offersQuery.isFetching)
  const offerError =
    offerFilterError ?? (offersQuery.isError ? getErrorMessage(offersQuery.error) : null)

  // Each mutation stays pending until the on-screen data it affects has refetched, so the table
  // never shows the old row after "Saving…" clears. ['farmers'] also covers every farmer detail page.
  const acceptMutation = useMutation({
    // updatedAt as shown on screen: the API refuses if the farmer revised the quote since.
    mutationFn: (offer: AdminOffer) =>
      apiRequest(`/api/admin/offers/${offer.id}/accept`, {
        method: 'POST',
        body: { expectedUpdatedAt: offer.updatedAt },
      }),
    onSuccess: () => invalidateQueries(queryKeys.offers, queryKeys.deals, queryKeys.farmers),
    // A refused accept usually means the quote changed or expired: reload so the admin sees the latest.
    onError: () => invalidateQueries(queryKeys.offers),
  })

  const rejectMutation = useMutation({
    mutationFn: ({ offerId, reason }: { offerId: string; reason: string }) =>
      apiRequest(`/api/admin/offers/${offerId}/reject`, { method: 'POST', body: { reason } }),
    onSuccess: () => invalidateQueries(queryKeys.offers, queryKeys.farmers),
  })

  const deciding = acceptMutation.isPending || rejectMutation.isPending

  // Validation messages and API errors share one message slot per area, so the
  // handlers below use mutateAsync and route failures into that slot.
  async function acceptOffer(offer: AdminOffer) {
    setDecisionError(null)
    try {
      await acceptMutation.mutateAsync(offer)
      setAcceptingOffer(null)
      toastSuccess('Quote accepted. The new deal is on the Deals page.')
    } catch (requestError) {
      setDecisionError(getErrorMessage(requestError))
      // The offers list has refetched by now (onError waits for it). Show the latest terms in
      // the dialog, so a quote the farmer just revised can be reviewed and accepted as it is now.
      const fresh = queryClient
        .getQueriesData<{ offers: AdminOffer[] }>({ queryKey: queryKeys.offers })
        .flatMap(([, data]) => data?.offers ?? [])
        .find((candidate) => candidate.id === offer.id)
      if (fresh) setAcceptingOffer(fresh)
    }
  }

  async function rejectOffer(offer: AdminOffer) {
    const reason = rejectReason.trim()
    if (!reason) {
      setDecisionError('Enter a rejection reason. It is shown to the farmer and kept in the audit record.')
      return
    }
    setDecisionError(null)
    try {
      await rejectMutation.mutateAsync({ offerId: offer.id, reason })
      setRejectingOffer(null)
      toastSuccess('Quote rejected and the reason recorded.')
    } catch (requestError) {
      setDecisionError(getErrorMessage(requestError))
    }
  }

  const activeFilterCount = Object.values(offerFilters).filter((value) => value.trim() !== '').length

  function applyOfferFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const result = buildOfferParams(offerFilters)
    if ('error' in result) {
      setOfferFilterError(result.error)
      return
    }
    setOfferFilterError(null)
    // Same filters → same query key, so refetch explicitly to keep "Apply" meaning "reload".
    if (JSON.stringify(result.params) === JSON.stringify(appliedOfferParams)) {
      void offersQuery.refetch()
    } else {
      setAppliedOfferParams(result.params)
    }
  }

  function clearOfferFilters() {
    setOfferFilters(emptyOfferFilters)
    setOfferFilterError(null)
    setAppliedOfferParams({})
  }

  return (
    <section className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-8">
      <div className="mb-6 grid gap-1">
        <h1 className="font-heading text-2xl">Quotes</h1>
        <p className="text-sm text-muted-foreground">Review what farmers have submitted, then accept or reject each quote.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Quote review queue</CardTitle>
          <CardDescription>
            Review the details farmers submitted. The newest 100 matching quotes are shown.
          </CardDescription>
          <CardAction>
            <Select
              items={offerFilterOptions}
              value={offerFilter}
              onValueChange={(value) => {
                if (!value) return
                setOfferFilter(value)
              }}
            >
              <SelectTrigger aria-label="Show quotes" className="min-w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(offerFilterOptions) as OfferFilter[]).map((value) => (
                  <SelectItem key={value} value={value}>
                    {offerFilterOptions[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardAction>
        </CardHeader>
        <CardContent className="grid gap-4">

        <Collapsible className="border">
          <CollapsibleTrigger className="flex w-full items-center justify-between px-3 py-2 text-left text-sm font-medium hover:bg-muted">
            <span>
              Filter by price, quantity, quality, or ready date
              {activeFilterCount > 0 ? (
                <Badge variant="secondary" className="ml-2">{activeFilterCount} active</Badge>
              ) : null}
            </span>
            <CaretDownIcon className="size-4 transition-transform in-data-[panel-open]:rotate-180" aria-hidden />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <form className="grid gap-4 border-t p-3" onSubmit={applyOfferFilters}>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {offerFilterFields.map((field) => (
                  <div key={field.key} className="grid gap-1.5">
                    <Label htmlFor={`filter-${field.key}`} className="text-muted-foreground">
                      {field.label}
                    </Label>
                    {field.date ? (
                      <DatePicker
                        id={`filter-${field.key}`}
                        placeholder="Any date"
                        value={offerFilters[field.key]}
                        onChange={(value) => setOfferFilters((current) => ({ ...current, [field.key]: value }))}
                      />
                    ) : (
                      <Input
                        id={`filter-${field.key}`}
                        inputMode="decimal"
                        value={offerFilters[field.key]}
                        onChange={(event) =>
                          setOfferFilters((current) => ({ ...current, [field.key]: event.target.value }))
                        }
                      />
                    )}
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <Button type="submit" size="sm">Apply filters</Button>
                <Button type="button" size="sm" variant="outline" onClick={clearOfferFilters}>
                  Clear
                </Button>
              </div>
            </form>
          </CollapsibleContent>
        </Collapsible>

        {loadingOffers ? (
          <div className="flex min-h-32 items-center justify-center border border-dashed text-sm text-muted-foreground">
            Loading submitted quotes…
          </div>
        ) : offerError ? (
          <div className="flex min-h-32 items-center justify-center gap-3 border border-dashed text-sm text-destructive" role="alert">
            <span>{offerError}</span>
            {offerFilterError ? null : (
              <Button size="xs" variant="outline" onClick={() => void offersQuery.refetch()}>
                Retry
              </Button>
            )}
          </div>
        ) : offers.length === 0 ? (
          <div className="flex min-h-32 items-center justify-center border border-dashed text-sm text-muted-foreground">
            No quotes in this view yet.
          </div>
        ) : (
          <Table
            aria-busy={offersQuery.isPlaceholderData}
            className={offersQuery.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}
          >
            <TableHeader>
              <TableRow>
                <TableHead>Farmer</TableHead>
                <TableHead className="text-right">Offer / kg</TableHead>
                <TableHead className="text-right">Quantity</TableHead>
                <TableHead className="text-right">Moisture</TableHead>
                <TableHead className="text-right">Beans / 100 g</TableHead>
                <TableHead>Ready date</TableHead>
                <TableHead>Pickup</TableHead>
                <TableHead>Submitted</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>
                  <span className="sr-only">Decision</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {offers.map((offer) => {
                const expiry = formatExpiry(offer.expiresAt, now)
                return (
                  <TableRow key={offer.id}>
                    <TableCell>
                      <FarmerCell farmer={offer} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <span className="font-medium">₹{offer.offeredPricePerKg}</span>
                      <span className="block text-xs text-muted-foreground">
                        Base ₹{formatPrice(offer.basePricePerKg)} / kg
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{offer.quantityQuintals} qtl</TableCell>
                    <TableCell className="text-right tabular-nums">{offer.moisturePercent}%</TableCell>
                    <TableCell className="text-right tabular-nums">{offer.beanCountPer100g}</TableCell>
                    <TableCell>{formatDateForIndia(offer.readyOn)}</TableCell>
                    <TableCell className="max-w-64 min-w-44 whitespace-normal">
                      {offer.pickupLocation ?? <span className="text-muted-foreground">Not provided</span>}
                    </TableCell>
                    <TableCell>
                      {formatSubmittedAt(offer.submittedAt)}
                      <span className={`block text-xs ${expiry.urgent ? 'font-medium text-destructive' : 'text-muted-foreground'}`}>
                        {expiry.label}
                      </span>
                    </TableCell>
                    <TableCell>
                      {offer.status === 'pending' ? (
                        <Badge variant="secondary">Pending review</Badge>
                      ) : (
                        <Badge variant="destructive">Needs revision</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div
                        className="flex flex-col items-stretch gap-1"
                        title={offer.status !== 'pending' ? 'Only pending quotes can be accepted' : undefined}
                      >
                        <Button
                          size="xs"
                          disabled={deciding || offer.status !== 'pending'}
                          onClick={() => {
                            setDecisionError(null)
                            setAcceptingOffer(offer)
                          }}
                        >
                          Accept & create deal
                        </Button>
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={deciding}
                          onClick={() => {
                            setDecisionError(null)
                            setRejectReason('')
                            setRejectingOffer(offer)
                          }}
                        >
                          Reject
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
        <p className="text-sm text-muted-foreground">
          Quantity is shown in quintals for every farmer. Moisture and bean count are self-reported.
          Acceptance creates a deal and locks the submitted price, quantity, quality details, and ready date.
        </p>
        </CardContent>
      </Card>

      <AlertDialog
        open={acceptingOffer !== null}
        onOpenChange={(open) => {
          if (!open && !deciding) setAcceptingOffer(null)
        }}
      >
        <AlertDialogContent>
          {acceptingOffer ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Accept quote and create deal?</AlertDialogTitle>
                <AlertDialogDescription>
                  These terms from {farmerLabel(acceptingOffer)} will be locked into the deal,
                  even if the base price changes later.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 bg-muted px-3 py-2 text-sm">
                <dt className="text-muted-foreground">Price</dt>
                <dd className="text-right tabular-nums">₹{acceptingOffer.offeredPricePerKg} / kg</dd>
                <dt className="text-muted-foreground">Quantity</dt>
                <dd className="text-right tabular-nums">{acceptingOffer.quantityQuintals} quintals</dd>
                <dt className="text-muted-foreground">Moisture</dt>
                <dd className="text-right tabular-nums">{acceptingOffer.moisturePercent}%</dd>
                <dt className="text-muted-foreground">Bean count</dt>
                <dd className="text-right tabular-nums">{acceptingOffer.beanCountPer100g} per 100 g</dd>
                <dt className="text-muted-foreground">Ready date</dt>
                <dd className="text-right tabular-nums">{formatDateForIndia(acceptingOffer.readyOn)}</dd>
              </dl>
              {decisionError ? <p className="text-sm text-destructive" role="alert">{decisionError}</p> : null}
              <AlertDialogFooter>
                <AlertDialogCancel disabled={deciding}>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  disabled={deciding}
                  onClick={() => void acceptOffer(acceptingOffer)}
                >
                  {acceptMutation.isPending ? 'Accepting…' : 'Accept & create deal'}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          ) : null}
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={rejectingOffer !== null}
        onOpenChange={(open) => {
          if (!open && !deciding) setRejectingOffer(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          {rejectingOffer ? (
            <form
              className="grid gap-4"
              onSubmit={(event) => {
                event.preventDefault()
                void rejectOffer(rejectingOffer)
              }}
            >
              <DialogHeader>
                <DialogTitle>Reject quote</DialogTitle>
                <DialogDescription>
                  Quote from {farmerLabel(rejectingOffer)}: ₹{rejectingOffer.offeredPricePerKg} / kg
                  for {rejectingOffer.quantityQuintals} quintals. The farmer sees your reason in My quotes.
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-2">
                <Label htmlFor="reject-reason">Reason</Label>
                <Textarea
                  id="reject-reason"
                  rows={3}
                  placeholder="For example: moisture is too high for this week's buying."
                  value={rejectReason}
                  onChange={(event) => setRejectReason(event.target.value)}
                />
              </div>
              {decisionError ? <p className="text-sm text-destructive" role="alert">{decisionError}</p> : null}
              <DialogFooter>
                <DialogClose render={<Button type="button" variant="outline" disabled={deciding} />}>
                  Cancel
                </DialogClose>
                <Button type="submit" variant="destructive" disabled={deciding}>
                  {rejectMutation.isPending ? 'Rejecting…' : 'Reject quote'}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  )
}
