import { queryOptions } from '@tanstack/react-query'

import type { FarmerDetails } from '@/components/farmer-cell'
import { apiRequest } from '@/lib/api'
import type { ActiveDispatchSummary } from '@/lib/drivers'
import { queryKeys } from '@/lib/queries'

/** The stages an admin works through before collection. The API decides which one a deal is in. */
type PickupStage = 'needs_location' | 'to_schedule' | 'awaiting_collection'

/** All stage query values accepted by GET /api/admin/deals. */
export const dealStageFilters = [
  'active',
  'prep',
  'needs_location',
  'to_schedule',
  'awaiting_collection',
  'to_inspect',
  'awaiting_payment',
  'completed',
  'cancelled',
  'closed',
  'all',
] as const

export type DealStageFilter = (typeof dealStageFilters)[number]
export type DealsViewMode = 'board' | 'list'

/** Where a deal is, one step finer than the API's `stage` once the cocoa is collected. */
export type WorkStage =
  | 'needs_location'
  | 'to_schedule'
  | 'awaiting_collection'
  | 'to_inspect'
  | 'awaiting_payment'
  | 'completed'
  | 'cancelled'
  | 'closed'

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

export type PickupRescheduleRequest = {
  id: string
  currentPickupDate: string
  requestedPickupDate: string
  approvedPickupDate: string | null
  reason: string | null
  status: 'pending' | 'approved' | 'declined' | 'withdrawn' | 'cancelled'
  requestedAt: string
  decidedAt: string | null
  adminNote: string | null
}

export type AdminDeal = FarmerDetails & {
  id: string
  offeredPricePerKg: string
  quantityKg: string
  quantityQuintals: string
  moisturePercent: string
  beanCountPer100g: string
  readyOn: string
  status: 'open' | 'completed' | 'cancelled'
  /** `closed` covers deals that ended without a collection, such as cancelled ones. */
  stage: PickupStage | 'collected' | 'closed'
  acceptedAt: string
  pickupLocation: string | null
  pickupLatitude: string | null
  pickupLongitude: string | null
  pickupMapsUrl: string | null
  pickupScheduledOn: string | null
  dispatch: ActiveDispatchSummary | null
  rescheduleRequest: PickupRescheduleRequest | null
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

export function isHistoryStage(stage: DealStageFilter | undefined): boolean {
  return stage === 'closed' || stage === 'completed' || stage === 'cancelled'
}

export const stageLabels: Record<WorkStage | 'all' | 'active' | 'prep', string> = {
  active: 'All active',
  prep: 'Pickup prep',
  needs_location: 'Waiting for location',
  to_schedule: 'To schedule',
  awaiting_collection: 'Scheduled',
  to_inspect: 'To inspect',
  awaiting_payment: 'To pay',
  completed: 'Completed',
  cancelled: 'Cancelled',
  closed: 'History',
  all: 'All',
}

/** Human-readable next action for a deal, used on board cards and table rows. */
export function nextActionLabel(deal: AdminDeal): string {
  const stage = workStage(deal)
  switch (stage) {
    case 'needs_location':
      return 'Call farmer'
    case 'to_schedule':
      return 'Schedule pickup'
    case 'awaiting_collection':
      return 'Record collection'
    case 'to_inspect':
      return 'Inspect'
    case 'awaiting_payment':
      return 'Pay farmer'
    case 'completed':
      return 'View payments'
    case 'cancelled':
    case 'closed':
      return 'View details'
  }
}

export type DealListCounts = Record<DealStageFilter | 'collected', number>

export type DealList = {
  limit: number
  offset: number
  hasMore: boolean
  /** Every deal matching the stage and search, including any beyond `limit`. */
  total: number
  /** All deals per stage, ignoring the search. */
  counts: DealListCounts
  /** Uncollected pickups scheduled for before today, and for today. */
  pickupsDue: { overdue: number; today: number }
  /** Today in India, as an ISO date. */
  businessDate: string
  deals: AdminDeal[]
}

export type DealDetailResponse = {
  businessDate: string
  deal: AdminDeal
}

/** The Deals page's URL. A missing stage means the default, all active (open) deals. */
export type DealsSearch = {
  stage?: Exclude<DealStageFilter, 'active'>
  view?: DealsViewMode
  due?: 'overdue' | 'today'
  q?: string
  deal?: string
  offset?: number
}

/** Keeps only known values, so a mistyped link falls back to the default view. */
export function validateDealsSearch(raw: Record<string, unknown>): DealsSearch {
  const search: DealsSearch = {}
  const stage = dealStageFilters.find(
    (item): item is Exclude<DealStageFilter, 'active'> => item !== 'active' && item === raw.stage,
  )
  if (stage) search.stage = stage
  if (raw.view === 'board' || raw.view === 'list') search.view = raw.view
  if (raw.due === 'overdue' || raw.due === 'today') search.due = raw.due
  // The router parses a bare number in the URL as a number.
  const q = typeof raw.q === 'string' || typeof raw.q === 'number' ? String(raw.q).trim() : ''
  if (q) search.q = q
  const deal = typeof raw.deal === 'string' ? raw.deal.trim() : ''
  if (deal) search.deal = deal
  const offset = typeof raw.offset === 'number' ? raw.offset : Number(raw.offset)
  if (Number.isInteger(offset) && offset > 0) search.offset = offset
  return search
}

export function dealListQueryOptions(
  search: DealsSearch,
  options?: { stageOverride?: DealStageFilter; limit?: number },
) {
  const effectiveStage = options?.stageOverride ?? search.stage ?? 'active'
  const params: Record<string, string> = { stage: effectiveStage }
  if (search.due && effectiveStage !== 'closed' && effectiveStage !== 'completed' && effectiveStage !== 'cancelled') {
    params.due = search.due
  }
  if (search.q) params.q = search.q
  if (options?.limit) params.limit = String(options.limit)
  if (search.offset && !options?.stageOverride) params.offset = String(search.offset)
  return queryOptions({
    queryKey: queryKeys.dealList(params),
    queryFn: ({ signal }) =>
      apiRequest<DealList>('/api/admin/deals?' + new URLSearchParams(params).toString(), { signal }),
    // Farmers' actions change deals too; poll so the workspace stays current without a reload.
    // TanStack pauses polling while the browser tab is hidden.
    refetchInterval: 60_000,
  })
}

export function dealDetailQueryOptions(dealId: string) {
  return queryOptions({
    queryKey: queryKeys.dealDetail(dealId),
    queryFn: ({ signal }) =>
      apiRequest<DealDetailResponse>(`/api/admin/deals/${encodeURIComponent(dealId)}`, { signal }),
    refetchInterval: 60_000,
  })
}

/** What the Deals page and Today page preload on first open. */
export const defaultDealListQueryOptions = dealListQueryOptions({}, { limit: 100 })
