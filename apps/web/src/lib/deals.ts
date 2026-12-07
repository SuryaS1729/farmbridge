import { queryOptions } from '@tanstack/react-query'

import type { FarmerDetails } from '@/components/farmer-cell'
import { apiRequest } from '@/lib/api'
import { queryKeys } from '@/lib/queries'

/** The stages an admin works through before collection. The API decides which one a deal is in. */
type PickupStage = 'needs_location' | 'to_schedule' | 'awaiting_collection'

/** Every tab on the Deals page, in working order: pickup, then inspection and payment. */
export const dealTabs = [
  'needs_location',
  'to_schedule',
  'awaiting_collection',
  'to_inspect',
  'awaiting_payment',
  'completed',
  'cancelled',
  'all',
] as const

export type DealTab = (typeof dealTabs)[number]
/** Where a deal is, one step finer than the API's `stage` once the cocoa is collected. */
export type WorkStage = Exclude<DealTab, 'all'> | 'closed'

export type PaymentMethod = 'upi' | 'bank_transfer'

export type DealPayment = {
  id: string
  amount: string
  paidOn: string
  method: PaymentMethod
  reference: string | null
  note: string | null
  recordedAt: string
  voidedAt: string | null
  voidReason: string | null
}

export type PaymentSummary = {
  /** Null until inspection. */
  payableAmount: string | null
  paidAmount: string
  outstandingAmount: string | null
  paymentStatus: 'not_inspected' | 'unpaid' | 'part_paid' | 'paid'
}

export type AdminDeal = FarmerDetails & {
  id: string
  offeredPricePerKg: string
  quantityQuintals: string
  moisturePercent: string
  beanCountPer100g: string
  readyOn: string
  status: 'open' | 'completed' | 'cancelled'
  /** `closed` covers deals that ended without a collection, such as cancelled ones. */
  stage: PickupStage | 'collected' | 'closed'
  acceptedAt: string
  pickupLocation: string | null
  pickupScheduledOn: string | null
  collectedOn: string | null
  collectedWeightKg: string | null
  collectedWeightQuintals: string | null
  acceptedWeightKg: string | null
  acceptedWeightQuintals: string | null
  inspectionNotes: string | null
  inspectedAt: string | null
  /** The farmer's account to pay into. Null only for deals made before quotes named one. */
  bankDetailId: string | null
  bankAccountLabel: string | null
  bankAccountLast4: string | null
  /** Newest first, voided ones included. */
  payments: DealPayment[]
} & PaymentSummary

/** After collection: inspect, then pay until the deal completes itself. */
export function workStage(deal: AdminDeal): WorkStage {
  if (deal.status === 'cancelled') return 'cancelled'
  if (deal.stage !== 'collected') return deal.stage
  if (deal.status === 'completed') return 'completed'
  return deal.acceptedWeightKg ? 'awaiting_payment' : 'to_inspect'
}

type DealList = {
  limit: number
  offset: number
  hasMore: boolean
  /** Every deal matching the stage and search, including any beyond `limit`. */
  total: number
  /** All deals per stage, ignoring the search. */
  counts: Record<DealTab | 'collected', number>
  /** Uncollected pickups scheduled for before today, and for today. */
  pickupsDue: { overdue: number; today: number }
  /** Today in India, as an ISO date. */
  businessDate: string
  deals: AdminDeal[]
}

/** The Deals page's URL. A missing stage means the default, awaiting collection. */
export type DealsSearch = {
  stage?: Exclude<DealTab, 'awaiting_collection'>
  due?: 'overdue' | 'today'
  q?: string
  offset?: number
}

/** Keeps only known values, so a mistyped link falls back to the default view. */
export function validateDealsSearch(raw: Record<string, unknown>): DealsSearch {
  const search: DealsSearch = {}
  const stage = dealTabs.find(
    (item): item is Exclude<DealTab, 'awaiting_collection'> => item !== 'awaiting_collection' && item === raw.stage,
  )
  if (stage) search.stage = stage
  if (raw.due === 'overdue' || raw.due === 'today') search.due = raw.due
  // The router parses a bare number in the URL as a number.
  const q = typeof raw.q === 'string' || typeof raw.q === 'number' ? String(raw.q).trim() : ''
  if (q) search.q = q
  const offset = typeof raw.offset === 'number' ? raw.offset : Number(raw.offset)
  if (Number.isInteger(offset) && offset > 0) search.offset = offset
  return search
}

export function dealListQueryOptions(search: DealsSearch) {
  const params: Record<string, string> = { stage: search.stage ?? 'awaiting_collection' }
  if (search.due) params.due = search.due
  if (search.q) params.q = search.q
  if (search.offset) params.offset = String(search.offset)
  return queryOptions({
    queryKey: queryKeys.dealList(params),
    queryFn: ({ signal }) =>
      apiRequest<DealList>('/api/admin/deals?' + new URLSearchParams(params).toString(), { signal }),
    // Farmers' actions change deals too; poll so the table stays current without a reload.
    // TanStack pauses polling while the browser tab is hidden.
    refetchInterval: 60_000,
  })
}

/** What the Deals page shows on first open. */
export const defaultDealListQueryOptions = dealListQueryOptions({})
