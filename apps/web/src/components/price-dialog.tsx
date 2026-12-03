import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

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
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '@/components/ui/input-group'
import { Label } from '@/components/ui/label'
import { apiRequest, getErrorMessage } from '@/lib/api'
import { formatDateForIndia, formatPrice } from '@/lib/format'
import type { DailyPrice, TodayPrice } from '@/lib/price'
import { invalidateQueries, queryKeys } from '@/lib/queries'
import { toastSuccess } from '@/lib/toast'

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

function PriceForm({ today, onPublished }: { today: TodayPrice; onPublished: () => void }) {
  // Filled in once when the dialog opens, so background refreshes never overwrite what's being typed.
  const [priceInput, setPriceInput] = useState(() => priceInputFor(today, 'kg'))
  const [priceUnit, setPriceUnit] = useState<PriceUnit>('kg')
  const [error, setError] = useState<string | null>(null)
  const [confirmingPrice, setConfirmingPrice] = useState<PriceConfirmation | null>(null)
  const [priceConfirmError, setPriceConfirmError] = useState<string | null>(null)

  const publishMutation = useMutation({
    mutationFn: (body: { priceUnit: PriceUnit; basePrice: string }) =>
      apiRequest('/api/admin/prices/today', { method: 'POST', body }),
    // A new price can flag pending quotes for revision, so offers and farmer histories change too.
    onSuccess: () => invalidateQueries(queryKeys.todayPrice, queryKeys.offers, queryKeys.farmers),
  })

  // Submitting the form only opens the confirm dialog; the price is sent from there.
  function reviewPrice(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    const basePrice = priceInput.trim()
    if (!pricePatterns[priceUnit].test(basePrice)) {
      setError(
        priceUnit === 'kg'
          ? 'Enter a kg price with up to four decimal places.'
          : 'Enter a quintal price with up to two decimal places.',
      )
      return
    }
    if (paisePerQuintal(basePrice, priceUnit) === 0n) {
      setError('Enter a base price above ₹0.')
      return
    }

    setPriceConfirmError(null)
    setConfirmingPrice(buildPriceConfirmation(basePrice, priceUnit, today.price))
  }

  async function publishPrice(confirmation: PriceConfirmation) {
    setPriceConfirmError(null)
    try {
      await publishMutation.mutateAsync({ priceUnit: confirmation.priceUnit, basePrice: confirmation.basePrice })
      toastSuccess('Today’s Cocoa price is published.')
      onPublished()
    } catch (requestError) {
      setPriceConfirmError(getErrorMessage(requestError))
    }
  }

  return (
    <>
      <form className="grid gap-4" onSubmit={reviewPrice}>
        <DialogHeader>
          <DialogTitle>{today.price ? 'Edit today’s Cocoa price' : 'Publish today’s Cocoa price'}</DialogTitle>
          <DialogDescription>
            Farmers see this per kg and can’t quote below it. 1 quintal = 100 kg.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor="price">Base price</Label>
          <div className="flex gap-1" role="group" aria-label="Price unit">
            {(['kg', 'quintal'] as const).map((unit) => (
              <Button
                key={unit}
                type="button"
                size="sm"
                variant={priceUnit === unit ? 'default' : 'outline'}
                aria-pressed={priceUnit === unit}
                onClick={() => {
                  setPriceInput((current) => convertPriceInput(current, priceUnit, unit))
                  setPriceUnit(unit)
                }}
              >
                {unit === 'quintal' ? 'Per quintal' : 'Per kg'}
              </Button>
            ))}
          </div>
          <InputGroup>
            <InputGroupAddon>
              <InputGroupText>₹</InputGroupText>
            </InputGroupAddon>
            <InputGroupInput
              id="price"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              autoFocus
              placeholder={priceUnit === 'kg' ? 'e.g. 250.00' : 'e.g. 25000.00'}
              value={priceInput}
              onChange={(event) => setPriceInput(event.target.value)}
              aria-describedby="price-help"
            />
            <InputGroupAddon align="inline-end">
              <InputGroupText>per {priceUnit === 'kg' ? 'kg' : 'quintal'}</InputGroupText>
            </InputGroupAddon>
          </InputGroup>
          <p id="price-help" className="text-xs text-muted-foreground">
            {priceUnit === 'kg' ? 'Up to four decimal places.' : 'Up to two decimal places.'}
          </p>
        </div>
        {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
          <Button type="submit">Review price</Button>
        </DialogFooter>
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

type PriceDialogProps = {
  today: TodayPrice
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** Enter today's price, then confirm it. Nothing is sent until the confirm step. */
export function PriceDialog({ today, open, onOpenChange }: PriceDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <PriceForm today={today} onPublished={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}
