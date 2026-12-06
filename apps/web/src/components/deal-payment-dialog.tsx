import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { BankDetailsPanel } from '@/components/bank-details-panel'
import { DatePicker } from '@/components/date-picker'
import { farmerLabel } from '@/components/farmer-cell'
import { Badge } from '@/components/ui/badge'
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
import { apiRequest, getErrorMessage } from '@/lib/api'
import type { AdminDeal, DealPayment, PaymentMethod, PaymentSummary } from '@/lib/deals'
import { formatDateForIndia, formatRupees, indianDateToIso } from '@/lib/format'
import { invalidateQueries, queryKeys } from '@/lib/queries'
import { toastSuccess } from '@/lib/toast'

const METHOD_LABEL: Record<PaymentMethod, string> = { upi: 'UPI', bank_transfer: 'Bank transfer' }

type RecordResult = PaymentSummary & { dealStatus: 'open' | 'completed' }

function Totals({ deal }: { deal: AdminDeal }) {
  const items = [
    { label: 'Owed', value: deal.payableAmount },
    { label: 'Paid', value: deal.paidAmount },
    { label: 'Balance', value: deal.outstandingAmount },
  ]
  return (
    <dl className="grid grid-cols-3 gap-2 border-y py-3">
      {items.map((item) => (
        <div key={item.label} className="grid gap-0.5">
          <dt className="text-xs text-muted-foreground">{item.label}</dt>
          <dd className="font-heading text-lg tabular-nums">{item.value ? formatRupees(item.value) : '—'}</dd>
        </div>
      ))}
    </dl>
  )
}

function PaymentForm({ deal, today, onRecorded }: { deal: AdminDeal; today: string; onRecorded: () => void }) {
  const [amount, setAmount] = useState(deal.outstandingAmount?.replace(/\.00$/, '') ?? '')
  const [paidOn, setPaidOn] = useState(formatDateForIndia(today))
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: (body: { amount: string; paidOn: string; method: PaymentMethod; reference: string; note: string }) =>
      apiRequest<RecordResult>(`/api/admin/deals/${deal.id}/payments`, { method: 'POST', body }),
    onSuccess: () => invalidateQueries(queryKeys.deals, queryKeys.farmers),
  })

  async function save() {
    const value = amount.trim().replace(/,/g, '')
    if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(value) || Number(value) <= 0) {
      setError('Enter the amount in rupees, up to two decimals.')
      return
    }
    const date = indianDateToIso(paidOn.trim())
    if (!date) {
      setError('Pick the payment date.')
      return
    }
    setError(null)
    try {
      const result = await mutation.mutateAsync({ amount: value, paidOn: date, method, reference, note })
      onRecorded()
      toastSuccess(
        result.dealStatus === 'completed'
          ? `${formatRupees(value)} recorded. ${farmerLabel(deal)} is fully paid, so the deal is complete.`
          : `${formatRupees(value)} recorded. ${formatRupees(result.outstandingAmount ?? '0')} still to pay.`,
      )
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  return (
    <form
      className="grid content-start gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <div className="grid gap-2">
        <Label htmlFor="payment-amount">Amount (₹)</Label>
        <Input
          id="payment-amount"
          inputMode="decimal"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="payment-paid-on">Paid on</Label>
        <DatePicker id="payment-paid-on" placeholder="Pick the payment date" disableFuture value={paidOn} onChange={setPaidOn} />
      </div>
      <div className="grid gap-2">
        <Label>Sent by</Label>
        <div className="flex gap-1" role="group" aria-label="Payment method">
          {(['bank_transfer', 'upi'] as const).map((item) => (
            <Button
              key={item}
              type="button"
              size="sm"
              variant={method === item ? 'default' : 'outline'}
              aria-pressed={method === item}
              onClick={() => setMethod(item)}
            >
              {METHOD_LABEL[item]}
            </Button>
          ))}
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="payment-reference">
          {method === 'upi' ? 'UPI transaction ID' : 'UTR number'}{' '}
          <span className="text-muted-foreground">(optional)</span>
        </Label>
        <Input
          id="payment-reference"
          maxLength={100}
          value={reference}
          onChange={(event) => setReference(event.target.value)}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="payment-note">
          Note <span className="text-muted-foreground">(optional)</span>
        </Label>
        <Input id="payment-note" maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} />
      </div>
      {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
      <Button type="submit" disabled={mutation.isPending}>
        {mutation.isPending ? 'Saving…' : 'Record payment'}
      </Button>
    </form>
  )
}

function PaymentRow({ deal, payment, onVoided }: {
  deal: AdminDeal
  payment: DealPayment
  onVoided: (paymentId: string, reason: string, summary: PaymentSummary) => void
}) {
  const [voiding, setVoiding] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const mutation = useMutation({
    mutationFn: (body: { reason: string }) =>
      apiRequest<PaymentSummary>(`/api/admin/deals/${deal.id}/payments/${payment.id}/void`, { method: 'POST', body }),
    onSuccess: () => invalidateQueries(queryKeys.deals, queryKeys.farmers),
  })
  const voided = payment.voidedAt !== null

  async function confirmVoid() {
    if (!reason.trim()) {
      setError('Say why this payment is being voided.')
      return
    }
    setError(null)
    try {
      const summary = await mutation.mutateAsync({ reason: reason.trim() })
      onVoided(payment.id, reason.trim(), summary)
      toastSuccess(`Payment of ${formatRupees(payment.amount)} voided.`)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  return (
    <li className="grid gap-2 border-b py-2 text-sm last:border-b-0">
      <div className="flex items-center justify-between gap-3">
        <div className={voided ? 'text-muted-foreground line-through' : undefined}>
          <span className="font-medium tabular-nums">{formatRupees(payment.amount)}</span>
          <span className="text-muted-foreground tabular-nums">
            {' '}· {formatDateForIndia(payment.paidOn)} · {METHOD_LABEL[payment.method]}
            {payment.reference ? ` · ${payment.reference}` : ''}
          </span>
        </div>
        {voided ? (
          <Badge variant="secondary">Voided</Badge>
        ) : voiding ? null : (
          <Button size="xs" variant="ghost" onClick={() => setVoiding(true)}>
            Void
          </Button>
        )}
      </div>
      {payment.note ? <p className="text-xs text-muted-foreground">{payment.note}</p> : null}
      {voided && payment.voidReason ? (
        <p className="text-xs text-muted-foreground">Voided: {payment.voidReason}</p>
      ) : null}
      {voiding && !voided ? (
        <div className="grid gap-2">
          <Input
            aria-label="Why is this payment being voided?"
            placeholder="Why? e.g. entered twice"
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          {error ? <p className="text-xs text-destructive" role="alert">{error}</p> : null}
          <div className="flex justify-end gap-1">
            <Button size="xs" variant="outline" onClick={() => setVoiding(false)}>
              Keep it
            </Button>
            <Button size="xs" variant="destructive" disabled={mutation.isPending} onClick={() => void confirmVoid()}>
              {mutation.isPending ? 'Voiding…' : 'Void payment'}
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  )
}

/**
 * Paying a farmer for an inspected deal: their bank details to copy into your bank or UPI app,
 * a form to record what you sent, and every payment so far. A fully paid deal shows the history only.
 */
export function DealPaymentDialog({
  deal: initialDeal,
  today,
  onClose,
}: {
  deal: AdminDeal | null
  today: string
  onClose: () => void
}) {
  // A local copy, updated after a void, because a voided deal can move out of the list on screen.
  const [deal, setDeal] = useState(initialDeal)
  const [shownFor, setShownFor] = useState(initialDeal)
  if (shownFor !== initialDeal) {
    setShownFor(initialDeal)
    setDeal(initialDeal)
  }

  function markVoided(paymentId: string, reason: string, summary: PaymentSummary) {
    setDeal((current) =>
      current && {
        ...current,
        ...summary,
        status: 'open',
        payments: current.payments.map((payment) =>
          payment.id === paymentId ? { ...payment, voidedAt: new Date().toISOString(), voidReason: reason } : payment,
        ),
      },
    )
  }

  const canPay = deal?.status === 'open' && deal.outstandingAmount !== null && deal.outstandingAmount !== '0.00'

  return (
    <Dialog open={initialDeal !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        {deal ? (
          <div className="grid gap-4">
            <DialogHeader>
              <DialogTitle>{canPay ? `Pay ${farmerLabel(deal)}` : `Payments to ${farmerLabel(deal)}`}</DialogTitle>
              <DialogDescription className="tabular-nums">
                {deal.acceptedWeightQuintals} qtl accepted at ₹{deal.offeredPricePerKg} / kg
                {deal.collectedOn ? `, collected ${formatDateForIndia(deal.collectedOn)}` : ''}.
                {canPay ? ' Send the money from your bank or UPI app, then record it here.' : ''}
              </DialogDescription>
            </DialogHeader>

            <Totals deal={deal} />

            {canPay ? (
              <div className="grid gap-6 md:grid-cols-2">
                {deal.bankDetailId ? (
                  <div className="grid gap-2">
                    <p className="text-xs tracking-wide text-muted-foreground uppercase">
                      Pay into the account the farmer chose
                    </p>
                    <BankDetailsPanel bankDetailId={deal.bankDetailId} />
                  </div>
                ) : (
                  <div className="flex min-h-20 items-center justify-center border border-dashed px-4 text-center text-sm text-muted-foreground">
                    No bank account on this deal yet. Ask the farmer to choose one on the deal screen in
                    the app, under Paid into.
                  </div>
                )}
                <PaymentForm key={deal.id + deal.paidAmount} deal={deal} today={today} onRecorded={onClose} />
              </div>
            ) : null}

            <div className="grid gap-1">
              <h3 className="text-sm font-medium">Payments</h3>
              {deal.payments.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing paid yet.</p>
              ) : (
                <ul>
                  {deal.payments.map((payment) => (
                    <PaymentRow key={payment.id} deal={deal} payment={payment} onVoided={markVoided} />
                  ))}
                </ul>
              )}
            </div>

            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" />}>Close</DialogClose>
            </DialogFooter>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
