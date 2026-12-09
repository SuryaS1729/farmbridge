import { DownloadSimpleIcon } from '@phosphor-icons/react'
import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'

import { FarmerAvatar } from '@/components/farmer-avatar'
import { RefreshStatus } from '@/components/refresh-status'
import { SearchBox } from '@/components/search-box'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { apiRequest, getErrorMessage } from '@/lib/api'
import { downloadCsv, formatPrice, formatSubmittedAt } from '@/lib/format'
import { queryKeys } from '@/lib/queries'
import { toastSuccess } from '@/lib/toast'

type AdminFarmer = {
  userId: string
  phoneNumber: string | null
  avatarUrl: string | null
  signedUpAt: string
  aadhaarName: string | null
  village: string | null
  mandal: string | null
  farmSizeAcres: string | null
  cocoaTreeCount: number | null
  onboardedAt: string | null
  defaultAddressLabel: string | null
  defaultAddress: string | null
  addressCount: number
  quoteCount: number
  dealCount: number
  lastQuoteAt: string | null
}

type FarmersResponse = {
  limit: number
  offset: number
  total: number
  hasMore: boolean
  farmers: AdminFarmer[]
}

type OnboardingFilter = 'all' | 'completed' | 'pending'

const onboardingFilterOptions: Record<OnboardingFilter, string> = {
  all: 'All farmers',
  completed: 'Onboarded',
  pending: 'Details missing',
}

export function farmersListQueryOptions(params: { q?: string; onboarding?: OnboardingFilter; offset?: number } = {}) {
  const qs: Record<string, string> = {}
  if (params.q) qs.q = params.q
  if (params.onboarding && params.onboarding !== 'all') qs.onboarding = params.onboarding
  if (params.offset) qs.offset = String(params.offset)
  return queryOptions({
    queryKey: queryKeys.farmersList(qs),
    queryFn: ({ signal }) =>
      apiRequest<FarmersResponse>('/api/admin/farmers' + (Object.keys(qs).length ? '?' + new URLSearchParams(qs).toString() : ''), {
        signal,
      }),
  })
}

/** Shared by the page and the route loader, so a preload fills the same cache entry. */
export const farmersQueryOptions = farmersListQueryOptions({})

export function FarmersPage() {
  const [search, setSearch] = useState('')
  const [onboardingFilter, setOnboardingFilter] = useState<OnboardingFilter>('all')
  const [offset, setOffset] = useState(0)

  const farmersQuery = useQuery({
    ...farmersListQueryOptions({ q: search.trim() || undefined, onboarding: onboardingFilter, offset }),
    placeholderData: keepPreviousData,
  })
  const data = farmersQuery.data
  const farmers = data?.farmers ?? []
  const loading = farmersQuery.isPending || (farmersQuery.isError && farmersQuery.isFetching)
  const error = farmersQuery.isError ? getErrorMessage(farmersQuery.error) : null

  function exportCsv() {
    if (!farmers.length) return
    downloadCsv(
      'farmbridge-farmers.csv',
      [
        'User ID',
        'Name',
        'Phone',
        'Village',
        'Mandal',
        'Farm Size (acres)',
        'Cocoa Trees',
        'Onboarded',
        'Default Address',
        'Quotes',
        'Deals',
        'Signed Up',
      ],
      farmers.map((f) => [
        f.userId,
        f.aadhaarName ?? '',
        f.phoneNumber ?? '',
        f.village ?? '',
        f.mandal ?? '',
        f.farmSizeAcres ?? '',
        f.cocoaTreeCount ?? '',
        f.onboardedAt ? 'Yes' : 'No',
        f.defaultAddress ?? '',
        f.quoteCount,
        f.dealCount,
        formatSubmittedAt(f.signedUpAt),
      ]),
    )
    toastSuccess(`Exported ${farmers.length} farmers to CSV.`)
  }

  return (
    <section className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="font-heading text-2xl">Farmers</h1>
          <p className="text-sm text-muted-foreground">
            Everyone who has signed up in the farmer app, with their farm and pickup details.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data ? (
            <Badge variant="outline" className="tabular-nums">{data.total} matching</Badge>
          ) : null}
          <Button variant="outline" size="sm" disabled={farmers.length === 0} onClick={exportCsv}>
            <DownloadSimpleIcon data-icon="inline-start" aria-hidden />
            Export CSV
          </Button>
          <RefreshStatus
            label="Refresh farmers"
            updatedAt={farmersQuery.dataUpdatedAt}
            refreshing={farmersQuery.isFetching}
            onRefresh={() => void farmersQuery.refetch()}
          />
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">All farmers</CardTitle>
          <CardDescription>
            Search by name, phone, village or mandal across all registered farmers.
          </CardDescription>
          <CardAction>
            <Select
              items={onboardingFilterOptions}
              value={onboardingFilter}
              onValueChange={(value) => {
                if (value) {
                  setOnboardingFilter(value)
                  setOffset(0)
                }
              }}
            >
              <SelectTrigger aria-label="Filter farmers" className="min-w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(onboardingFilterOptions) as OnboardingFilter[]).map((value) => (
                  <SelectItem key={value} value={value}>
                    {onboardingFilterOptions[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardAction>
        </CardHeader>
        <CardContent className="grid gap-4">
          <SearchBox
            label="Search farmers"
            value={search}
            onSearch={(value) => {
              setSearch(value)
              setOffset(0)
            }}
          />

          {loading ? (
            <div className="flex min-h-32 items-center justify-center text-sm text-muted-foreground">
              Loading farmers…
            </div>
          ) : error ? (
            <Alert variant="destructive">
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                {error}
                <Button size="xs" variant="outline" onClick={() => void farmersQuery.refetch()}>
                  Try again
                </Button>
              </AlertDescription>
            </Alert>
          ) : farmers.length === 0 ? (
            <div className="flex min-h-32 items-center justify-center border border-dashed text-sm text-muted-foreground">
              {search || onboardingFilter !== 'all'
                ? 'No farmers match this search.'
                : 'No farmers have signed up yet.'}
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Farmer</TableHead>
                    <TableHead>Village · Mandal</TableHead>
                    <TableHead className="text-right">Farm</TableHead>
                    <TableHead>Default pickup address</TableHead>
                    <TableHead className="text-right">Quotes · Deals</TableHead>
                    <TableHead>Signed up</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {farmers.map((farmer) => (
                    <TableRow key={farmer.userId}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <FarmerAvatar
                            avatarUrl={farmer.avatarUrl}
                            name={farmer.aadhaarName}
                            size="sm"
                          />
                          <div>
                            <Link
                              to="/farmers/$farmerId"
                              params={{ farmerId: farmer.userId }}
                              className="font-medium underline-offset-4 hover:underline"
                            >
                              {farmer.aadhaarName ?? farmer.phoneNumber ?? 'Unknown farmer'}
                            </Link>
                            {farmer.aadhaarName && farmer.phoneNumber ? (
                              <span className="block text-xs text-muted-foreground tabular-nums">
                                {farmer.phoneNumber}
                              </span>
                            ) : null}
                            {!farmer.onboardedAt ? (
                              <Badge variant="secondary" className="mt-1">Details missing</Badge>
                            ) : null}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        {farmer.village || farmer.mandal ? (
                          <>
                            {farmer.village ?? '—'}
                            <span className="block text-xs text-muted-foreground">
                              {farmer.mandal ? `${farmer.mandal} mandal` : ''}
                            </span>
                          </>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {farmer.farmSizeAcres ? (
                          <>
                            {formatPrice(farmer.farmSizeAcres)} ac
                            <span className="block text-xs text-muted-foreground">
                              {farmer.cocoaTreeCount?.toLocaleString('en-IN') ?? '—'} trees
                            </span>
                          </>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="max-w-72 min-w-52 whitespace-normal">
                        {farmer.defaultAddress ? (
                          <>
                            <span className="text-xs font-medium tracking-wide text-muted-foreground">
                              {farmer.defaultAddressLabel?.toUpperCase()}
                            </span>
                            <span className="block">{farmer.defaultAddress}</span>
                            {farmer.addressCount > 1 ? (
                              <span className="block text-xs text-muted-foreground">
                                +{farmer.addressCount - 1} more saved
                              </span>
                            ) : null}
                          </>
                        ) : (
                          <span className="text-muted-foreground">No saved address</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {farmer.quoteCount} · {farmer.dealCount}
                        <span className="block text-xs text-muted-foreground">
                          {farmer.lastQuoteAt ? `Last ${formatSubmittedAt(farmer.lastQuoteAt)}` : 'No quotes yet'}
                        </span>
                      </TableCell>
                      <TableCell className="tabular-nums">{formatSubmittedAt(farmer.signedUpAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {data ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-muted-foreground tabular-nums">
                    Showing {data.offset + 1}–{data.offset + farmers.length} of {data.total}
                  </p>
                  {data.offset > 0 || data.hasMore ? (
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={data.offset === 0}
                        onClick={() => setOffset(Math.max(0, data.offset - data.limit))}
                      >
                        Previous
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!data.hasMore}
                        onClick={() => setOffset(data.offset + data.limit)}
                      >
                        Next
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>
    </section>
  )
}
