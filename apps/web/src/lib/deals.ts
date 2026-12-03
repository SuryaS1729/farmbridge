import { queryOptions } from '@tanstack/react-query'

import type { FarmerDetails } from '@/components/farmer-cell'
import { apiRequest } from '@/lib/api'
import { queryKeys } from '@/lib/queries'

/** The stages an admin works through. The API decides which one a deal is in. */
export const dealStages = ['needs_location', 'to_schedule', 'awaiting_collection', 'collected'] as const

export type DealStage = (typeof dealStages)[number]
export type DealTab = DealStage | 'all'

export type AdminDeal = FarmerDetails & {
  id: string
  offeredPricePerKg: string
  quantityQuintals: string
  moisturePercent: string
  beanCountPer100g: string
  readyOn: string
  status: 'open' | 'completed' | 'cancelled'
  /** `closed` covers deals that ended without a collection, such as cancelled ones. */
  stage: DealStage | 'closed'
  acceptedAt: string
  pickupLocation: string | null
  pickupScheduledOn: string | null
  collectedOn: string | null
  collectedWeightKg: string | null
  collectedWeightQuintals: string | null
}

type DealList = {
  limit: number
  /** Every deal matching the stage and search, including any beyond `limit`. */
  total: number
  /** All deals per stage, ignoring the search. */
  counts: Record<DealTab, number>
  /** Uncollected pickups scheduled for before today, and for today. */
  pickupsDue: { overdue: number; today: number }
  /** Today in India, as an ISO date. */
  businessDate: string
  deals: AdminDeal[]
}

/** The Deals page's URL. A missing stage means the default, awaiting collection. */
export type DealsSearch = {
  stage?: Exclude<DealTab, 'awaiting_collection'>
  q?: string
}

/** Keeps only known values, so a mistyped link falls back to the default view. */
export function validateDealsSearch(raw: Record<string, unknown>): DealsSearch {
  const search: DealsSearch = {}
  const stages = ['needs_location', 'to_schedule', 'collected', 'all'] as const
  const stage = stages.find((item) => item === raw.stage)
  if (stage) search.stage = stage
  // The router parses a bare number in the URL as a number.
  const q = typeof raw.q === 'string' || typeof raw.q === 'number' ? String(raw.q).trim() : ''
  if (q) search.q = q
  return search
}

export function dealListQueryOptions(search: DealsSearch) {
  const params: Record<string, string> = { stage: search.stage ?? 'awaiting_collection' }
  if (search.q) params.q = search.q
  return queryOptions({
    queryKey: queryKeys.dealList(params),
    queryFn: () => apiRequest<DealList>('/api/admin/deals?' + new URLSearchParams(params).toString()),
    // Farmers' actions change deals too; poll so the table stays current without a reload.
    // TanStack pauses polling while the browser tab is hidden.
    refetchInterval: 60_000,
  })
}

/** What the Deals page shows on first open. */
export const defaultDealListQueryOptions = dealListQueryOptions({})
