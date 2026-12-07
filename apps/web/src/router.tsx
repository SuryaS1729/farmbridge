import type { QueryClient } from '@tanstack/react-query'
import { createRootRouteWithContext, createRoute, createRouter, Link } from '@tanstack/react-router'

import { AdminLayout } from '@/admin-layout'
import { Button } from '@/components/ui/button'
import { defaultDealListQueryOptions, validateDealsSearch } from '@/lib/deals'
import { defaultOfferQueueQueryOptions, validateQuotesSearch } from '@/lib/offers'
import { todayPriceQueryOptions } from '@/lib/price'
import { queryClient } from '@/lib/queries'
import { AuditLogPage, auditLogsQueryOptions } from '@/pages/audit'
import { DealsPage } from '@/pages/deals'
import { DispatchPage, dispatchQueryOptions } from '@/pages/dispatch'
import { FarmerDetailPage, farmerDetailQueryOptions } from '@/pages/farmer-detail'
import { FarmersPage, farmersQueryOptions } from '@/pages/farmers'
import { QuotesPage } from '@/pages/quotes'
import { TodayPage } from '@/pages/today'

/**
 * Waits for a loader's data but swallows failures: each page already shows its own
 * error message with "Try again", which is better than the router's generic error screen.
 */
function prime(promise: Promise<unknown>) {
  return promise.then(
    () => undefined,
    () => undefined,
  )
}

const rootRoute = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: AdminLayout,
  notFoundComponent: () => (
    <section className="mx-auto grid w-full max-w-7xl flex-1 content-start gap-2 px-4 py-8 sm:px-8">
      <h1 className="font-heading text-2xl">Page not found.</h1>
      <Link to="/" className="text-sm underline">Back to Today</Link>
    </section>
  ),
})

const todayRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: TodayPage,
  loader: ({ context }) =>
    prime(
      Promise.all([
        context.queryClient.ensureQueryData(todayPriceQueryOptions),
        context.queryClient.ensureQueryData(defaultOfferQueueQueryOptions),
        context.queryClient.ensureQueryData(defaultDealListQueryOptions),
      ]),
    ),
})

const quotesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/quotes',
  component: QuotesPage,
  // Tab, search, sorting, filters and the open quote live in the URL, so Back returns to the same view.
  validateSearch: validateQuotesSearch,
  loader: ({ context }) => prime(context.queryClient.ensureQueryData(defaultOfferQueueQueryOptions)),
})

const dealsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/deals',
  component: DealsPage,
  validateSearch: validateDealsSearch,
  loader: ({ context }) => prime(context.queryClient.ensureQueryData(defaultDealListQueryOptions)),
})

const dispatchRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/dispatch',
  component: DispatchPage,
  loader: ({ context }) => prime(context.queryClient.ensureQueryData(dispatchQueryOptions('today'))),
})

const farmersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/farmers',
  component: FarmersPage,
  loader: ({ context }) => prime(context.queryClient.ensureQueryData(farmersQueryOptions)),
})

const farmerDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/farmers/$farmerId',
  component: FarmerDetailPage,
  loader: ({ context, params }) =>
    prime(context.queryClient.ensureQueryData(farmerDetailQueryOptions(params.farmerId))),
})

const auditRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/audit',
  component: AuditLogPage,
  loader: ({ context }) => prime(context.queryClient.ensureQueryData(auditLogsQueryOptions('all', 0))),
})

const routeTree = rootRoute.addChildren([
  todayRoute,
  quotesRoute,
  dealsRoute,
  dispatchRoute,
  farmersRoute,
  farmerDetailRoute,
  auditRoute,
])

export const router = createRouter({
  routeTree,
  context: { queryClient },
  // Start a page's loader when a link is hovered or touched, before the click lands.
  defaultPreload: 'intent',
  // TanStack Query owns caching and freshness; the router shouldn't keep its own copy.
  defaultPreloadStaleTime: 0,
  defaultErrorComponent: ({ error, reset }) => (
    <section className="mx-auto grid w-full max-w-4xl flex-1 content-start gap-3 px-4 py-8 sm:px-8">
      <h1 className="font-heading text-2xl">Something went wrong on this page.</h1>
      <p className="text-sm text-muted-foreground">
        {error instanceof Error ? error.message : 'An unexpected error occurred.'}
      </p>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={reset}>
          Try again
        </Button>
        <Link to="/" className="inline-flex items-center px-3 text-sm underline">
          Back to Today
        </Link>
      </div>
    </section>
  ),
  // Shown only if a page's data takes over a second; fast loads just swap pages.
  defaultPendingComponent: () => (
    <div className="flex min-h-40 flex-1 items-center justify-center text-xs text-muted-foreground" aria-live="polite">
      Loading…
    </div>
  ),
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
