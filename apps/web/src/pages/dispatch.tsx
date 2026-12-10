import { CopyIcon, DownloadSimpleIcon, PhoneIcon } from '@phosphor-icons/react'
import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useMemo, useState } from 'react'

import { FarmerAvatar } from '@/components/farmer-avatar'
import { RefreshStatus } from '@/components/refresh-status'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { apiRequest, getErrorMessage } from '@/lib/api'
import { downloadCsv, formatDateForIndia } from '@/lib/format'
import { queryKeys } from '@/lib/queries'
import { toastError, toastSuccess } from '@/lib/toast'

type DispatchRange = 'overdue' | 'today' | 'upcoming' | 'all'

type DispatchStop = {
  id: string
  farmerUserId: string
  farmerName: string | null
  farmerPhoneNumber: string | null
  farmerAvatarUrl: string | null
  farmerVillage: string | null
  farmerMandal: string | null
  pickupScheduledOn: string | null
  pickupLocation: string | null
  quantityKg: string
  quantityQuintals: string
  offeredPricePerKg: string
  moisturePercent: string
  beanCountPer100g: string
  isOverdue: boolean
  isToday: boolean
}

type DispatchResponse = {
  businessDate: string
  range: DispatchRange
  totalStops: number
  stops: DispatchStop[]
}

const rangeLabels: Record<DispatchRange, string> = {
  today: 'Today',
  overdue: 'Overdue',
  upcoming: 'Upcoming',
  all: 'All scheduled',
}

export function dispatchQueryOptions(range: DispatchRange = 'today') {
  return queryOptions({
    queryKey: queryKeys.dispatch({ range }),
    queryFn: ({ signal }) =>
      apiRequest<DispatchResponse>(`/api/admin/dispatch?range=${range}`, { signal }),
    refetchInterval: 60_000,
  })
}

export function DispatchPage() {
  const [range, setRange] = useState<DispatchRange>('today')
  const query = useQuery({
    ...dispatchQueryOptions(range),
    placeholderData: keepPreviousData,
  })

  const data = query.data
  const stops = useMemo(() => data?.stops ?? [], [data])

  // Group stops by pickup date, then mandal for clean driver routing.
  const grouped = useMemo(() => {
    const map = new Map<string, { date: string; mandal: string; totalKg: number; stops: DispatchStop[] }>()
    for (const stop of stops) {
      const date = stop.pickupScheduledOn ?? 'Unscheduled'
      const mandal = stop.farmerMandal ?? 'Unspecified mandal'
      const key = `${date}::${mandal}`
      let group = map.get(key)
      if (!group) {
        group = { date, mandal, totalKg: 0, stops: [] }
        map.set(key, group)
      }
      group.stops.push(stop)
      group.totalKg += Number(stop.quantityKg) || 0
    }
    return Array.from(map.values())
  }, [stops])

  function exportCsv() {
    if (!stops.length) return
    downloadCsv(
      `farmbridge-dispatch-${range}-${data?.businessDate ?? 'manifest'}.csv`,
      [
        'Pickup Date',
        'Mandal',
        'Village',
        'Farmer',
        'Phone',
        'Pickup Location',
        'Expected (quintals)',
        'Price (INR/kg)',
        'Moisture (%)',
        'Bean Count',
      ],
      stops.map((s) => [
        s.pickupScheduledOn ? formatDateForIndia(s.pickupScheduledOn) : '',
        s.farmerMandal ?? '',
        s.farmerVillage ?? '',
        s.farmerName ?? '',
        s.farmerPhoneNumber ?? '',
        s.pickupLocation ?? '',
        s.quantityQuintals,
        s.offeredPricePerKg,
        s.moisturePercent,
        s.beanCountPer100g,
      ]),
    )
    toastSuccess(`Exported ${stops.length} pickup stops to CSV.`)
  }

  async function copyDriverManifest() {
    if (!stops.length) return
    const lines: string[] = [
      `Farmbridge Pickup Manifest (${rangeLabels[range]} · ${data ? formatDateForIndia(data.businessDate) : ''})`,
      '',
    ]
    for (const group of grouped) {
      lines.push(
        `=== ${group.date === 'Unscheduled' ? group.date : formatDateForIndia(group.date)} · ${group.mandal} (${(group.totalKg / 100).toFixed(2)} qtl) ===`,
      )
      for (const [idx, s] of group.stops.entries()) {
        lines.push(
          `${idx + 1}. ${s.farmerName ?? 'Farmer'} (${s.farmerPhoneNumber ?? 'No phone'}) — ${s.quantityQuintals} qtl`,
        )
        lines.push(`   Village: ${s.farmerVillage ?? '—'} | Location: ${s.pickupLocation ?? '—'}`)
      }
      lines.push('')
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      toastSuccess('Driver manifest copied for WhatsApp.')
    } catch {
      toastError('Could not copy manifest. Try Export CSV instead.')
    }
  }

  return (
    <section className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="font-heading text-2xl">Pickup dispatch</h1>
          <p className="text-sm text-muted-foreground">
            Scheduled pickups grouped by date and mandal for driver coordination.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" disabled={stops.length === 0} onClick={() => void copyDriverManifest()}>
            <CopyIcon data-icon="inline-start" aria-hidden />
            Copy WhatsApp sheet
          </Button>
          <Button variant="outline" size="sm" disabled={stops.length === 0} onClick={exportCsv}>
            <DownloadSimpleIcon data-icon="inline-start" aria-hidden />
            Export CSV
          </Button>
          <RefreshStatus
            label="Refresh dispatch"
            updatedAt={query.dataUpdatedAt}
            refreshing={query.isFetching}
            onRefresh={() => void query.refetch()}
          />
        </div>
      </div>

      <div className="mb-6 flex flex-wrap gap-1" role="group" aria-label="Filter dispatch range" data-cuelume-emphasis="subtle">
        {(['today', 'overdue', 'upcoming', 'all'] as const).map((item) => (
          <Button
            key={item}
            size="sm"
            variant={range === item ? 'secondary' : 'ghost'}
            aria-pressed={range === item}
            data-cuelume-select=""
            onClick={() => setRange(item)}
          >
            {rangeLabels[item]}
          </Button>
        ))}
      </div>

      {query.isPending ? (
        <div className="flex min-h-32 items-center justify-center text-sm text-muted-foreground">
          Loading pickup manifest…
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
      ) : grouped.length === 0 ? (
        <Card>
          <CardContent className="flex min-h-32 items-center justify-center text-sm text-muted-foreground">
            No scheduled pickups in this range.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6">
          {grouped.map((group) => (
            <Card key={`${group.date}::${group.mandal}`}>
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
                  <span>{group.mandal}</span>
                  <Badge variant="outline" className="tabular-nums">
                    {group.date === 'Unscheduled' ? group.date : formatDateForIndia(group.date)}
                  </Badge>
                </CardTitle>
                <CardDescription className="tabular-nums">
                  {group.stops.length} {group.stops.length === 1 ? 'stop' : 'stops'} · Expected{' '}
                  {(group.totalKg / 100).toFixed(2)} quintals total
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Farmer</TableHead>
                      <TableHead>Village</TableHead>
                      <TableHead>Pickup location</TableHead>
                      <TableHead className="text-right">Expected qty</TableHead>
                      <TableHead className="text-right">Contact</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {group.stops.map((stop) => (
                      <TableRow key={stop.id}>
                        <TableCell>
                          <div className="flex items-center gap-2.5">
                            <FarmerAvatar
                              avatarUrl={stop.farmerAvatarUrl}
                              name={stop.farmerName}
                              size="sm"
                            />
                            <div>
                              <Link
                                to="/farmers/$farmerId"
                                params={{ farmerId: stop.farmerUserId }}
                                className="font-medium underline-offset-4 hover:underline"
                              >
                                {stop.farmerName ?? stop.farmerPhoneNumber ?? 'Unknown farmer'}
                              </Link>
                              {stop.isOverdue ? (
                                <Badge variant="destructive" className="ml-2">Overdue</Badge>
                              ) : null}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>{stop.farmerVillage ?? '—'}</TableCell>
                        <TableCell className="max-w-80 whitespace-pre-wrap">
                          {stop.pickupLocation ?? '—'}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          <span className="font-medium">{stop.quantityQuintals} qtl</span>
                          <span className="block text-xs text-muted-foreground">
                            ₹{stop.offeredPricePerKg}/kg
                          </span>
                        </TableCell>
                        <TableCell className="text-right">
                          {stop.farmerPhoneNumber ? (
                            <a
                              href={`tel:${stop.farmerPhoneNumber}`}
                              className={buttonVariants({ size: 'sm', variant: 'outline' })}
                            >
                              <PhoneIcon aria-hidden />
                              {stop.farmerPhoneNumber}
                            </a>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </section>
  )
}
