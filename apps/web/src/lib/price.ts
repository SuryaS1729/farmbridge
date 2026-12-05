import { queryOptions } from '@tanstack/react-query'

import { apiRequest } from '@/lib/api'
import { queryKeys } from '@/lib/queries'

export type DailyPrice = {
  businessDate: string
  basePricePerKg: string
  basePricePerQuintal: string
  currency: string
}

export type TodayPrice = {
  businessDate: string
  price: DailyPrice | null
}

export const todayPriceQueryOptions = queryOptions({
  queryKey: queryKeys.todayPrice,
  queryFn: () => apiRequest<TodayPrice>('/api/prices/today'),
  // Prices are per day, so a page left open overnight must notice that the new day has none.
  refetchInterval: 60_000,
})

export type PriceHistoryRange = 'week' | 'month' | 'year'

export type PriceHistory = {
  range: PriceHistoryRange
  /** First and last day of the range, ISO `YYYY-MM-DD`. */
  from: string
  to: string
  /** Published prices, oldest first; days with no price are left out. */
  points: { businessDate: string; basePricePerKg: string }[]
}

export const priceHistoryQueryOptions = (range: PriceHistoryRange) =>
  queryOptions({
    queryKey: queryKeys.priceHistory(range),
    queryFn: () => apiRequest<PriceHistory>(`/api/prices/history?range=${range}`),
  })
