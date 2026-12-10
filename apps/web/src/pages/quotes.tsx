import { ArrowDownIcon, ArrowUpIcon, CaretDownIcon, CaretUpDownIcon, DownloadSimpleIcon } from '@phosphor-icons/react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useState } from 'react'

import { DatePicker } from '@/components/date-picker'
import { FarmerCell, farmerLabel } from '@/components/farmer-cell'
import { QuoteReviewPanel } from '@/components/quote-review-panel'
import { RefreshStatus } from '@/components/refresh-status'
import { SearchBox } from '@/components/search-box'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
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
import { getErrorMessage } from '@/lib/api'
import {
  downloadCsv,
  formatDateForIndia,
  formatExpiry,
  formatPrice,
  formatSubmittedAt,
  indianDateToIso,
} from '@/lib/format'
import { toastSuccess } from '@/lib/toast'
import {
  offerFilterKeys,
  offerQueueQueryOptions,
  type OfferFilterKey,
  type OfferSort,
  type OfferStatusFilter,
  type QuotesSearch,
} from '@/lib/offers'
import { useNow } from '@/lib/use-now'
import { StatusBadge } from '@/pages/farmer-detail'

const tabs: ReadonlyArray<{ status: OfferStatusFilter; label: string }> = [
  { status: 'pending', label: 'Pending review' },
  { status: 'invalid_needs_revision', label: 'Needs revision' },
  { status: 'open', label: 'All open' },
]

// Each pair renders as a "minimum / maximum" row in the filter panel.
const filterFields: Record<OfferFilterKey, { label: string; date?: boolean }> = {
  minOfferedPricePerKg: { label: 'Minimum offer price · ₹/kg' },
  maxOfferedPricePerKg: { label: 'Maximum offer price · ₹/kg' },
  minQuantityQuintals: { label: 'Minimum quantity · quintals' },
  maxQuantityQuintals: { label: 'Maximum quantity · quintals' },
  minMoisturePercent: { label: 'Minimum moisture · %' },
  maxMoisturePercent: { label: 'Maximum moisture · %' },
  minBeanCountPer100g: { label: 'Minimum bean count · per 100 g' },
  maxBeanCountPer100g: { label: 'Maximum bean count · per 100 g' },
  readyFrom: { label: 'Ready on or after', date: true },
  readyTo: { label: 'Ready on or before', date: true },
}

type FilterValues = Partial<Record<OfferFilterKey, string>>

const noFilters: FilterValues = Object.fromEntries(offerFilterKeys.map((key) => [key, undefined]))

/** Dates are DD-MM-YYYY in the form and ISO in the URL. */
function AdvancedFilters({ applied, onApply }: { applied: FilterValues; onApply: (filters: FilterValues) => void }) {
  const [values, setValues] = useState<FilterValues>(() => ({
    ...applied,
    readyFrom: applied.readyFrom && formatDateForIndia(applied.readyFrom),
    readyTo: applied.readyTo && formatDateForIndia(applied.readyTo),
  }))
  const [filterError, setFilterError] = useState<string | null>(null)

  function apply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = { ...noFilters }
    for (const key of offerFilterKeys) {
      const value = values[key]?.trim()
      if (!value) continue
      if (filterFields[key].date) {
        const iso = indianDateToIso(value)
        if (!iso) {
          setFilterError(`Enter a valid date for "${filterFields[key].label}" (DD-MM-YYYY).`)
          return
        }
        next[key] = iso
      } else {
        if (!/^\d+(?:\.\d{1,5})?$/.test(value)) {
          setFilterError(`Enter a valid number for "${filterFields[key].label}".`)
          return
        }
        next[key] = value
      }
    }
    setFilterError(null)
    onApply(next)
  }

  return (
    <form className="grid gap-4 border-t p-3" onSubmit={apply}>
      {filterError ? (
        <p className="text-xs text-destructive" role="alert">
          {filterError}
        </p>
      ) : null}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {offerFilterKeys.map((key) => {
          const field = filterFields[key]
          const setValue = (value: string) => setValues((current) => ({ ...current, [key]: value }))
          return (
            <div key={key} className="grid gap-1.5">
              <Label htmlFor={`filter-${key}`} className="text-muted-foreground">
                {field.label}
              </Label>
              {field.date ? (
                <DatePicker
                  id={`filter-${key}`}
                  placeholder="Any date"
                  value={values[key] ?? ''}
                  onChange={setValue}
                />
              ) : (
                <Input
                  id={`filter-${key}`}
                  inputMode="decimal"
                  value={values[key] ?? ''}
                  onChange={(event) => setValue(event.target.value)}
                />
              )}
            </div>
          )
        })}
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm">Apply filters</Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            setValues({})
            onApply(noFilters)
          }}
        >
          Clear
        </Button>
      </div>
    </form>
  )
}

type SortableHeadProps = {
  column: OfferSort
  label: string
  sort: OfferSort
  order: 'asc' | 'desc'
  onSort: (column: OfferSort) => void
  className?: string
}

function SortableHead({ column, label, sort, order, onSort, className }: SortableHeadProps) {
  const active = sort === column
  const Icon = !active ? CaretUpDownIcon : order === 'asc' ? ArrowUpIcon : ArrowDownIcon
  return (
    <TableHead className={className} aria-sort={active ? (order === 'asc' ? 'ascending' : 'descending') : undefined}>
      <Button variant="ghost" size="sm" className="-mx-2.5" onClick={() => onSort(column)}>
        {label}
        <Icon className={active ? undefined : 'text-muted-foreground'} aria-hidden />
      </Button>
    </TableHead>
  )
}

export function QuotesPage() {
  const now = useNow()
  const search = useSearch({ from: '/quotes' })
  const navigate = useNavigate({ from: '/quotes' })
  const status = search.status ?? 'pending'
  const sort = search.sort ?? 'submitted'
  const order = search.order ?? 'desc'

  const applied: FilterValues = Object.fromEntries(
    offerFilterKeys.filter((key) => search[key]).map((key) => [key, search[key]]),
  )
  const activeFilterCount = Object.keys(applied).length
  const [filtersOpen, setFiltersOpen] = useState(activeFilterCount > 0)

  const offersQuery = useQuery({
    ...offerQueueQueryOptions(search),
    // Keep the current table on screen while a new tab or search loads, instead of flashing a spinner.
    placeholderData: keepPreviousData,
  })
  const queue = offersQuery.data
  const offers = queue?.offers ?? []
  const loading = offersQuery.isPending || (offersQuery.isError && offersQuery.isFetching)

  // Replaces the history entry, so Back leaves the page instead of undoing each filter.
  function updateSearch(patch: Partial<QuotesSearch>) {
    void navigate({
      to: '/quotes',
      search: (current) => ({ ...current, ...patch }),
      replace: true,
      resetScroll: false,
    })
  }

  function sortBy(column: OfferSort) {
    const nextOrder =
      column === sort ? (order === 'asc' ? 'desc' : 'asc') : column === 'submitted' ? 'desc' : 'asc'
    updateSearch({ sort: column, order: nextOrder })
  }

  const sortProps = { sort, order, onSort: sortBy }

  return (
    <section className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="font-heading text-2xl">Quotes</h1>
          <p className="text-sm text-muted-foreground">Open a quote to see the details and accept or reject it.</p>
        </div>
        <RefreshStatus
          label="Refresh quotes"
          updatedAt={offersQuery.dataUpdatedAt}
          refreshing={offersQuery.isFetching}
          onRefresh={() => void offersQuery.refetch()}
        />
      </div>

      <Card>
        <CardContent className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1" role="group" aria-label="Show quotes" data-cuelume-emphasis="subtle">
              {tabs.map((tab) => {
                const count = !queue
                  ? null
                  : tab.status === 'open'
                    ? queue.counts.pending + queue.counts.invalid_needs_revision
                    : queue.counts[tab.status]
                return (
                  <Button
                    key={tab.status}
                    size="sm"
                    variant={status === tab.status ? 'secondary' : 'ghost'}
                    aria-pressed={status === tab.status}
                    data-cuelume-select=""
                    onClick={() => updateSearch({ status: tab.status === 'pending' ? undefined : tab.status })}
                  >
                    {tab.label}
                    {count === null ? null : <span className="text-muted-foreground tabular-nums">{count}</span>}
                  </Button>
                )
              })}
            </div>
            <SearchBox
              label="Search quotes by farmer"
              value={search.q ?? ''}
              onSearch={(q) => updateSearch({ q: q || undefined })}
            />
          </div>

          <Collapsible className="border" open={filtersOpen} onOpenChange={setFiltersOpen}>
            <CollapsibleTrigger className="flex w-full items-center justify-between px-3 py-2 text-left text-sm font-medium hover:bg-muted">
              <span>
                Advanced filters
                {activeFilterCount > 0 ? (
                  <Badge variant="secondary" className="ml-2">{activeFilterCount} active</Badge>
                ) : null}
              </span>
              <CaretDownIcon className="size-4 transition-transform in-data-[panel-open]:rotate-180" aria-hidden />
            </CollapsibleTrigger>
            <CollapsibleContent>
              {/* Keyed so the form refills when the filters in the URL change. */}
              <AdvancedFilters key={JSON.stringify(applied)} applied={applied} onApply={updateSearch} />
            </CollapsibleContent>
          </Collapsible>

          {loading ? (
            <div className="flex min-h-32 items-center justify-center border border-dashed text-sm text-muted-foreground">
              Loading submitted quotes…
            </div>
          ) : offersQuery.isError ? (
            <div className="flex min-h-32 items-center justify-center gap-3 border border-dashed text-sm text-destructive" role="alert">
              <span>{getErrorMessage(offersQuery.error)}</span>
              <Button size="xs" variant="outline" onClick={() => void offersQuery.refetch()}>
                Retry
              </Button>
            </div>
          ) : offers.length === 0 ? (
            <div className="flex min-h-32 items-center justify-center gap-3 border border-dashed text-sm text-muted-foreground">
              {search.q || activeFilterCount > 0 ? (
                <>
                  No quotes match.
                  <Button size="xs" variant="outline" onClick={() => updateSearch({ ...noFilters, q: undefined })}>
                    Clear search and filters
                  </Button>
                </>
              ) : status === 'pending' ? (
                'All caught up. No quotes are waiting for review.'
              ) : (
                'No quotes here right now.'
              )}
            </div>
          ) : (
            <>
              <Table
                aria-busy={offersQuery.isPlaceholderData}
                className={offersQuery.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}
              >
                <TableHeader>
                  <TableRow>
                    <TableHead>Farmer</TableHead>
                    <SortableHead column="price" label="Offer / kg" className="text-right" {...sortProps} />
                    <SortableHead column="quantity" label="Quantity" className="text-right" {...sortProps} />
                    <SortableHead column="ready" label="Ready date" {...sortProps} />
                    <SortableHead column="submitted" label="Submitted" {...sortProps} />
                    {status === 'open' ? <TableHead>Status</TableHead> : null}
                    <TableHead>
                      <span className="sr-only">Review</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {offers.map((offer) => {
                    const expiry = formatExpiry(offer.expiresAt, now)
                    return (
                      <TableRow
                        key={offer.id}
                        className="cursor-pointer"
                        // A shortcut for the Review button, which keyboard and screen reader users have.
                        onClick={(event) => {
                          if ((event.target as Element).closest('a, button')) return
                          updateSearch({ quote: offer.id })
                        }}
                      >
                        <TableCell>
                          <FarmerCell farmer={offer} compact />
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          <span className="font-medium">₹{offer.offeredPricePerKg}</span>
                          <span className="block text-xs text-muted-foreground">
                            Base ₹{formatPrice(offer.basePricePerKg)}
                          </span>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{offer.quantityQuintals} qtl</TableCell>
                        <TableCell className="tabular-nums">{formatDateForIndia(offer.readyOn)}</TableCell>
                        <TableCell className="tabular-nums">
                          {formatSubmittedAt(offer.submittedAt)}
                          <span className={`block text-xs ${expiry.urgent ? 'font-medium text-destructive' : 'text-muted-foreground'}`}>
                            {expiry.label}
                          </span>
                        </TableCell>
                        {status === 'open' ? (
                          <TableCell>
                            <StatusBadge status={offer.status} />
                          </TableCell>
                        ) : null}
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            aria-label={`Review quote from ${farmerLabel(offer)}`}
                            onClick={() => updateSearch({ quote: offer.id })}
                          >
                            Review
                          </Button>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
              {queue ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-muted-foreground tabular-nums">
                    Showing {queue.offset + 1}–{queue.offset + offers.length} of {queue.total}
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={offers.length === 0}
                      onClick={() => {
                        downloadCsv(
                          `farmbridge-quotes-${status}.csv`,
                          [
                            'Quote ID',
                            'Farmer',
                            'Phone',
                            'Village',
                            'Mandal',
                            'Offer (INR/kg)',
                            'Base (INR/kg)',
                            'Quantity (quintals)',
                            'Moisture (%)',
                            'Bean Count (/100g)',
                            'Ready On',
                            'Status',
                            'Submitted At',
                          ],
                          offers.map((offer) => [
                            offer.id,
                            farmerLabel(offer),
                            offer.farmerPhoneNumber ?? '',
                            offer.farmerVillage ?? '',
                            offer.farmerMandal ?? '',
                            offer.offeredPricePerKg,
                            offer.basePricePerKg,
                            offer.quantityQuintals,
                            offer.moisturePercent,
                            offer.beanCountPer100g,
                            formatDateForIndia(offer.readyOn),
                            offer.status,
                            formatSubmittedAt(offer.submittedAt),
                          ]),
                        )
                        toastSuccess(`Exported ${offers.length} quotes to CSV.`)
                      }}
                    >
                      <DownloadSimpleIcon data-icon="inline-start" aria-hidden />
                      Export CSV
                    </Button>
                    {queue.offset > 0 || queue.hasMore ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={queue.offset === 0}
                          onClick={() =>
                            updateSearch({ offset: Math.max(0, queue.offset - queue.limit) || undefined })
                          }
                        >
                          Previous
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!queue.hasMore}
                          onClick={() => updateSearch({ offset: queue.offset + queue.limit })}
                        >
                          Next
                        </Button>
                      </>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      <QuoteReviewPanel
        quoteId={search.quote}
        offers={offers}
        loading={loading || offersQuery.isPlaceholderData}
        onSelect={(quote) => updateSearch({ quote })}
      />
    </section>
  )
}
