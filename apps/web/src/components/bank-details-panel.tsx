import { CopyIcon, EyeIcon, EyeSlashIcon, WarningIcon } from '@phosphor-icons/react'
import { queryOptions, useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { apiRequest, getErrorMessage } from '@/lib/api'
import { formatSubmittedAt } from '@/lib/format'
import { queryKeys } from '@/lib/queries'
import { toastSuccess } from '@/lib/toast'
import { useNow } from '@/lib/use-now'

type BankDetails = {
  accountHolderName: string
  accountNumberLast4: string
  ifsc: string
  bankName: string | null
  branchName: string | null
  upiId: string | null
  updatedAt: string
}

type BankDetailsResponse = {
  bankDetails: BankDetails | null
  /** The last time the farmer replaced details they had already saved. */
  lastChange: { changedAt: string; previousAccountNumberLast4: string | null } | null
}

/** A change this recent is called out, so the admin checks with the farmer before paying. */
const RECENT_CHANGE_DAYS = 30
/** A revealed number hides itself again after this long. */
const REVEAL_SECONDS = 60

function bankDetailsQueryOptions(farmerUserId: string) {
  return queryOptions({
    queryKey: queryKeys.farmerBankDetails(farmerUserId),
    queryFn: () =>
      apiRequest<BankDetailsResponse>(
        `/api/admin/farmers/${encodeURIComponent(farmerUserId)}/bank-details`,
      ),
  })
}

async function copy(value: string, what: string) {
  try {
    await navigator.clipboard.writeText(value)
    toastSuccess(`${what} copied`)
  } catch {
    toastSuccess(`Couldn't copy the ${what.toLowerCase()}. Select it and copy instead.`)
  }
}

function CopyButton({ value, what }: { value: string; what: string }) {
  return (
    <Button
      size="icon-xs"
      variant="ghost"
      aria-label={`Copy ${what.toLowerCase()}`}
      title={`Copy ${what.toLowerCase()}`}
      onClick={() => void copy(value, what)}
    >
      <CopyIcon aria-hidden />
    </Button>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-4 border-b py-1.5 text-sm last:border-b-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="flex items-center gap-1 text-right font-medium tabular-nums">{children}</dd>
    </div>
  )
}

/**
 * A farmer's payout details. The full account number is fetched only when the
 * admin presses Show; the API records every reveal. It is kept in this
 * component's state (never the query cache) and hidden again after a minute.
 */
export function BankDetailsPanel({ farmerUserId }: { farmerUserId: string }) {
  const detailsQuery = useQuery(bankDetailsQueryOptions(farmerUserId))
  const now = useNow()
  const [revealed, setRevealed] = useState<string | null>(null)

  const reveal = useMutation({
    mutationFn: () =>
      apiRequest<{ accountNumber: string }>(
        `/api/admin/farmers/${encodeURIComponent(farmerUserId)}/bank-details/reveal`,
        { method: 'POST' },
      ),
    onSuccess: (data) => setRevealed(data.accountNumber),
  })

  useEffect(() => {
    if (!revealed) return
    const timer = setTimeout(() => setRevealed(null), REVEAL_SECONDS * 1000)
    return () => clearTimeout(timer)
  }, [revealed])

  // Never show one farmer's number on another farmer's panel.
  const [shownFor, setShownFor] = useState(farmerUserId)
  if (shownFor !== farmerUserId) {
    setShownFor(farmerUserId)
    setRevealed(null)
  }

  if (detailsQuery.isPending) {
    return <p className="py-4 text-sm text-muted-foreground">Loading bank details…</p>
  }
  if (detailsQuery.isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
          {getErrorMessage(detailsQuery.error)}
          <Button size="xs" variant="outline" onClick={() => void detailsQuery.refetch()}>
            Try again
          </Button>
        </AlertDescription>
      </Alert>
    )
  }

  const { bankDetails, lastChange } = detailsQuery.data
  if (!bankDetails) {
    return (
      <div className="flex min-h-20 items-center justify-center border border-dashed px-4 text-center text-sm text-muted-foreground">
        No bank details yet. The farmer adds them in the app under Profile → Payment methods.
      </div>
    )
  }

  const recentChange =
    lastChange &&
    now - new Date(lastChange.changedAt).getTime() < RECENT_CHANGE_DAYS * 24 * 60 * 60 * 1000

  return (
    <div className="grid gap-3">
      {recentChange ? (
        <Alert>
          <WarningIcon aria-hidden />
          <AlertDescription>
            The farmer changed their bank details on {formatSubmittedAt(lastChange.changedAt).split(' · ')[0]}
            {lastChange.previousAccountNumberLast4 &&
            lastChange.previousAccountNumberLast4 !== bankDetails.accountNumberLast4
              ? ` (the old account ended in ${lastChange.previousAccountNumberLast4})`
              : ''}
            . Call them to confirm before you pay.
          </AlertDescription>
        </Alert>
      ) : null}

      <dl>
        <Row label="Account holder">
          <span className="text-right">{bankDetails.accountHolderName}</span>
          <CopyButton value={bankDetails.accountHolderName} what="Name" />
        </Row>
        <Row label="Account number">
          {revealed ? (
            <>
              <span className="font-mono select-all">{revealed}</span>
              <CopyButton value={revealed} what="Account number" />
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label="Hide account number"
                title="Hide account number"
                onClick={() => setRevealed(null)}
              >
                <EyeSlashIcon aria-hidden />
              </Button>
            </>
          ) : (
            <>
              <span className="font-mono">XXXX {bankDetails.accountNumberLast4}</span>
              <Button
                size="xs"
                variant="outline"
                disabled={reveal.isPending}
                onClick={() => reveal.mutate()}
              >
                <EyeIcon aria-hidden />
                {reveal.isPending ? 'Showing…' : 'Show'}
              </Button>
            </>
          )}
        </Row>
        <Row label="IFSC">
          <span className="font-mono">{bankDetails.ifsc}</span>
          <CopyButton value={bankDetails.ifsc} what="IFSC" />
        </Row>
        {bankDetails.bankName || bankDetails.branchName ? (
          <Row label="Bank">
            <span className="text-right">
              {[bankDetails.bankName, bankDetails.branchName].filter(Boolean).join(', ')}
            </span>
          </Row>
        ) : null}
        <Row label="UPI ID">
          {bankDetails.upiId ? (
            <>
              <span>{bankDetails.upiId}</span>
              <CopyButton value={bankDetails.upiId} what="UPI ID" />
            </>
          ) : (
            <span className="font-normal text-muted-foreground">Not added</span>
          )}
        </Row>
      </dl>

      {reveal.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {getErrorMessage(reveal.error)}
        </p>
      ) : null}

      <p className="text-xs text-muted-foreground">
        Every time the full number is shown, it is recorded. It hides again after a minute. Last
        updated by the farmer {formatSubmittedAt(bankDetails.updatedAt)}.
      </p>
    </div>
  )
}
