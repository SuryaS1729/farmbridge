import { QueryClient, type QueryKey } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Admin data changes when farmers act in the app; refetch on focus, but don't hammer the API.
      staleTime: 30_000,
      // API errors are usually real (404, 403); one retry covers flaky networks without long waits.
      retry: 1,
    },
  },
})

/** Shared query keys so mutations anywhere can invalidate the right data. */
export const queryKeys = {
  farmers: ['farmers'] as const,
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
  /** Prefix for every deal list; invalidate this to refresh all stages and searches. */
  deals: ['deals'] as const,
  dealList: (params: Record<string, string>) => ['deals', params] as const,
}

/** Marks data stale and waits for any on-screen queries to refetch. */
export function invalidateQueries(...keys: QueryKey[]) {
  return Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })))
}
