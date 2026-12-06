import { onlineManager, queryOptions, type UseQueryResult } from '@tanstack/react-query';

import {
  getAddresses,
  getBankAccounts,
  getFarmerProfile,
  getMyQuotes,
  getPriceHistory,
  getTodayPrice,
  type PriceHistoryRange,
} from '@/lib/farmbridge-api';

/** One cache entry per kind of data, shared by every screen that shows it. */
export const queryKeys = {
  todayPrice: ['price', 'today'] as const,
  profile: ['profile'] as const,
  addresses: ['addresses'] as const,
  quotes: ['quotes'] as const,
  bankAccounts: ['bankAccounts'] as const,
  priceHistory: (range: PriceHistoryRange) => ['price', 'history', range] as const,
};

export const todayPriceQuery = queryOptions({
  queryKey: queryKeys.todayPrice,
  queryFn: getTodayPrice,
  // Poll so a price published while the farmer is on Home or Quote shows up within a minute.
  // TanStack pauses this when the app is in the background (focusManager) or offline (onlineManager).
  refetchInterval: 60_000,
});

/** Past prices change only when today's is published, so a few minutes' cache is plenty. */
export const priceHistoryQuery = (range: PriceHistoryRange) =>
  queryOptions({
    queryKey: queryKeys.priceHistory(range),
    queryFn: () => getPriceHistory(range),
    staleTime: 5 * 60_000,
  });

export const profileQuery = queryOptions({
  queryKey: queryKeys.profile,
  queryFn: getFarmerProfile,
});

export const addressesQuery = queryOptions({
  queryKey: queryKeys.addresses,
  queryFn: getAddresses,
});

export const bankAccountsQuery = queryOptions({
  queryKey: queryKeys.bankAccounts,
  queryFn: getBankAccounts,
});

export const quotesQuery = queryOptions({
  queryKey: queryKeys.quotes,
  queryFn: getMyQuotes,
  // Poll so the buying team's decisions (accepted, pickup scheduled, collected) show up within
  // a minute on Home and My Quotes. Paused in the background and offline, like the price.
  refetchInterval: 60_000,
});

/** Message for a failed save: says "offline" plainly instead of a raw network error. */
export function actionErrorMessage(error: unknown, fallback: string) {
  if (!onlineManager.isOnline()) {
    return "You're offline. Nothing was saved. Connect to the internet and try again.";
  }
  return error instanceof Error ? error.message : fallback;
}

export const OFFLINE_MESSAGE = "You're offline. This will load when you're back online.";

/**
 * Turns a query into what a screen shows. A first load started offline is paused
 * (not failed) until the phone reconnects, so show an offline note instead of a
 * spinner that never ends. Pass `failMessage` to replace the API's error text.
 */
export function loadState(query: UseQueryResult<unknown>, failMessage?: string) {
  const offline = query.isPending && query.fetchStatus === 'paused';
  const error = query.isError
    ? (failMessage ?? (query.error instanceof Error ? query.error.message : 'Something went wrong.'))
    : offline
      ? OFFLINE_MESSAGE
      : null;
  return { loading: query.isPending && !offline, error };
}
