import { CaretLeftIcon, CaretRightIcon, PhoneIcon, XIcon } from '@phosphor-icons/react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'

import { DatePicker } from '@/components/date-picker'
import { FarmerAvatar } from '@/components/farmer-avatar'
import { farmerLabel } from '@/components/farmer-cell'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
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
import { cn } from '@/lib/utils'
import { DetailRow, formatPhone, StatusBadge } from '@/pages/farmer-detail'

const HIGH_MOISTURE_THRESHOLD = 7.5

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

function priceSpreadLabel(offered: string, base: string) {
  const diff = Number(offered) - Number(base)
  if (!Number.isFinite(diff)) return { text: `Base ₹${formatPrice(base)} / kg`, below: false }
  if (Math.abs(diff) < 0.0001) return { text: `At base ₹${formatPrice(base)} / kg`, below: false }
  const amount = formatPrice(Math.abs(diff).toFixed(4))
  return diff > 0
    ? { text: `+₹${amount} above base ₹${formatPrice(base)}`, below: false }
    : { text: `−₹${amount} below base ₹${formatPrice(base)}`, below: true }
}

type InlineAction = {
  kind: 'accept' | 'reject'
  /** The exact terms being confirmed. Background refreshes must not change them under the admin. */
  offer: AdminOffer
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
  const [action, setAction] = useState<InlineAction | null>(null)
  // DD-MM-YYYY, or '' to accept without a pickup date. Never prefilled: the farmer is told this
  // date straight away, so it must be one the admin picked.
  const [pickupDate, setPickupDate] = useState('')
  const [rejectReason, setRejectReason] = useState('')
  const [decisionError, setDecisionError] = useState<string | null>(null)

  const index = offers.findIndex((item) => item.id === quoteId)
  const found = index === -1 ? null : offers[index]
  if (found && found !== lastSeen) setLastSeen(found)
  // Keep the last quote on screen if it leaves the list mid-review, and while the panel slides out.
  const offer = found ?? (!quoteId || lastSeen?.id === quoteId ? lastSeen : null)
  const missing = Boolean(quoteId) && !loading && !found && decidedId !== quoteId
  const activeAction = action && offer && action.offer.id === offer.id ? action : null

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

  // J / K keyboard stepping while viewing the quote overview (disabled while typing or confirming).
  useEffect(() => {
    if (!quoteId || activeAction || deciding) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return
      }
      if (event.key === 'j' && index >= 0 && index < offers.length - 1) {
        event.preventDefault()
        cue('navigate', { emphasis: 'subtle', direction: 'forward' })
        onSelect(offers[index + 1].id)
      } else if (event.key === 'k' && index > 0) {
        event.preventDefault()
        cue('navigate', { emphasis: 'subtle', direction: 'back' })
        onSelect(offers[index - 1].id)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [quoteId, activeAction, deciding, index, offers, onSelect])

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
      setAction(null)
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
      // the panel, so a quote the farmer just revised can be reviewed and accepted as it is now.
      // Other cached searches may hold older copies, so only ever move to a newer one.
      const latest = queryClient
        .getQueriesData<{ offers: AdminOffer[] }>({
          queryKey: queryKeys.offers,
        })
        .flatMap(([, data]) => data?.offers ?? [])
        .filter((candidate) => candidate.id === target.id)
        .reduce((newest, candidate) => (candidate.updatedAt > newest.updatedAt ? candidate : newest), target)
      setAction({ kind: 'accept', offer: latest })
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
      setAction(null)
      onSelect(next)
      toastSuccess(`Rejected ${farmerLabel(target)}’s quote.`)
    } catch (requestError) {
      setDecidedId(null)
      setDecisionError(getErrorMessage(requestError))
    }
  }

  const displayedOffer = activeAction ? activeAction.offer : offer
  const pickupIso = indianDateToIso(pickupDate)
  const expiry = displayedOffer ? formatExpiry(displayedOffer.expiresAt, now) : null
  const spread = displayedOffer
    ? priceSpreadLabel(displayedOffer.offeredPricePerKg, displayedOffer.basePricePerKg)
    : null
  const estTotal = displayedOffer ? payableFor(displayedOffer.quantityKg, displayedOffer.offeredPricePerKg) : null
  const highMoisture = displayedOffer ? Number(displayedOffer.moisturePercent) > HIGH_MOISTURE_THRESHOLD : false
  const place = displayedOffer ? [displayedOffer.farmerVillage, displayedOffer.farmerMandal].filter(Boolean).join(', ') : ''
  const farm = displayedOffer?.farmerFarmSizeAcres
    ? `${formatPrice(displayedOffer.farmerFarmSizeAcres)} acres · ${displayedOffer.farmerCocoaTreeCount?.toLocaleString('en-IN') ?? '—'} trees`
    : null

  return (
    <Dialog
      open={quoteId !== undefined}
      onOpenChange={(open) => {
        if (!open && !deciding) {
          setAction(null)
          onSelect(undefined)
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[90vh] w-full max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && activeAction && !deciding) {
            event.preventDefault()
            event.stopPropagation()
            setDecisionError(null)
            setAction(null)
          }
        }}
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b px-5 py-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Quote review</span>
            {found ? (
              <span className="text-xs text-muted-foreground tabular-nums">
                · {index + 1} of {offers.length}
              </span>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {found ? (
              <>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Previous quote"
                  title="Previous quote (K)"
                  disabled={index === 0 || deciding}
                  onClick={() => {
                    setAction(null)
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
                  title="Next quote (J)"
                  disabled={index === offers.length - 1 || deciding}
                  onClick={() => {
                    setAction(null)
                    cue('navigate', { emphasis: 'subtle', direction: 'forward' })
                    onSelect(offers[index + 1].id)
                  }}
                >
                  <CaretRightIcon aria-hidden />
                </Button>
              </>
            ) : null}
            <DialogClose render={<Button variant="ghost" size="icon-sm" aria-label="Close" disabled={deciding} />}>
              <XIcon aria-hidden />
            </DialogClose>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {displayedOffer ? (
            <aside className="grid content-start gap-4 border-b bg-muted/25 p-5 md:w-64 md:shrink-0 md:overflow-y-auto md:border-r md:border-b-0">
              <div className="grid justify-items-center gap-3 text-center">
                <FarmerAvatar
                  avatarUrl={displayedOffer.farmerAvatarUrl}
                  name={displayedOffer.farmerName}
                  size="lg"
                  className="size-20 shrink-0"
                />
                <div className="grid justify-items-center gap-1.5">
                  <DialogTitle className="text-base leading-snug">
                    <Link
                      to="/farmers/$farmerId"
                      params={{ farmerId: displayedOffer.farmerUserId }}
                      className="underline-offset-4 hover:underline"
                    >
                      {farmerLabel(displayedOffer, 'Unknown farmer')}
                    </Link>
                  </DialogTitle>
                  <StatusBadge status={displayedOffer.status} />
                  <DialogDescription className="text-xs tabular-nums">
                    {displayedOffer.farmerPhoneNumber ? (
                      <a
                        href={`tel:${displayedOffer.farmerPhoneNumber}`}
                        className="inline-flex w-fit items-center gap-1 text-foreground/85 underline-offset-4 hover:text-foreground hover:underline"
                      >
                        <PhoneIcon className="size-3.5" aria-hidden />
                        {formatPhone(displayedOffer.farmerPhoneNumber)}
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
            <div key={displayedOffer?.id} className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto p-5">
              {missing ? (
                <Alert>
                  <AlertDescription>
                    This quote is no longer in this list. It may have been decided, revised, withdrawn or expired, or it
                    may not match your search.
                  </AlertDescription>
                </Alert>
              ) : null}

              {displayedOffer && expiry && spread ? (
                <>
                  {/* Offer terms & grading card */}
                  <section className="grid gap-3.5 rounded-xl border bg-muted/20 p-4">
                    <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-3.5 tabular-nums">
                      <div>
                        <p className="font-heading text-3xl leading-none font-semibold">
                          ₹{displayedOffer.offeredPricePerKg}{' '}
                          <span className="text-sm font-normal text-muted-foreground">/ kg</span>
                        </p>
                        <p
                          className={cn(
                            'mt-1 text-xs',
                            spread.below ? 'font-medium text-destructive' : 'text-muted-foreground',
                          )}
                        >
                          {spread.text}
                        </p>
                      </div>
                      <div className="grid justify-items-end gap-0.5">
                        <span className="font-heading text-lg font-medium">{displayedOffer.quantityQuintals} qtl</span>
                        {estTotal ? (
                          <span className="text-xs text-muted-foreground">Est. {formatRupees(estTotal)}</span>
                        ) : null}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                      <div className="rounded-lg border bg-background px-3 py-2">
                        <span className="block text-[11px] text-muted-foreground">Moisture</span>
                        <span className={cn('mt-0.5 block text-sm font-medium', highMoisture && 'text-destructive')}>
                          {displayedOffer.moisturePercent}%
                        </span>
                      </div>
                      <div className="rounded-lg border bg-background px-3 py-2">
                        <span className="block text-[11px] text-muted-foreground">Beans / 100 g</span>
                        <span className="mt-0.5 block text-sm font-medium">{displayedOffer.beanCountPer100g}</span>
                      </div>
                      <div className="rounded-lg border bg-background px-3 py-2">
                        <span className="block text-[11px] text-muted-foreground">Expiry</span>
                        <span
                          className={cn(
                            'mt-0.5 block truncate text-sm font-medium',
                            expiry.urgent && 'text-destructive',
                          )}
                        >
                          {expiry.label}
                        </span>
                      </div>
                    </div>

                    <dl className="text-sm">
                      {estTotal ? (
                        <DetailRow
                          label={`Estimated total (${trimZeros(displayedOffer.quantityKg)} kg × ₹${trimZeros(displayedOffer.offeredPricePerKg)}/kg)`}
                          value={formatRupees(estTotal)}
                        />
                      ) : null}
                      <DetailRow label="Ready date" value={formatDateForIndia(displayedOffer.readyOn)} />
                      <DetailRow label="Pickup address" value={displayedOffer.pickupLocation ?? 'Not provided'} />
                      <DetailRow label="Quote raised on" value={formatSubmittedAt(displayedOffer.submittedAt)} />
                    </dl>
                  </section>

                  {/* Inline Accept confirmation (no stacked modal) */}
                  {activeAction?.kind === 'accept' ? (
                    <section className="grid gap-4 rounded-xl border bg-background p-4 shadow-xs">
                      <div className="grid gap-1">
                        <h3 className="font-heading text-sm font-semibold">Accept quote &amp; create deal</h3>
                        <p className="text-xs text-muted-foreground">
                          Locks ₹{activeAction.offer.offeredPricePerKg} / kg for {activeAction.offer.quantityQuintals}{' '}
                          quintals, even if the base price changes later.
                        </p>
                      </div>

                      {activeAction.offer.pickupLocation ? (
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
                          {pickupIso && pickupIso < activeAction.offer.readyOn ? (
                            <p className="text-xs font-medium text-destructive" role="status">
                              This is before the farmer’s ready date ({formatDateForIndia(activeAction.offer.readyOn)}).
                              Check with them first.
                            </p>
                          ) : null}
                          <p className="text-xs text-muted-foreground">Pickup from: {activeAction.offer.pickupLocation}</p>
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          This quote has no pickup address yet. You can schedule a date once the farmer adds one in the
                          app.
                        </p>
                      )}

                      {decisionError ? (
                        <p className="text-xs text-destructive" role="alert">
                          {decisionError}
                        </p>
                      ) : null}

                      <div className="flex justify-end gap-2 border-t pt-3">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={deciding}
                          onClick={() => {
                            setDecisionError(null)
                            setAction(null)
                          }}
                        >
                          Back
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={deciding || activeAction.offer.status !== 'pending'}
                          onClick={() => void acceptOffer(activeAction.offer)}
                        >
                          {acceptMutation.isPending
                            ? 'Accepting…'
                            : pickupIso
                              ? 'Accept & schedule pickup'
                              : 'Accept without a date'}
                        </Button>
                      </div>
                    </section>
                  ) : null}

                  {/* Inline Reject form (no stacked modal) */}
                  {activeAction?.kind === 'reject' ? (
                    <form
                      className="grid gap-4 rounded-xl border border-destructive/30 bg-background p-4 shadow-xs"
                      onSubmit={(event) => {
                        event.preventDefault()
                        void rejectOffer(activeAction.offer)
                      }}
                    >
                      <div className="grid gap-1">
                        <h3 className="font-heading text-sm font-semibold">Reject quote</h3>
                        <p className="text-xs text-muted-foreground">
                          Your reason is shown to {farmerLabel(activeAction.offer)} in My quotes and kept in the audit
                          log.
                        </p>
                      </div>

                      <div className="grid gap-2">
                        <Label htmlFor="reject-reason" className="text-xs">
                          Reason
                        </Label>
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
                                size="xs"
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
                          autoFocus
                          placeholder="Pick a reason above or write your own."
                          value={rejectReason}
                          onChange={(event) => setRejectReason(event.target.value)}
                        />
                      </div>

                      {decisionError ? (
                        <p className="text-xs text-destructive" role="alert">
                          {decisionError}
                        </p>
                      ) : null}

                      <div className="flex justify-end gap-2 border-t pt-3">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={deciding}
                          onClick={() => {
                            setDecisionError(null)
                            setAction(null)
                          }}
                        >
                          Back
                        </Button>
                        <Button type="submit" variant="destructive" size="sm" disabled={deciding}>
                          {rejectMutation.isPending ? 'Rejecting…' : 'Reject quote'}
                        </Button>
                      </div>
                    </form>
                  ) : null}
                </>
              ) : (
                <div className="grid gap-1">
                  <DialogTitle className="text-base">{loading ? 'Loading quote…' : 'Quote'}</DialogTitle>
                  <DialogDescription>{loading ? 'Fetching quote details…' : 'Not in this list'}</DialogDescription>
                </div>
              )}
            </div>

            {displayedOffer && !activeAction ? (
              <footer className="grid shrink-0 gap-3 border-t bg-muted/15 px-5 py-4">
                {displayedOffer.status !== 'pending' ? (
                  <p className="text-xs text-muted-foreground">
                    The base price changed, so the farmer needs to revise this quote before you can accept it.
                  </p>
                ) : null}
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    className="flex-1"
                    disabled={deciding || !found}
                    onClick={() => {
                      setDecisionError(null)
                      setRejectReason('')
                      setAction({ kind: 'reject', offer: displayedOffer })
                    }}
                  >
                    Reject
                  </Button>
                  {displayedOffer.status === 'pending' ? (
                    <Button
                      className="flex-1"
                      disabled={deciding || !found}
                      onClick={() => {
                        setDecisionError(null)
                        setPickupDate('')
                        setAction({ kind: 'accept', offer: displayedOffer })
                      }}
                    >
                      Accept
                    </Button>
                  ) : null}
                </div>
                {found && offers.length > 1 ? (
                  <p className="hidden text-center text-[11px] text-muted-foreground sm:block">
                    Press <kbd className="rounded border bg-background px-1 py-0.5 font-sans">J</kbd> /{' '}
                    <kbd className="rounded border bg-background px-1 py-0.5 font-sans">K</kbd> to step through quotes
                  </p>
                ) : null}
              </footer>
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
