import { PencilSimpleIcon } from '@phosphor-icons/react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { PriceHistoryCard } from '@/components/price-history-card'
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
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '@/components/ui/input-group'
import { Label } from '@/components/ui/label'
import { apiRequest, getErrorMessage } from '@/lib/api'
import { formatDateForIndia, formatPrice } from '@/lib/format'
import { priceHistoryQueryOptions, type DailyPrice, type TodayPrice } from '@/lib/price'
import { invalidateQueries, queryKeys } from '@/lib/queries'
import { cue } from '@/lib/sound'
import { toastSuccess } from '@/lib/toast'
import { cn } from '@/lib/utils'

type PriceUnit = 'quintal' | 'kg'

const pricePatterns: Record<PriceUnit, RegExp> = {
  quintal: /^\d{1,10}(?:\.\d{1,2})?$/,
  kg: /^\d{1,8}(?:\.\d{1,4})?$/,
}

// Convert with integer math so prices never pick up floating-point error.
// A 2-decimal quintal price is always an exact 4-decimal kg price (1 quintal = 100 kg).
function convertPriceInput(value: string, from: PriceUnit, to: PriceUnit) {
  if (from === to || !pricePatterns[from].test(value)) return value
  const [whole, fraction = ''] = value.split('.')
  if (to === 'kg') {
    const paisePerQuintal = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
    return formatPrice(`${paisePerQuintal / 10_000n}.${(paisePerQuintal % 10_000n).toString().padStart(4, '0')}`)
  }
  const tenThousandthsPerKg = BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, '0'))
  return formatPrice(`${tenThousandthsPerKg / 100n}.${(tenThousandthsPerKg % 100n).toString().padStart(2, '0')}`)
}

/** A valid price as integer paise per quintal (equal to ten-thousandths of a rupee per kg). */
function paisePerQuintal(value: string, unit: PriceUnit) {
  const [whole, fraction = ''] = value.split('.')
  return unit === 'quintal'
    ? BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
    : BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, '0'))
}

// A change this large from the current price gets an extra warning in the confirm dialog,
// to catch a slipped digit or the wrong unit before farmers see it.
const LARGE_PRICE_CHANGE_PERCENT = 10

type PriceConfirmation = {
  priceUnit: PriceUnit
  basePrice: string
  perQuintal: string
  perKg: string
  /** Change from the current published price, or null when nothing is published yet. */
  change: { perQuintal: string; percent: number } | null
}

function buildPriceConfirmation(
  basePrice: string,
  priceUnit: PriceUnit,
  current: DailyPrice | null | undefined,
): PriceConfirmation {
  let change: PriceConfirmation['change'] = null
  if (current) {
    const next = paisePerQuintal(basePrice, priceUnit)
    const previous = paisePerQuintal(current.basePricePerKg, 'kg')
    const diff = next - previous
    const abs = diff < 0n ? -diff : diff
    change = {
      perQuintal: `${diff < 0n ? '−' : '+'}${formatPrice(`${abs / 100n}.${(abs % 100n).toString().padStart(2, '0')}`)}`,
      percent: previous === 0n ? Infinity : (Number(diff) / Number(previous)) * 100,
    }
  }
  return {
    priceUnit,
    basePrice,
    perQuintal: priceUnit === 'quintal' ? formatPrice(basePrice) : convertPriceInput(basePrice, 'kg', 'quintal'),
    perKg: priceUnit === 'kg' ? formatPrice(basePrice) : convertPriceInput(basePrice, 'quintal', 'kg'),
    change,
  }
}

function priceInputFor(data: TodayPrice, unit: PriceUnit) {
  if (!data.price) return ''
  return formatPrice(unit === 'kg' ? data.price.basePricePerKg : data.price.basePricePerQuintal)
}

/** Groups the whole rupees Indian-style (25,000) and keeps the decimals as given. */
function groupRupees(value: string) {
  const [whole, fraction] = value.split('.')
  const grouped = new Intl.NumberFormat('en-IN').format(BigInt(whole))
  return fraction ? `${grouped}.${fraction}` : grouped
}

/** The most recent price published before today, from the last week, for context while setting today's. */
function usePreviousPrice(today: TodayPrice) {
  const history = useQuery(priceHistoryQueryOptions('week'))
  const earlier = (history.data?.points ?? []).filter((point) => point.businessDate < today.businessDate)
  return earlier[earlier.length - 1] ?? null
}

/** "▲ ₹5 (2.0%) since 04-12" against the previous published price. */
function ChangeSincePrevious({ current, previous }: { current: string; previous: { businessDate: string; basePricePerKg: string } }) {
  const now = paisePerQuintal(current, 'kg')
  const before = paisePerQuintal(previous.basePricePerKg, 'kg')
  if (before === 0n) return null
  const since = `since ${formatDateForIndia(previous.businessDate)}`
  if (now === before) return <span className="text-muted-foreground">No change {since}</span>
  const diff = now - before
  const abs = diff < 0n ? -diff : diff
  const rupees = formatPrice(`${abs / 10_000n}.${(abs % 10_000n).toString().padStart(4, '0')}`)
  const percent = (Number(abs) / Number(before)) * 100
  return (
    <span className={diff > 0n ? 'text-primary' : 'text-destructive'}>
      {diff > 0n ? '▲' : '▼'} ₹{groupRupees(rupees)} ({percent.toFixed(1)}%) {since}
    </span>
  )
}

function PriceEditor({
  today,
  previous,
  onCancel,
  onPublished,
}: {
  today: TodayPrice
  previous: { businessDate: string; basePricePerKg: string } | null
  /** Null when there is nothing to go back to, because no price is published yet. */
  onCancel: (() => void) | null
  onPublished: () => void
}) {
  // Filled in once when editing starts, so background refreshes never overwrite what's being typed.
  const [priceInput, setPriceInput] = useState(() => priceInputFor(today, 'kg'))
  const [priceUnit, setPriceUnit] = useState<PriceUnit>('kg')
  const [error, setError] = useState<string | null>(null)
  const [confirmingPrice, setConfirmingPrice] = useState<PriceConfirmation | null>(null)
  const [priceConfirmError, setPriceConfirmError] = useState<string | null>(null)

  const publishMutation = useMutation({
    mutationFn: (body: { priceUnit: PriceUnit; basePrice: string }) =>
      apiRequest('/api/admin/prices/today', { method: 'POST', body }),
    // A new price can flag pending quotes for revision, so offers and farmer histories change too.
    onSuccess: () => invalidateQueries(queryKeys.prices, queryKeys.offers, queryKeys.farmers),
  })

  const trimmed = priceInput.trim()
  const otherUnit: PriceUnit = priceUnit === 'kg' ? 'quintal' : 'kg'
  const converted = pricePatterns[priceUnit].test(trimmed) ? convertPriceInput(trimmed, priceUnit, otherUnit) : null

  // Submitting the form only opens the confirm dialog; the price is sent from there.
  function reviewPrice(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    if (!pricePatterns[priceUnit].test(trimmed)) {
      setError(
        priceUnit === 'kg'
          ? 'Enter a kg price with up to four decimal places.'
          : 'Enter a quintal price with up to two decimal places.',
      )
      return
    }
    if (paisePerQuintal(trimmed, priceUnit) === 0n) {
      setError('Enter a base price above ₹0.')
      return
    }

    setPriceConfirmError(null)
    const confirmation = buildPriceConfirmation(trimmed, priceUnit, today.price)
    if (confirmation.change && Math.abs(confirmation.change.percent) >= LARGE_PRICE_CHANGE_PERCENT) {
      cue('warning', { emphasis: 'subtle' })
    }
    setConfirmingPrice(confirmation)
  }

  async function publishPrice(confirmation: PriceConfirmation) {
    setPriceConfirmError(null)
    try {
      await publishMutation.mutateAsync({ priceUnit: confirmation.priceUnit, basePrice: confirmation.basePrice })
      toastSuccess('Today’s Cocoa price is published.', undefined, { emphasis: 'strong' })
      setConfirmingPrice(null)
      onPublished()
    } catch (requestError) {
      setPriceConfirmError(getErrorMessage(requestError))
    }
  }

  return (
    <>
      <form
        className="grid gap-4"
        onSubmit={reviewPrice}
        onKeyDown={(event) => {
          // Keys from the confirm dialog bubble here through the portal; Escape there only closes the dialog.
          if (event.key === 'Escape' && onCancel && !confirmingPrice) onCancel()
        }}
      >
        <div className="grid gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="price" className="text-sm font-medium">
              {today.price ? 'New base price' : 'Base price'}
            </Label>
            <div
              className="inline-flex items-center rounded-md border bg-muted/40 p-0.5"
              role="group"
              aria-label="Price unit"
              data-cuelume-emphasis="subtle"
            >
              {(['kg', 'quintal'] as const).map((unit) => (
                <button
                  key={unit}
                  type="button"
                  aria-pressed={priceUnit === unit}
                  data-cuelume-select=""
                  onClick={() => {
                    setPriceInput((current) => convertPriceInput(current, priceUnit, unit))
                    setPriceUnit(unit)
                  }}
                  className={cn(
                    'rounded-sm px-2.5 py-1 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                    priceUnit === unit
                      ? 'bg-background text-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {unit === 'quintal' ? 'Per quintal' : 'Per kg'}
                </button>
              ))}
            </div>
          </div>
          <InputGroup className="h-12">
            <InputGroupAddon className="pl-3.5">
              <InputGroupText className="font-heading text-xl">₹</InputGroupText>
            </InputGroupAddon>
            <InputGroupInput
              id="price"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              autoFocus
              className="h-full font-heading text-2xl tabular-nums md:text-2xl"
              placeholder={priceUnit === 'kg' ? '250.00' : '25000.00'}
              value={priceInput}
              onChange={(event) => setPriceInput(event.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby="price-help"
            />
            <InputGroupAddon align="inline-end" className="pr-3.5">
              <InputGroupText className="text-sm">per {priceUnit}</InputGroupText>
            </InputGroupAddon>
          </InputGroup>
          <p id="price-help" className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
            {converted && trimmed ? (
              <>
                That’s <span className="font-medium text-foreground">₹{groupRupees(converted)} per {otherUnit}</span>.{' '}
              </>
            ) : null}
            {priceUnit === 'kg' ? 'Up to four decimal places.' : 'Up to two decimal places.'} 1 quintal = 100 kg.
          </p>
          {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground tabular-nums">
            {previous
              ? `Last published ₹${groupRupees(formatPrice(previous.basePricePerKg))} / kg on ${formatDateForIndia(previous.businessDate)}.`
              : 'Farmers see this per kg and can’t quote below it.'}
          </p>
          <div className="flex gap-2">
            {onCancel ? (
              <Button type="button" size="sm" variant="outline" onClick={onCancel}>
                Cancel
              </Button>
            ) : null}
            <Button type="submit" size="sm">
              Review price
            </Button>
          </div>
        </div>
      </form>

      <AlertDialog
        open={confirmingPrice !== null}
        onOpenChange={(open) => {
          if (!open && !publishMutation.isPending) setConfirmingPrice(null)
        }}
      >
        <AlertDialogContent>
          {confirmingPrice ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {today.price ? 'Update today’s Cocoa price?' : 'Publish today’s Cocoa price?'}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  Check the base price before publishing. Farmers see it straight away for{' '}
                  {formatDateForIndia(today.businessDate)}. If you raise the price, pending quotes below it
                  are flagged for the farmer to revise.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <p className="flex items-baseline justify-center gap-1 font-heading tabular-nums">
                <span className="text-xl text-muted-foreground">₹</span>
                <span className="text-4xl">
                  {confirmingPrice.priceUnit === 'kg' ? confirmingPrice.perKg : confirmingPrice.perQuintal}
                </span>
                <span className="text-sm text-muted-foreground">
                  / {confirmingPrice.priceUnit === 'kg' ? 'kg' : 'quintal'}
                </span>
              </p>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 bg-muted px-3 py-2 text-sm">
                <dt className="text-muted-foreground">Per quintal</dt>
                <dd className="text-right tabular-nums">₹{confirmingPrice.perQuintal}</dd>
                <dt className="text-muted-foreground">Per kg</dt>
                <dd className="text-right tabular-nums">₹{confirmingPrice.perKg}</dd>
                {today.price && confirmingPrice.change ? (
                  <>
                    <dt className="text-muted-foreground">Current price</dt>
                    <dd className="text-right tabular-nums">
                      ₹{formatPrice(today.price.basePricePerQuintal)} / quintal
                    </dd>
                    <dt className="text-muted-foreground">Change</dt>
                    <dd className="text-right tabular-nums">
                      {confirmingPrice.change.percent === 0
                        ? 'No change'
                        : `${confirmingPrice.change.perQuintal} / quintal (${confirmingPrice.change.percent > 0 ? '+' : '−'}${Math.abs(confirmingPrice.change.percent).toFixed(1)}%)`}
                    </dd>
                  </>
                ) : null}
              </dl>
              {confirmingPrice.change && Math.abs(confirmingPrice.change.percent) >= LARGE_PRICE_CHANGE_PERCENT ? (
                <Alert variant="destructive">
                  <AlertDescription>
                    This is a {Math.abs(confirmingPrice.change.percent).toFixed(1)}% change from the current
                    price. Make sure the amount and unit are right.
                  </AlertDescription>
                </Alert>
              ) : null}
              {priceConfirmError ? (
                <p className="text-sm text-destructive" role="alert">{priceConfirmError}</p>
              ) : null}
              <AlertDialogFooter>
                <AlertDialogCancel disabled={publishMutation.isPending}>Go back and edit</AlertDialogCancel>
                <AlertDialogAction
                  disabled={publishMutation.isPending}
                  onClick={() => void publishPrice(confirmingPrice)}
                >
                  {publishMutation.isPending
                    ? 'Publishing…'
                    : `Publish ₹${confirmingPrice.priceUnit === 'kg' ? `${confirmingPrice.perKg} / kg` : `${confirmingPrice.perQuintal} / quintal`}`}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          ) : null}
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

/**
 * Today's Cocoa price, with in-place editing and optional embedded trend chart.
 * Nothing is sent until the confirm dialog. With no price published yet, the editor is open from the start.
 */
export function TodayPriceCard({
  today,
  includeHistory = false,
}: {
  today: TodayPrice
  includeHistory?: boolean
}) {
  const [editing, setEditing] = useState(false)
  const previous = usePreviousPrice(today)
  const price = today.price
  const showEditor = editing || !price

  return (
    <Card className={cn('gap-5', price ? undefined : 'ring-2 ring-destructive/50')}>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-base">Today’s Cocoa price</CardTitle>
          {!price ? <Badge variant="destructive">Not published</Badge> : null}
        </div>
        <CardDescription className="tabular-nums">
          {price
            ? `Published for ${formatDateForIndia(today.businessDate)} · Farmers can’t quote below it.`
            : `Not published for ${formatDateForIndia(today.businessDate)}. Farmers can’t submit quotes until you publish it.`}
        </CardDescription>
        {price && !editing ? (
          <CardAction>
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              <PencilSimpleIcon data-icon="inline-start" aria-hidden />
              Edit price
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>

      {price ? (
        <CardContent className="gap-1.5">
          <p className="flex flex-wrap items-baseline gap-x-1.5 font-heading tabular-nums">
            <span className="text-2xl text-muted-foreground">₹</span>
            <span className="text-5xl leading-none font-semibold tracking-tight">
              {groupRupees(formatPrice(price.basePricePerKg))}
            </span>
            <span className="text-base text-muted-foreground">/ kg</span>
          </p>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm tabular-nums">
            <span className="text-muted-foreground">
              ₹{groupRupees(formatPrice(price.basePricePerQuintal))} / quintal
            </span>
            {previous ? <ChangeSincePrevious current={price.basePricePerKg} previous={previous} /> : null}
          </p>
        </CardContent>
      ) : null}

      {showEditor ? (
        <CardContent className={price ? 'border-t pt-5' : undefined}>
          <PriceEditor
            today={today}
            previous={previous}
            onCancel={price ? () => setEditing(false) : null}
            onPublished={() => setEditing(false)}
          />
        </CardContent>
      ) : null}

      {includeHistory ? (
        <CardContent className="border-t pt-5">
          <PriceHistoryCard embedded />
        </CardContent>
      ) : null}
    </Card>
  )
}
