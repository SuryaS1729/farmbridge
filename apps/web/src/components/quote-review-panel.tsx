import { CaretLeftIcon, CaretRightIcon, PhoneIcon, XIcon } from '@phosphor-icons/react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'

import { DatePicker } from '@/components/date-picker'
import { FarmerAvatar } from '@/components/farmer-avatar'
import { farmerLabel } from '@/components/farmer-cell'
import { Alert, AlertDescription } from '@/components/ui/alert'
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
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { apiRequest, getErrorMessage } from '@/lib/api'
import {
  formatDateForIndia,
  formatExpiry,
  formatPrice,
  formatRupees,
  formatSubmittedAt,
  indianDateToIso,
  payableFor,
} from '@/lib/format'
import type { AdminOffer } from '@/lib/offers'
import { invalidateQueries, queryKeys } from '@/lib/queries'
import { cue } from '@/lib/sound'
import { toastSuccess } from '@/lib/toast'
import { useNow } from '@/lib/use-now'
import { DetailRow, formatPhone, StatusBadge } from '@/pages/farmer-detail'

// The farmer reads these in the app, so they are full sentences in plain words.
const commonRejectReasons = [
  'Moisture is too high.',
  'Beans are too small.',
  'The price is too high for us today.',
  'We have enough cocoa for now.',
  'The ready date is too late.',
]

/** "250.000" as "250", "120.50" as "120.5". */
function trimZeros(value: string) {
  return value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value
}

/** Adds a common reason to what's typed, or takes it out if it's already there. */
function toggleReason(current: string, reason: string) {
  const next = current.includes(reason) ? current.replace(reason, '') : `${current.trim()} ${reason}`
  return next.replace(/ {2,}/g, ' ').trim()
}

type QuoteReviewPanelProps = {
  /** The open quote, or undefined when the panel is closed. */
  quoteId: string | undefined
  /** The quotes in the list behind the panel, in the order shown. */
  offers: AdminOffer[]
  loading: boolean
  onSelect: (quoteId: string | undefined) => void
}

export function QuoteReviewPanel({ quoteId, offers, loading, onSelect }: QuoteReviewPanelProps) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const now = useNow()
  const [lastSeen, setLastSeen] = useState<AdminOffer | null>(null)
  // A quote being decided leaves the list before the panel moves on; don't report it as missing.
  const [decidedId, setDecidedId] = useState<string | null>(null)
  // The exact terms being confirmed. Background refreshes must not change them under the admin.
  const [acceptingOffer, setAcceptingOffer] = useState<AdminOffer | null>(null)
  // DD-MM-YYYY, or '' to accept without a pickup date. Never prefilled: the farmer is told this
  // date straight away, so it must be one the admin picked.
  const [pickupDate, setPickupDate] = useState('')
  const [rejectingOffer, setRejectingOffer] = useState<AdminOffer | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [decisionError, setDecisionError] = useState<string | null>(null)

  const index = offers.findIndex((item) => item.id === quoteId)
  const found = index === -1 ? null : offers[index]
  if (found && found !== lastSeen) setLastSeen(found)
  // Keep the last quote on screen if it leaves the list mid-review, and while the panel slides out.
  const offer = found ?? (!quoteId || lastSeen?.id === quoteId ? lastSeen : null)
  const missing = Boolean(quoteId) && !loading && !found && decidedId !== quoteId

  // Each mutation stays pending until the on-screen data it affects has refetched, so the table
  // never shows the old row after "Saving…" clears. ['farmers'] also covers every farmer detail page.
  const acceptMutation = useMutation({
    // updatedAt as shown on screen: the API refuses if the farmer revised the quote since.
    mutationFn: ({ target, pickupScheduledOn }: { target: AdminOffer; pickupScheduledOn?: string }) =>
      apiRequest<{ deal: { id: string } }>(`/api/admin/offers/${target.id}/accept`, {
        method: 'POST',
        body: { expectedUpdatedAt: target.updatedAt, pickupScheduledOn },
      }),
    onSuccess: () => invalidateQueries(queryKeys.offers, queryKeys.deals, queryKeys.farmers),
    // A refused accept usually means the quote changed or expired: reload so the admin sees the latest.
    onError: () => invalidateQueries(queryKeys.offers),
  })

  const rejectMutation = useMutation({
    mutationFn: ({ offerId, reason }: { offerId: string; reason: string }) =>
      apiRequest(`/api/admin/offers/${offerId}/reject`, {
        method: 'POST',
        body: { reason },
      }),
    onSuccess: () => invalidateQueries(queryKeys.offers, queryKeys.farmers),
  })

  const deciding = acceptMutation.isPending || rejectMutation.isPending

  /** The next quote in the list with the same status, wrapping round to any skipped earlier. */
  function nextQuoteId(current: AdminOffer) {
    const position = offers.findIndex((item) => item.id === current.id)
    return [...offers.slice(position + 1), ...offers.slice(0, Math.max(position, 0))].find(
      (item) => item.status === current.status,
    )?.id
  }

  // Validation messages and API errors share one message slot, so the
  // handlers below use mutateAsync and route failures into that slot.
  async function acceptOffer(target: AdminOffer) {
    const pickupScheduledOn = indianDateToIso(pickupDate) ?? undefined
    const next = nextQuoteId(target)
    setDecisionError(null)
    setDecidedId(target.id)
    try {
      const result = await acceptMutation.mutateAsync({
        target,
        pickupScheduledOn,
      })
      setAcceptingOffer(null)
      onSelect(next)
      const followUp = pickupScheduledOn
        ? `Pickup set for ${formatDateForIndia(pickupScheduledOn)}.`
        : target.pickupLocation
          ? 'Ready to schedule pickup.'
          : 'Waiting on farmer to add a pickup location.'
      const createdDealId = result?.deal?.id
      toastSuccess(
        `Accepted ${farmerLabel(target)}’s quote. ${followUp}`,
        createdDealId
          ? {
              label: 'Open deal',
              onClick: () =>
                void navigate({
                  to: '/deals',
                  search: { deal: createdDealId },
                }),
            }
          : undefined,
        { emphasis: 'strong' },
      )
    } catch (requestError) {
      setDecidedId(null)
      setDecisionError(getErrorMessage(requestError))
      // The offers list has refetched by now (onError waits for it). Show the latest terms in
      // the dialog, so a quote the farmer just revised can be reviewed and accepted as it is now.
      // Other cached searches may hold older copies, so only ever move to a newer one.
      const latest = queryClient
        .getQueriesData<{ offers: AdminOffer[] }>({
          queryKey: queryKeys.offers,
        })
        .flatMap(([, data]) => data?.offers ?? [])
        .filter((candidate) => candidate.id === target.id)
        .reduce((newest, candidate) => (candidate.updatedAt > newest.updatedAt ? candidate : newest), target)
      setAcceptingOffer(latest)
      // The date was picked for the old terms, so have the admin pick again if the quote changed.
      if (latest !== target) setPickupDate('')
    }
  }

  async function rejectOffer(target: AdminOffer) {
    const reason = rejectReason.trim()
    if (!reason) {
      setDecisionError('Enter a rejection reason. It is shown to the farmer and kept in the audit record.')
      return
    }
    const next = nextQuoteId(target)
    setDecisionError(null)
    setDecidedId(target.id)
    try {
      await rejectMutation.mutateAsync({ offerId: target.id, reason })
      setRejectingOffer(null)
      onSelect(next)
      toastSuccess(`Rejected ${farmerLabel(target)}’s quote.`)
    } catch (requestError) {
      setDecidedId(null)
      setDecisionError(getErrorMessage(requestError))
    }
  }

  const pickupIso = indianDateToIso(pickupDate)
  const expiry = offer ? formatExpiry(offer.expiresAt, now) : null
  const place = offer ? [offer.farmerVillage, offer.farmerMandal].filter(Boolean).join(', ') : ''

  const farm = offer?.farmerFarmSizeAcres
    ? `${formatPrice(offer.farmerFarmSizeAcres)} acres · ${offer.farmerCocoaTreeCount?.toLocaleString('en-IN') ?? '—'} trees`
    : null

  return (
    <Dialog
      open={quoteId !== undefined}
      onOpenChange={(open) => {
        if (!open && !deciding) onSelect(undefined)
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[90vh] w-full max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl"
      >
        <header className="flex items-center justify-between gap-3 border-b px-5 py-3">
          <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Quote review</span>
          <div className="flex shrink-0 items-center gap-1">
            {found ? (
              <>
                <span className="mr-1 text-xs text-muted-foreground tabular-nums">
                  {index + 1} of {offers.length}
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Previous quote"
                  disabled={index === 0}
                  onClick={() => {
                    cue('navigate', { emphasis: 'subtle', direction: 'back' })
                    onSelect(offers[index - 1].id)
                  }}
                >
                  <CaretLeftIcon aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Next quote"
                  disabled={index === offers.length - 1}
                  onClick={() => {
                    cue('navigate', {
                      emphasis: 'subtle',
                      direction: 'forward',
                    })
                    onSelect(offers[index + 1].id)
                  }}
                >
                  <CaretRightIcon aria-hidden />
                </Button>
              </>
            ) : null}
            <DialogClose render={<Button variant="ghost" size="icon-sm" aria-label="Close" />}>
              <XIcon aria-hidden />
            </DialogClose>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {offer ? (
            <aside className="grid content-start gap-4 border-b bg-muted/25 p-5 md:w-72 md:shrink-0 md:overflow-y-auto md:border-r md:border-b-0">
              <div className="grid justify-items-center gap-3 text-center">
                <FarmerAvatar
                  avatarUrl={offer.farmerAvatarUrl}
                  name={offer.farmerName}
                  size="lg"
                  className="size-24 shrink-0"
                />
                <div className="grid justify-items-center gap-1.5">
                  <DialogTitle className="text-base leading-snug">
                    <Link
                      to="/farmers/$farmerId"
                      params={{ farmerId: offer.farmerUserId }}
                      className="underline-offset-4 hover:underline"
                    >
                      {farmerLabel(offer, 'Unknown farmer')}
                    </Link>
                  </DialogTitle>
                  <StatusBadge status={offer.status} />
                  <DialogDescription className="text-xs tabular-nums">
                    {offer.farmerPhoneNumber ? (
                      <a
                        href={`tel:${offer.farmerPhoneNumber}`}
                        className="inline-flex w-fit items-center gap-1 text-foreground/85 underline-offset-4 hover:text-foreground hover:underline"
                      >
                        <PhoneIcon className="size-3.5" aria-hidden />
                        {formatPhone(offer.farmerPhoneNumber)}
                      </a>
                    ) : null}
                  </DialogDescription>
                </div>
              </div>

              {place || farm ? (
                <dl className="grid gap-3 border-t pt-3 text-xs">
                  {place ? (
                    <div className="grid gap-0.5">
                      <dt className="text-[11px] tracking-wide text-muted-foreground uppercase">Location</dt>
                      <dd className="font-medium text-foreground">{place}</dd>
                    </div>
                  ) : null}
                  {farm ? (
                    <div className="grid gap-0.5">
                      <dt className="text-[11px] tracking-wide text-muted-foreground uppercase">Farm</dt>
                      <dd className="font-medium text-foreground tabular-nums">{farm}</dd>
                    </div>
                  ) : null}
                </dl>
              ) : null}
            </aside>
          ) : null}

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {/* Keyed so each quote starts scrolled to the top. */}
            <div key={offer?.id} className="grid flex-1 content-start gap-4 overflow-y-auto p-5">
              {missing ? (
                <Alert>
                  <AlertDescription>
                    This quote is no longer in this list. It may have been decided, revised, withdrawn or expired, or it
                    may not match your search.
                  </AlertDescription>
                </Alert>
              ) : null}

              {offer && expiry ? (
                <>
                  {/* Deal / quote card */}
                  <section className="grid gap-3 border bg-background p-4">
                    <div className="flex items-end justify-between gap-4 border-b pb-3 tabular-nums">
                      <div>
                        <p className="font-heading text-3xl leading-none">
                          ₹{offer.offeredPricePerKg}{' '}
                          <span className="text-sm font-normal text-muted-foreground">/ kg</span>
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Base ₹{formatPrice(offer.basePricePerKg)} / kg
                        </p>
                      </div>
                      <div className="grid justify-items-end gap-1">
                        <span className="font-heading text-lg font-medium">{offer.quantityQuintals} qtl</span>
                        <span
                          className={
                            expiry.urgent ? 'text-xs font-medium text-destructive' : 'text-xs text-muted-foreground'
                          }
                        >
                          {expiry.label}
                        </span>
                      </div>
                    </div>

                    <dl className="text-sm">
                      {(() => {
                        const total = payableFor(offer.quantityKg, offer.offeredPricePerKg)
                        return total ? (
                          <DetailRow
                            label={`Estimated total (${trimZeros(offer.quantityKg)} kg × ₹${trimZeros(offer.offeredPricePerKg)}/kg)`}
                            value={formatRupees(total)}
                          />
                        ) : null
                      })()}
                      <DetailRow label="Moisture (self-reported)" value={`${offer.moisturePercent}%`} />
                      <DetailRow label="Beans per 100 g" value={offer.beanCountPer100g} />
                      <DetailRow label="Ready date" value={formatDateForIndia(offer.readyOn)} />
                      <DetailRow label="Pickup address" value={offer.pickupLocation ?? 'Not provided'} />
                      <DetailRow label="Quote raised on" value={formatSubmittedAt(offer.submittedAt)} />
                    </dl>
                  </section>
                </>
              ) : (
                <div className="grid gap-1">
                  <DialogTitle className="text-base">{loading ? 'Loading quote…' : 'Quote'}</DialogTitle>
                  <DialogDescription>{loading ? 'Fetching quote details…' : 'Not in this list'}</DialogDescription>
                </div>
              )}
            </div>

            {offer ? (
              <footer className="grid gap-3 border-t bg-muted/15 px-5 py-4">
                {offer.status !== 'pending' ? (
                  <p className="text-xs text-muted-foreground">
                    The base price changed, so the farmer needs to revise this quote before you can accept it.
                  </p>
                ) : null}
                <div className="flex gap-2">
                  <Button
                    size="lg"
                    variant="outline"
                    className="flex-1"
                    disabled={deciding || !found}
                    onClick={() => {
                      setDecisionError(null)
                      setRejectReason('')
                      setRejectingOffer(offer)
                    }}
                  >
                    Reject
                  </Button>
                  {offer.status === 'pending' ? (
                    <Button
                      size="lg"
                      className="flex-1"
                      disabled={deciding || !found}
                      onClick={() => {
                        setDecisionError(null)
                        setPickupDate('')
                        setAcceptingOffer(offer)
                      }}
                    >
                      Accept
                    </Button>
                  ) : null}
                </div>
              </footer>
            ) : null}
          </div>
        </div>

        {/* Inside the panel, so closing one of these doesn't also close the panel. */}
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
                    These terms from {farmerLabel(acceptingOffer)} will be locked into the deal, even if the base price
                    changes later.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1 bg-muted px-3 py-2 text-sm">
                  <dt className="text-muted-foreground">Price</dt>
                  <dd className="text-right tabular-nums">₹{acceptingOffer.offeredPricePerKg} / kg</dd>
                  <dt className="text-muted-foreground">Quantity</dt>
                  <dd className="text-right tabular-nums">{acceptingOffer.quantityQuintals} quintals</dd>
                  {(() => {
                    const total = payableFor(acceptingOffer.quantityKg, acceptingOffer.offeredPricePerKg)
                    return total ? (
                      <>
                        <dt className="text-muted-foreground">
                          Estimated total ({trimZeros(acceptingOffer.quantityKg)} kg × ₹
                          {trimZeros(acceptingOffer.offeredPricePerKg)}/kg)
                        </dt>
                        <dd className="text-right tabular-nums">{formatRupees(total)}</dd>
                      </>
                    ) : null
                  })()}
                  <dt className="text-muted-foreground">Moisture</dt>
                  <dd className="text-right tabular-nums">{acceptingOffer.moisturePercent}%</dd>
                  <dt className="text-muted-foreground">Bean count</dt>
                  <dd className="text-right tabular-nums">{acceptingOffer.beanCountPer100g} per 100 g</dd>
                  <dt className="text-muted-foreground">Ready date</dt>
                  <dd className="text-right tabular-nums">{formatDateForIndia(acceptingOffer.readyOn)}</dd>
                </dl>
                {acceptingOffer.pickupLocation ? (
                  <div className="grid gap-2 text-sm">
                    <Label htmlFor="accept-pickup-date">
                      Pickup date <span className="text-muted-foreground">(optional)</span>
                    </Label>
                    <div className="flex gap-2">
                      <DatePicker
                        id="accept-pickup-date"
                        className="w-auto flex-1"
                        placeholder="No date picked"
                        disablePast
                        value={pickupDate}
                        onChange={setPickupDate}
                      />
                      {pickupDate ? (
                        <Button type="button" variant="ghost" disabled={deciding} onClick={() => setPickupDate('')}>
                          Clear
                        </Button>
                      ) : null}
                    </div>
                    {pickupIso && pickupIso < acceptingOffer.readyOn ? (
                      <p className="font-medium text-destructive" role="status">
                        This is before the farmer’s ready date. Check with them first.
                      </p>
                    ) : null}
                    <p className="text-muted-foreground">Pickup from: {acceptingOffer.pickupLocation}</p>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    This quote has no pickup address. You can set a date once the farmer adds one in the app.
                  </p>
                )}
                {decisionError ? (
                  <p className="text-sm text-destructive" role="alert">
                    {decisionError}
                  </p>
                ) : null}
                <AlertDialogFooter>
                  <AlertDialogCancel disabled={deciding}>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    disabled={deciding || acceptingOffer.status !== 'pending'}
                    onClick={() => void acceptOffer(acceptingOffer)}
                  >
                    {acceptMutation.isPending
                      ? 'Accepting…'
                      : pickupIso
                        ? 'Accept & schedule pickup'
                        : 'Accept without a date'}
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
                    Quote from {farmerLabel(rejectingOffer)}: ₹{rejectingOffer.offeredPricePerKg} / kg for{' '}
                    {rejectingOffer.quantityQuintals} quintals. The farmer sees your reason in My quotes.
                  </DialogDescription>
                </DialogHeader>
                <div className="grid gap-2">
                  <Label htmlFor="reject-reason">Reason</Label>
                  <div
                    className="flex flex-wrap gap-1.5"
                    role="group"
                    aria-label="Common reasons"
                    data-cuelume-emphasis="subtle"
                  >
                    {commonRejectReasons.map((reason) => {
                      const selected = rejectReason.includes(reason)
                      return (
                        <Button
                          key={reason}
                          type="button"
                          size="sm"
                          variant={selected ? 'default' : 'outline'}
                          aria-pressed={selected}
                          disabled={deciding}
                          data-cuelume-toggle=""
                          onClick={() => setRejectReason((current) => toggleReason(current, reason))}
                        >
                          {reason.replace(/\.$/, '')}
                        </Button>
                      )
                    })}
                  </div>
                  <Textarea
                    id="reject-reason"
                    rows={3}
                    maxLength={500}
                    placeholder="Pick a reason above or write your own."
                    value={rejectReason}
                    onChange={(event) => setRejectReason(event.target.value)}
                  />
                </div>
                {decisionError ? (
                  <p className="text-sm text-destructive" role="alert">
                    {decisionError}
                  </p>
                ) : null}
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
      </DialogContent>
    </Dialog>
  )
}
