import { QueryClient, type QueryKey } from '@tanstack/react-query'
import { ApiError } from '@/lib/api'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Admin data changes when farmers act in the app; refetch on focus, but don't hammer the API.
      staleTime: 30_000,
      // Never retry client errors (4xx); one retry covers transient network drops or 5xx blips.
      retry: (failureCount, error) => {
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
          return false
        }
        return failureCount < 1
      },
    },
  },
})

/** Shared query keys so mutations anywhere can invalidate the right data. */
export const queryKeys = {
  farmers: ['farmers'] as const,
  farmersList: (params: Record<string, string>) => ['farmers', 'list', params] as const,
  farmer: (farmerId: string) => ['farmers', farmerId] as const,
  farmerBankAccounts: (farmerId: string) => ['farmers', farmerId, 'bankAccounts'] as const,
  bankAccount: (bankDetailId: string) => ['bankAccounts', bankDetailId] as const,
  /** Prefix for today's price and every history range; invalidate after publishing. */
  prices: ['price'] as const,
  todayPrice: ['price', 'today'] as const,
  priceHistory: (range: string) => ['price', 'history', range] as const,
  /** Prefix for every offer queue; invalidate this to refresh all status/filter combinations. */
  offers: ['offers'] as const,
  offerQueue: (status: string, params: Record<string, string>) => ['offers', status, params] as const,
  /** Prefix for every deal list and detail; invalidate this to refresh all stages, searches, and open drawers. */
  deals: ['deals'] as const,
  dealList: (params: Record<string, string>) => ['deals', params] as const,
  dealDetail: (dealId: string) => ['deals', 'detail', dealId] as const,
  dealEvents: (dealId: string) => ['deals', dealId, 'events'] as const,
  dispatchAll: ['dispatch'] as const,
  dispatch: (params: Record<string, string>) => ['dispatch', params] as const,
  drivers: ['drivers'] as const,
  driversList: (includeInactive: boolean) => ['drivers', { includeInactive }] as const,
  auditLogs: (params: Record<string, string>) => ['auditLogs', params] as const,
}

/** Marks data stale and waits for any on-screen queries to refetch. */
export function invalidateQueries(...keys: QueryKey[]) {
  return Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })))
}
