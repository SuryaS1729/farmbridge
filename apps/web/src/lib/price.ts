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
