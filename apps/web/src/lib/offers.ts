import { queryOptions } from '@tanstack/react-query'

import type { FarmerDetails } from '@/components/farmer-cell'
import { apiRequest } from '@/lib/api'
import { queryKeys } from '@/lib/queries'

export type AdminOffer = FarmerDetails & {
  id: string
  offeredPricePerKg: string
  basePricePerKg: string
  quantityKg: string
  quantityQuintals: string
  moisturePercent: string
  beanCountPer100g: string
  readyOn: string
  pickupLocation: string | null
  status: 'pending' | 'invalid_needs_revision'
  submittedAt: string
  expiresAt: string
  updatedAt: string
}

export type OfferStatusFilter = 'open' | 'pending' | 'invalid_needs_revision'
export type OfferSort = 'submitted' | 'price' | 'quantity' | 'ready'

type OfferQueue = {
  status: OfferStatusFilter
  limit: number
  offset: number
  hasMore: boolean
  /** Every quote matching the search and filters, including any beyond `limit`. */
  total: number
  /** All open quotes per status, ignoring search and filters. */
  counts: { pending: number; invalid_needs_revision: number }
  offers: AdminOffer[]
}

export const offerFilterKeys = [
  'minOfferedPricePerKg',
  'maxOfferedPricePerKg',
  'minQuantityQuintals',
  'maxQuantityQuintals',
  'minMoisturePercent',
  'maxMoisturePercent',
  'minBeanCountPer100g',
  'maxBeanCountPer100g',
  'readyFrom',
  'readyTo',
] as const

export type OfferFilterKey = (typeof offerFilterKeys)[number]

/** The Quotes page's URL. Missing values mean the default: pending quotes, newest first. Dates are ISO. */
export type QuotesSearch = {
  status?: Exclude<OfferStatusFilter, 'pending'>
  q?: string
  sort?: OfferSort
  order?: 'asc' | 'desc'
  offset?: number
  /** The quote open in the review panel. */
  quote?: string
} & Partial<Record<OfferFilterKey, string>>

function oneOf<T extends string>(value: unknown, allowed: readonly T[]) {
  return allowed.find((item) => item === value)
}

/** Keeps only known values, so a mistyped link falls back to the default view. */
export function validateQuotesSearch(raw: Record<string, unknown>): QuotesSearch {
  const search: QuotesSearch = {}
  const status = oneOf(raw.status, ['open', 'invalid_needs_revision'] as const)
  const sort = oneOf(raw.sort, ['submitted', 'price', 'quantity', 'ready'] as const)
  const order = oneOf(raw.order, ['asc', 'desc'] as const)
  if (status) search.status = status
  if (sort) search.sort = sort
  if (order) search.order = order
  const offset = typeof raw.offset === 'number' ? raw.offset : Number(raw.offset)
  if (Number.isInteger(offset) && offset > 0) search.offset = offset
  for (const key of ['q', 'quote', ...offerFilterKeys] as const) {
    const value = raw[key]
    // The router parses a bare number in the URL as a number.
    const text = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : ''
    if (text) search[key] = text
  }
  return search
}

export function offerQueueQueryOptions(search: QuotesSearch) {
  const status = search.status ?? 'pending'
  const params: Record<string, string> = {}
  for (const key of ['q', 'sort', 'order', ...offerFilterKeys] as const) {
    const value = search[key]
    if (value) params[key] = value
  }
  if (search.offset) params.offset = String(search.offset)
  return queryOptions({
    queryKey: queryKeys.offerQueue(status, params),
    queryFn: ({ signal }) =>
      apiRequest<OfferQueue>(
        '/api/admin/offers?' + new URLSearchParams({ status, ...params }).toString(),
        { signal },
      ),
    // Farmers submit quotes at any time; poll so new ones appear without a reload.
    // TanStack pauses polling while the browser tab is hidden.
    refetchInterval: 30_000,
  })
}

/** Pending quotes, no filters: the Quotes page's first view, and the source of the menu count. */
export const defaultOfferQueueQueryOptions = offerQueueQueryOptions({})
