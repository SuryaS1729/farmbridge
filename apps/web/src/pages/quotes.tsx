import {
  ArrowDownIcon,
  ArrowUpIcon,
  CaretUpDownIcon,
  DownloadSimpleIcon,
  SlidersHorizontalIcon,
  XIcon,
} from '@phosphor-icons/react'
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
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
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
  formatRupees,
  formatSubmittedAt,
  indianDateToIso,
  payableFor,
} from '@/lib/format'
import {
  offerFilterKeys,
  offerQueueQueryOptions,
  type OfferFilterKey,
  type OfferSort,
  type OfferStatusFilter,
  type QuotesSearch,
} from '@/lib/offers'
import { toastSuccess } from '@/lib/toast'
import { useNow } from '@/lib/use-now'
import { cn } from '@/lib/utils'
import { StatusBadge } from '@/pages/farmer-detail'

const tabs: ReadonlyArray<{ status: OfferStatusFilter; label: string }> = [
  { status: 'pending', label: 'Pending review' },
  { status: 'invalid_needs_revision', label: 'Needs revision' },
  { status: 'open', label: 'All open' },
]

/** Cocoa moisture above 7.5% is flagged during procurement review. */
const HIGH_MOISTURE_THRESHOLD = 7.5

type FilterValues = Partial<Record<OfferFilterKey, string>>

const noFilters: FilterValues = Object.fromEntries(offerFilterKeys.map((key) => [key, undefined]))

type RangeGroup = {
  id: string
  label: string
  minKey: OfferFilterKey
  maxKey: OfferFilterKey
  minPlaceholder: string
  maxPlaceholder: string
  date?: boolean
  formatChip: (min?: string, max?: string) => string
}

const FILTER_GROUPS: ReadonlyArray<RangeGroup> = [
  {
    id: 'price',
    label: 'Offer price (₹/kg)',
    minKey: 'minOfferedPricePerKg',
    maxKey: 'maxOfferedPricePerKg',
    minPlaceholder: 'Min',
    maxPlaceholder: 'Max',
    formatChip: (min, max) =>
      min && max ? `Price ₹${min}–₹${max}` : min ? `Price ≥ ₹${min}` : `Price ≤ ₹${max}`,
  },
  {
    id: 'quantity',
    label: 'Quantity (quintals)',
    minKey: 'minQuantityQuintals',
    maxKey: 'maxQuantityQuintals',
    minPlaceholder: 'Min',
    maxPlaceholder: 'Max',
    formatChip: (min, max) =>
      min && max ? `Qty ${min}–${max} qtl` : min ? `Qty ≥ ${min} qtl` : `Qty ≤ ${max} qtl`,
  },
  {
    id: 'moisture',
    label: 'Moisture (%)',
    minKey: 'minMoisturePercent',
    maxKey: 'maxMoisturePercent',
    minPlaceholder: 'Min',
    maxPlaceholder: 'Max',
    formatChip: (min, max) =>
      min && max ? `Moisture ${min}–${max}%` : min ? `Moisture ≥ ${min}%` : `Moisture ≤ ${max}%`,
  },
  {
    id: 'beans',
    label: 'Bean count (/100 g)',
    minKey: 'minBeanCountPer100g',
    maxKey: 'maxBeanCountPer100g',
    minPlaceholder: 'Min',
    maxPlaceholder: 'Max',
    formatChip: (min, max) =>
      min && max ? `Beans ${min}–${max}` : min ? `Beans ≥ ${min}` : `Beans ≤ ${max}`,
  },
  {
    id: 'ready',
    label: 'Ready date',
    minKey: 'readyFrom',
    maxKey: 'readyTo',
    minPlaceholder: 'From',
    maxPlaceholder: 'To',
    date: true,
    formatChip: (min, max) => {
      const from = min ? formatDateForIndia(min) : undefined
      const to = max ? formatDateForIndia(max) : undefined
      return from && to ? `Ready ${from}–${to}` : from ? `Ready from ${from}` : `Ready by ${to}`
    },
  },
]

function priceSpreadLabel(offered: string, base: string) {
  const diff = Number(offered) - Number(base)
  if (!Number.isFinite(diff)) return { text: `Base ₹${formatPrice(base)}`, below: false }
  if (Math.abs(diff) < 0.0001) return { text: `At base ₹${formatPrice(base)}`, below: false }
  const amount = formatPrice(Math.abs(diff).toFixed(4))
  return diff > 0
    ? { text: `+₹${amount} vs base ₹${formatPrice(base)}`, below: false }
    : { text: `−₹${amount} below base`, below: true }
}

/** Dates are DD-MM-YYYY in the form and ISO in the URL. */
function FiltersPopoverForm({
  applied,
  onApply,
  onClose,
}: {
  applied: FilterValues
  onApply: (filters: FilterValues) => void
  onClose: () => void
}) {
  const [values, setValues] = useState<FilterValues>(() => ({
    ...applied,
    readyFrom: applied.readyFrom && formatDateForIndia(applied.readyFrom),
    readyTo: applied.readyTo && formatDateForIndia(applied.readyTo),
  }))
  const [filterError, setFilterError] = useState<string | null>(null)

  function apply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = { ...noFilters }
    for (const group of FILTER_GROUPS) {
      for (const key of [group.minKey, group.maxKey]) {
        const value = values[key]?.trim()
        if (!value) continue
        if (group.date) {
          const iso = indianDateToIso(value)
          if (!iso) {
            setFilterError(`Enter a valid date for "${group.label}" (DD-MM-YYYY).`)
            return
          }
          next[key] = iso
        } else {
          if (!/^\d+(?:\.\d{1,5})?$/.test(value)) {
            setFilterError(`Enter a valid number for "${group.label}".`)
            return
          }
          next[key] = value
        }
      }
    }
    setFilterError(null)
    onApply(next)
    onClose()
  }

  return (
    <form className="grid gap-3.5" onSubmit={apply}>
      <PopoverHeader>
        <PopoverTitle>Filter quotes</PopoverTitle>
      </PopoverHeader>

      {filterError ? (
        <p className="text-xs text-destructive" role="alert">
          {filterError}
        </p>
      ) : null}

      <div className="grid gap-3">
        {FILTER_GROUPS.map((group) => (
          <div key={group.id} className="grid gap-1.5">
            <Label htmlFor={`filter-${group.minKey}`} className="text-xs text-muted-foreground">
              {group.label}
            </Label>
            <div className="grid grid-cols-2 gap-2">
              {group.date ? (
                <>
                  <DatePicker
                    id={`filter-${group.minKey}`}
                    placeholder={group.minPlaceholder}
                    className="h-8 text-xs"
                    value={values[group.minKey] ?? ''}
                    onChange={(value) => setValues((current) => ({ ...current, [group.minKey]: value }))}
                  />
                  <DatePicker
                    id={`filter-${group.maxKey}`}
                    placeholder={group.maxPlaceholder}
                    className="h-8 text-xs"
                    value={values[group.maxKey] ?? ''}
                    onChange={(value) => setValues((current) => ({ ...current, [group.maxKey]: value }))}
                  />
                </>
              ) : (
                <>
                  <Input
                    id={`filter-${group.minKey}`}
                    inputMode="decimal"
                    className="h-8 text-xs tabular-nums"
                    placeholder={group.minPlaceholder}
                    aria-label={`${group.label} minimum`}
                    value={values[group.minKey] ?? ''}
                    onChange={(event) =>
                      setValues((current) => ({ ...current, [group.minKey]: event.target.value }))
                    }
                  />
                  <Input
                    id={`filter-${group.maxKey}`}
                    inputMode="decimal"
                    className="h-8 text-xs tabular-nums"
                    placeholder={group.maxPlaceholder}
                    aria-label={`${group.label} maximum`}
                    value={values[group.maxKey] ?? ''}
                    onChange={(event) =>
                      setValues((current) => ({ ...current, [group.maxKey]: event.target.value }))
                    }
                  />
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2 border-t pt-3">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            setValues({})
            onApply(noFilters)
            onClose()
          }}
        >
          Reset
        </Button>
        <Button type="submit" size="sm">
          Apply filters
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
  const activeChips = FILTER_GROUPS.filter((group) => applied[group.minKey] || applied[group.maxKey]).map(
    (group) => ({
      group,
      label: group.formatChip(applied[group.minKey], applied[group.maxKey]),
    }),
  )
  const [filtersOpen, setFiltersOpen] = useState(false)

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
    updateSearch({ sort: column, order: nextOrder, offset: undefined })
  }

  function exportQuotesCsv() {
    if (offers.length === 0) return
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
  }

  const sortProps = { sort, order, onSort: sortBy }

  return (
    <section className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="font-heading text-2xl">Quotes</h1>
          <p className="text-sm text-muted-foreground">
            Compare submitted offers by price and bean quality, then accept or reject in place.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" disabled={offers.length === 0} onClick={exportQuotesCsv}>
            <DownloadSimpleIcon data-icon="inline-start" aria-hidden />
            Export CSV
          </Button>
          <RefreshStatus
            label="Refresh quotes"
            updatedAt={offersQuery.dataUpdatedAt}
            refreshing={offersQuery.isFetching}
            onRefresh={() => void offersQuery.refetch()}
          />
        </div>
      </div>

      <Card className="gap-0 overflow-hidden py-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-6">
          <div
            className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border bg-muted/40 p-0.5"
            role="group"
            aria-label="Show quotes"
            data-cuelume-emphasis="subtle"
          >
            {tabs.map((tab) => {
              const count = !queue
                ? null
                : tab.status === 'open'
                  ? queue.counts.pending + queue.counts.invalid_needs_revision
                  : queue.counts[tab.status]
              const selected = status === tab.status
              return (
                <button
                  key={tab.status}
                  type="button"
                  aria-pressed={selected}
                  data-cuelume-select=""
                  onClick={() =>
                    updateSearch({
                      status: tab.status === 'pending' ? undefined : tab.status,
                      offset: undefined,
                    })
                  }
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                    selected
                      ? 'bg-background text-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <span>{tab.label}</span>
                  {count === null ? null : (
                    <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
                  )}
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SearchBox
              label="Search quotes by farmer"
              value={search.q ?? ''}
              onSearch={(q) => updateSearch({ q: q || undefined, offset: undefined })}
            />
            <Popover open={filtersOpen} onOpenChange={setFiltersOpen}>
              <PopoverTrigger
                render={
                  <Button
                    variant={activeChips.length > 0 ? 'secondary' : 'outline'}
                    size="sm"
                    className="gap-1.5"
                  />
                }
              >
                <SlidersHorizontalIcon aria-hidden />
                <span>Filters</span>
                {activeChips.length > 0 ? (
                  <Badge variant="default" className="h-4 min-w-4 px-1 text-[11px] tabular-nums">
                    {activeChips.length}
                  </Badge>
                ) : null}
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[min(calc(100vw-2rem),26rem)]">
                {/* Keyed so the form stays synced whenever URL filters change via chip removal. */}
                <FiltersPopoverForm
                  key={JSON.stringify(applied)}
                  applied={applied}
                  onApply={(filters) => updateSearch({ ...filters, offset: undefined })}
                  onClose={() => setFiltersOpen(false)}
                />
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {activeChips.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5 border-b bg-muted/20 px-4 py-2 sm:px-6">
            <span className="mr-1 text-xs text-muted-foreground">Active:</span>
            {activeChips.map(({ group, label }) => (
              <span
                key={group.id}
                className="inline-flex items-center gap-1 rounded-md border bg-background py-0.5 pr-1 pl-2 text-xs text-foreground tabular-nums"
              >
                <span>{label}</span>
                <button
                  type="button"
                  aria-label={`Remove ${label} filter`}
                  onClick={() =>
                    updateSearch({
                      [group.minKey]: undefined,
                      [group.maxKey]: undefined,
                      offset: undefined,
                    })
                  }
                  className="inline-flex size-4 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <XIcon className="size-3" aria-hidden />
                </button>
              </span>
            ))}
            <Button
              size="xs"
              variant="ghost"
              onClick={() => updateSearch({ ...noFilters, offset: undefined })}
            >
              Clear all
            </Button>
          </div>
        ) : null}

        {loading ? (
          <div className="flex min-h-44 items-center justify-center text-sm text-muted-foreground">
            Loading submitted quotes…
          </div>
        ) : offersQuery.isError ? (
          <div
            className="flex min-h-44 items-center justify-center gap-3 px-4 text-sm text-destructive"
            role="alert"
          >
            <span>{getErrorMessage(offersQuery.error)}</span>
            <Button size="xs" variant="outline" onClick={() => void offersQuery.refetch()}>
              Retry
            </Button>
          </div>
        ) : offers.length === 0 ? (
          <div className="flex min-h-44 flex-wrap items-center justify-center gap-3 px-4 text-sm text-muted-foreground">
            {search.q || activeChips.length > 0 ? (
              <>
                <span>No quotes match these filters.</span>
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => updateSearch({ ...noFilters, q: undefined, offset: undefined })}
                >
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
                  <TableHead className="pl-4 sm:pl-6">Farmer</TableHead>
                  <SortableHead column="price" label="Offer / kg" className="text-right" {...sortProps} />
                  <SortableHead column="quantity" label="Quantity" className="text-right" {...sortProps} />
                  <TableHead>Quality</TableHead>
                  <SortableHead column="ready" label="Ready date" {...sortProps} />
                  <SortableHead column="submitted" label="Submitted" {...sortProps} />
                  {status === 'open' ? <TableHead>Status</TableHead> : null}
                  <TableHead className="pr-4 sm:pr-6">
                    <span className="sr-only">Review</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {offers.map((offer) => {
                  const expiry = formatExpiry(offer.expiresAt, now)
                  const spread = priceSpreadLabel(offer.offeredPricePerKg, offer.basePricePerKg)
                  const estTotal = payableFor(offer.quantityKg, offer.offeredPricePerKg)
                  const highMoisture = Number(offer.moisturePercent) > HIGH_MOISTURE_THRESHOLD
                  const selected = search.quote === offer.id
                  return (
                    <TableRow
                      key={offer.id}
                      data-selected={selected || undefined}
                      className={cn(
                        'cursor-pointer',
                        selected && 'bg-primary/[0.06] hover:bg-primary/[0.08]',
                      )}
                      // A shortcut for the Review button, which keyboard and screen reader users have.
                      onClick={(event) => {
                        if ((event.target as Element).closest('a, button')) return
                        updateSearch({ quote: offer.id })
                      }}
                    >
                      <TableCell className="pl-4 sm:pl-6">
                        <FarmerCell farmer={offer} compact />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <span className="font-medium">₹{offer.offeredPricePerKg}</span>
                        <span
                          className={cn(
                            'block text-xs',
                            spread.below ? 'font-medium text-destructive' : 'text-muted-foreground',
                          )}
                        >
                          {spread.text}
                        </span>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <span className="font-medium">{offer.quantityQuintals} qtl</span>
                        {estTotal ? (
                          <span className="block text-xs text-muted-foreground">{formatRupees(estTotal)}</span>
                        ) : null}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        <span className={highMoisture ? 'font-medium text-destructive' : undefined}>
                          {offer.moisturePercent}% moisture
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {offer.beanCountPer100g} beans / 100 g
                        </span>
                      </TableCell>
                      <TableCell className="tabular-nums">{formatDateForIndia(offer.readyOn)}</TableCell>
                      <TableCell className="tabular-nums">
                        {formatSubmittedAt(offer.submittedAt)}
                        <span
                          className={cn(
                            'block text-xs',
                            expiry.urgent ? 'font-medium text-destructive' : 'text-muted-foreground',
                          )}
                        >
                          {expiry.label}
                        </span>
                      </TableCell>
                      {status === 'open' ? (
                        <TableCell>
                          <StatusBadge status={offer.status} />
                        </TableCell>
                      ) : null}
                      <TableCell className="pr-4 text-right sm:pr-6">
                        <Button
                          size="sm"
                          variant={selected ? 'secondary' : 'outline'}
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
              <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 sm:px-6">
                <p className="text-xs text-muted-foreground tabular-nums">
                  Showing {queue.offset + 1}–{queue.offset + offers.length} of {queue.total}
                </p>
                {queue.offset > 0 || queue.hasMore ? (
                  <div className="flex items-center gap-2">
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
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        )}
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
