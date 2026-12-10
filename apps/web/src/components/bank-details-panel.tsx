import { CopyIcon, EyeIcon, EyeSlashIcon, WarningIcon } from '@phosphor-icons/react'
import { queryOptions, useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { apiRequest, getErrorMessage } from '@/lib/api'
import { formatSubmittedAt } from '@/lib/format'
import { queryKeys } from '@/lib/queries'
import { cue } from '@/lib/sound'
import { toastError, toastSuccess } from '@/lib/toast'
import { useNow } from '@/lib/use-now'

type BankDetails = {
  id: string
  label: string
  isDefault: boolean
  /** Set when the farmer has since removed it; a deal can still point at it. */
  removedAt: string | null
  accountHolderName: string
  accountNumberLast4: string
  ifsc: string
  bankName: string | null
  branchName: string | null
  upiId: string | null
  updatedAt: string
}

type BankDetailsResponse = {
  bankDetails: BankDetails
  /** The last time the farmer replaced details they had already saved. */
  lastChange: { changedAt: string; previousAccountNumberLast4: string | null } | null
}

/** A change this recent is called out, so the admin checks with the farmer before paying. */
const RECENT_CHANGE_DAYS = 30
/** A revealed number hides itself again after this long. */
const REVEAL_SECONDS = 60

function bankAccountQueryOptions(bankDetailId: string) {
  return queryOptions({
    queryKey: queryKeys.bankAccount(bankDetailId),
    queryFn: () =>
      apiRequest<BankDetailsResponse>(`/api/admin/bank-details/${encodeURIComponent(bankDetailId)}`),
  })
}

async function copy(value: string, what: string) {
  try {
    await navigator.clipboard.writeText(value)
    toastSuccess(`${what} copied`)
  } catch {
    toastError(`Couldn't copy the ${what.toLowerCase()}. Select it and copy instead.`)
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
 * One of a farmer's saved bank accounts. The full account number is fetched only
 * when the admin presses Show; the API records every reveal. It is kept in this
 * component's state (never the query cache) and hidden again after a minute.
 * `showLabel` adds the farmer's name for the account as a heading.
 */
export function BankDetailsPanel({
  bankDetailId,
  showLabel = true,
}: {
  bankDetailId: string
  showLabel?: boolean
}) {
  const detailsQuery = useQuery(bankAccountQueryOptions(bankDetailId))
  const now = useNow()
  const [revealed, setRevealed] = useState<string | null>(null)

  const reveal = useMutation({
    mutationFn: () =>
      apiRequest<{ accountNumber: string }>(
        `/api/admin/bank-details/${encodeURIComponent(bankDetailId)}/reveal`,
        { method: 'POST' },
      ),
    onSuccess: (data) => {
      cue('toggle', { emphasis: 'subtle', direction: 'forward' })
      setRevealed(data.accountNumber)
    },
  })

  useEffect(() => {
    if (!revealed) return
    const timer = setTimeout(() => setRevealed(null), REVEAL_SECONDS * 1000)
    return () => clearTimeout(timer)
  }, [revealed])

  // Never show one account's number on another account's panel.
  const [shownFor, setShownFor] = useState(bankDetailId)
  if (shownFor !== bankDetailId) {
    setShownFor(bankDetailId)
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

  const recentChange =
    lastChange &&
    now - new Date(lastChange.changedAt).getTime() < RECENT_CHANGE_DAYS * 24 * 60 * 60 * 1000

  return (
    <div className="grid gap-3">
      {showLabel ? (
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-medium">{bankDetails.label}</h3>
          {bankDetails.isDefault ? (
            <span className="text-xs tracking-wide text-muted-foreground uppercase">Default</span>
          ) : null}
        </div>
      ) : null}

      {bankDetails.removedAt ? (
        <Alert>
          <WarningIcon aria-hidden />
          <AlertDescription>
            The farmer removed this account from their app on{' '}
            {formatSubmittedAt(bankDetails.removedAt).split(' · ')[0]}. Call them to confirm it still
            works before you pay.
          </AlertDescription>
        </Alert>
      ) : null}

      {recentChange ? (
        <Alert>
          <WarningIcon aria-hidden />
          <AlertDescription>
            The farmer changed this account on {formatSubmittedAt(lastChange.changedAt).split(' · ')[0]}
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
                onClick={() => {
                  cue('toggle', { emphasis: 'subtle', direction: 'back' })
                  setRevealed(null)
                }}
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
        <Row label="Bank">
          {bankDetails.bankName ? (
            <span className="text-right">{bankDetails.bankName}</span>
          ) : (
            <span className="font-normal text-muted-foreground">Not found for this IFSC</span>
          )}
        </Row>
        <Row label="Branch">
          {bankDetails.branchName ? (
            <span className="text-right">{bankDetails.branchName}</span>
          ) : (
            <span className="font-normal text-muted-foreground">Not found for this IFSC</span>
          )}
        </Row>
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

type FarmerBankAccountsResponse = { accounts: { id: string }[] }

/** Every account a farmer has saved and not removed, default first, for the farmer page. */
export function FarmerBankAccounts({ farmerUserId }: { farmerUserId: string }) {
  const accountsQuery = useQuery({
    queryKey: queryKeys.farmerBankAccounts(farmerUserId),
    queryFn: () =>
      apiRequest<FarmerBankAccountsResponse>(
        `/api/admin/farmers/${encodeURIComponent(farmerUserId)}/bank-details`,
      ),
  })

  if (accountsQuery.isPending) {
    return <p className="py-4 text-sm text-muted-foreground">Loading bank details…</p>
  }
  if (accountsQuery.isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
          {getErrorMessage(accountsQuery.error)}
          <Button size="xs" variant="outline" onClick={() => void accountsQuery.refetch()}>
            Try again
          </Button>
        </AlertDescription>
      </Alert>
    )
  }

  const { accounts } = accountsQuery.data
  if (accounts.length === 0) {
    return (
      <div className="flex min-h-20 items-center justify-center border border-dashed px-4 text-center text-sm text-muted-foreground">
        No bank accounts yet. The farmer adds one in the app under Profile → Payment methods, or on
        their next quote.
      </div>
    )
  }

  return (
    <div className="grid gap-6">
      {accounts.map((account, index) => (
        <div key={account.id} className={index > 0 ? 'border-t pt-6' : undefined}>
          <BankDetailsPanel bankDetailId={account.id} />
        </div>
      ))}
    </div>
  )
}
