import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'

import { RefreshStatus } from '@/components/refresh-status'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { apiRequest, getErrorMessage } from '@/lib/api'
import { formatSubmittedAt } from '@/lib/format'
import { queryKeys } from '@/lib/queries'

type AuditCategory = 'all' | 'offers' | 'bank' | 'prices'

type AuditEntry = {
  id: string
  category: 'offers' | 'bank' | 'prices'
  eventType: string
  actorType: string
  actorId: string | null
  farmerUserId: string | null
  farmerName: string | null
  farmerPhoneNumber: string | null
  summary: string
  reason: string | null
  createdAt: string
}

type AuditLogsResponse = {
  category: AuditCategory
  limit: number
  offset: number
  hasMore: boolean
  entries: AuditEntry[]
}

const categoryLabels: Record<AuditCategory, string> = {
  all: 'All events',
  offers: 'Quotes & deals',
  bank: 'Bank details & reveals',
  prices: 'Daily prices',
}

export function auditLogsQueryOptions(category: AuditCategory = 'all', offset = 0) {
  const params: Record<string, string> = { category }
  if (offset > 0) params.offset = String(offset)
  return queryOptions({
    queryKey: queryKeys.auditLogs(params),
    queryFn: ({ signal }) =>
      apiRequest<AuditLogsResponse>('/api/admin/audit-logs?' + new URLSearchParams(params).toString(), {
        signal,
      }),
  })
}

export function AuditLogPage() {
  const [category, setCategory] = useState<AuditCategory>('all')
  const [offset, setOffset] = useState(0)

  const query = useQuery({
    ...auditLogsQueryOptions(category, offset),
    placeholderData: keepPreviousData,
  })
  const data = query.data
  const entries = data?.entries ?? []

  return (
    <section className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="font-heading text-2xl">Audit log</h1>
          <p className="text-sm text-muted-foreground">
            Recorded quote/deal transitions, bank account changes &amp; reveals, and daily price revisions.
          </p>
        </div>
        <RefreshStatus
          label="Refresh audit log"
          updatedAt={query.dataUpdatedAt}
          refreshing={query.isFetching}
          onRefresh={() => void query.refetch()}
        />
      </div>

      <Card>
        <CardContent className="grid gap-4">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Filter audit category" data-cuelume-emphasis="subtle">
            {(['all', 'offers', 'bank', 'prices'] as const).map((item) => (
              <Button
                key={item}
                size="sm"
                variant={category === item ? 'secondary' : 'ghost'}
                aria-pressed={category === item}
                data-cuelume-select=""
                onClick={() => {
                  setCategory(item)
                  setOffset(0)
                }}
              >
                {categoryLabels[item]}
              </Button>
            ))}
          </div>

          {query.isPending ? (
            <div className="flex min-h-32 items-center justify-center text-sm text-muted-foreground">
              Loading audit trail…
            </div>
          ) : query.isError ? (
            <Alert variant="destructive">
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                {getErrorMessage(query.error)}
                <Button size="xs" variant="outline" onClick={() => void query.refetch()}>
                  Try again
                </Button>
              </AlertDescription>
            </Alert>
          ) : entries.length === 0 ? (
            <div className="flex min-h-32 items-center justify-center border border-dashed text-sm text-muted-foreground">
              No audit events recorded yet.
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>When</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Event</TableHead>
                    <TableHead>Farmer</TableHead>
                    <TableHead>Actor</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {entries.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell className="tabular-nums text-xs text-muted-foreground">
                        {formatSubmittedAt(entry.createdAt)}
                      </TableCell>
                      <TableCell>
                        <Badge variant={entry.category === 'bank' ? 'secondary' : 'outline'}>
                          {categoryLabels[entry.category]}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-md whitespace-normal">
                        <span className="font-medium capitalize">{entry.summary}</span>
                        {entry.reason ? (
                          <span className="block text-xs text-muted-foreground">{entry.reason}</span>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        {entry.farmerUserId ? (
                          <Link
                            to="/farmers/$farmerId"
                            params={{ farmerId: entry.farmerUserId }}
                            className="underline-offset-4 hover:underline"
                          >
                            {entry.farmerName ?? entry.farmerPhoneNumber ?? 'Farmer'}
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-xs">
                          {entry.actorType}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {data && (data.offset > 0 || data.hasMore) ? (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-muted-foreground tabular-nums">
                    Showing {data.offset + 1}–{data.offset + entries.length}
                  </p>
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
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>
    </section>
  )
}
