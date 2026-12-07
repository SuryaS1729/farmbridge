import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { farmerLabel } from '@/components/farmer-cell'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { apiRequest, getErrorMessage } from '@/lib/api'
import type { AdminDeal } from '@/lib/deals'
import { convertWeightInput, formatPrice, formatRupees, payableFor, weightToKg } from '@/lib/format'
import { invalidateQueries, queryKeys } from '@/lib/queries'
import { toastSuccess } from '@/lib/toast'

type Unit = 'quintal' | 'kg'

/** The saved weight in the unit it fits, falling back to kg when quintals would lose precision. */
function startingWeight(quintals: string | null, kg: string | null): { quantity: string; unit: Unit } {
  if (quintals && /^\d+(?:\.\d{1,2})?$/.test(quintals)) return { quantity: quintals, unit: 'quintal' }
  return { quantity: kg ? formatPrice(kg) : '', unit: 'kg' }
}

function InspectionForm({ deal, onDone }: { deal: AdminDeal; onDone: () => void }) {
  // Starts from the collected weight: most lots are accepted whole.
  const initial = deal.acceptedWeightKg
    ? startingWeight(deal.acceptedWeightQuintals, deal.acceptedWeightKg)
    : startingWeight(deal.collectedWeightQuintals, deal.collectedWeightKg)
  const [quantity, setQuantity] = useState(initial.quantity)
  const [unit, setUnit] = useState<Unit>(initial.unit)
  const [notes, setNotes] = useState(deal.inspectionNotes ?? '')
  const [error, setError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: (body: { quantity: string; quantityUnit: Unit; notes: string }) =>
      apiRequest<{ payableAmount: string }>(`/api/admin/deals/${deal.id}/inspection`, { method: 'POST', body }),
    onSuccess: () => invalidateQueries(queryKeys.deals, queryKeys.farmers),
  })

  const acceptedKg = weightToKg(quantity, unit)
  const collectedKg = deal.collectedWeightKg ?? '0'
  const tooMuch = acceptedKg !== null && Number(acceptedKg) > Number(collectedKg)
  const rejectedKg = acceptedKg !== null && !tooMuch ? Number(collectedKg) - Number(acceptedKg) : 0
  const payable = acceptedKg && !tooMuch ? payableFor(acceptedKg, deal.offeredPricePerKg) : null

  async function save() {
    if (!acceptedKg || Number(acceptedKg) <= 0) {
      setError(unit === 'kg' ? 'Enter the accepted weight in kg, up to three decimals.' : 'Enter the accepted weight in quintals, up to two decimals.')
      return
    }
    if (tooMuch) {
      setError(`The accepted weight can't be more than the ${deal.collectedWeightQuintals} quintals collected.`)
      return
    }
    setError(null)
    try {
      const result = await mutation.mutateAsync({ quantity: quantity.trim(), quantityUnit: unit, notes })
      onDone()
      toastSuccess(`Inspection saved. ${formatRupees(result.payableAmount)} is owed to ${farmerLabel(deal)}.`)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <DialogHeader>
        <DialogTitle>{deal.acceptedWeightKg ? 'Edit inspection' : 'Inspect collection'}</DialogTitle>
        <DialogDescription>
          Record how much of the cocoa from {farmerLabel(deal)} passed inspection. The farmer is paid for the
          accepted weight at the agreed price.
        </DialogDescription>
      </DialogHeader>
      <p className="bg-muted px-3 py-2 text-sm tabular-nums">
        <strong>Collected:</strong> {deal.collectedWeightQuintals} quintals at ₹{deal.offeredPricePerKg} / kg
      </p>
      <div className="grid gap-2">
        <Label htmlFor="accepted-weight">
          Accepted weight <span className="text-muted-foreground">({unit === 'quintal' ? 'quintals' : 'kg'})</span>
        </Label>
        <div className="flex gap-1" role="group" aria-label="Weight unit">
          {(['quintal', 'kg'] as const).map((item) => (
            <Button
              key={item}
              type="button"
              size="sm"
              variant={unit === item ? 'default' : 'outline'}
              aria-pressed={unit === item}
              onClick={() => {
                setQuantity((current) => convertWeightInput(current, unit, item))
                setUnit(item)
              }}
            >
              {item === 'quintal' ? 'Quintals' : 'Kg'}
            </Button>
          ))}
        </div>
        <Input
          id="accepted-weight"
          inputMode="decimal"
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
        />
        {rejectedKg > 0 ? (
          <p className="text-xs text-muted-foreground tabular-nums">
            {formatPrice(rejectedKg.toFixed(3))} kg not accepted. Say why in the notes; the farmer sees them.
          </p>
        ) : null}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="inspection-notes">
          Notes <span className="text-muted-foreground">(optional)</span>
        </Label>
        <Textarea
          id="inspection-notes"
          maxLength={1000}
          placeholder="e.g. 20 kg rejected for high moisture"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
      </div>
      <div className="flex items-baseline justify-between border-t pt-3">
        <span className="text-sm text-muted-foreground">Amount owed</span>
        <span className="font-heading text-xl tabular-nums">{payable ? formatRupees(payable) : '—'}</span>
      </div>
      {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? 'Saving…' : 'Save inspection'}
        </Button>
      </DialogFooter>
    </form>
  )
}

/** Records the accepted weight and notes for a collected deal. Keyed per deal, so each opens fresh. */
export function InspectionDialog({ deal, onClose }: { deal: AdminDeal | null; onClose: () => void }) {
  return (
    <Dialog open={deal !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="sm:max-w-md">
        {deal ? <InspectionForm key={deal.id} deal={deal} onDone={onClose} /> : null}
      </DialogContent>
    </Dialog>
  )
}
