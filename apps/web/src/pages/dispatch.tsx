import {
  ArrowSquareOutIcon,
  CopyIcon,
  DownloadSimpleIcon,
  MapPinIcon,
  PaperPlaneTiltIcon,
  PhoneIcon,
  TruckIcon,
  UsersIcon,
} from '@phosphor-icons/react'
import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useMemo, useState } from 'react'

import { DriversRosterSheet } from '@/components/drivers-roster-sheet'
import { FarmerAvatar } from '@/components/farmer-avatar'
import { RefreshStatus } from '@/components/refresh-status'
import { SendToDriverDialog } from '@/components/send-to-driver-dialog'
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
import type { PickupRescheduleRequest } from '@/lib/deals'
import {
  driversQueryOptions,
  resolvePreviewMapsLink,
  type ActiveDispatchSummary,
  type DispatchStopPreview,
} from '@/lib/drivers'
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
  pickupLatitude: string | null
  pickupLongitude: string | null
  pickupMapsUrl: string | null
  quantityKg: string
  quantityQuintals: string
  offeredPricePerKg: string
  moisturePercent: string
  beanCountPer100g: string
  isOverdue: boolean
  isToday: boolean
  dispatch: ActiveDispatchSummary | null
  rescheduleRequest: PickupRescheduleRequest | null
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

function toStopPreview(stop: DispatchStop): DispatchStopPreview {
  return {
    dealId: stop.id,
    farmerName: stop.farmerName,
    farmerPhoneNumber: stop.farmerPhoneNumber,
    farmerVillage: stop.farmerVillage,
    farmerMandal: stop.farmerMandal,
    pickupScheduledOn: stop.pickupScheduledOn,
    pickupLocation: stop.pickupLocation,
    pickupLatitude: stop.pickupLatitude,
    pickupLongitude: stop.pickupLongitude,
    pickupMapsUrl: stop.pickupMapsUrl,
    quantityKg: stop.quantityKg,
    quantityQuintals: stop.quantityQuintals,
    dispatch: stop.dispatch,
  }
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
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [rosterOpen, setRosterOpen] = useState(false)
  const [dialogState, setDialogState] = useState<{
    stops: DispatchStopPreview[]
    mode: 'dispatch' | 'resend'
    clearSelectionOnDone: boolean
  } | null>(null)

  const query = useQuery({
    ...dispatchQueryOptions(range),
    placeholderData: keepPreviousData,
  })
  const driversQuery = useQuery(driversQueryOptions(false))
  const activeDriverCount = driversQuery.data?.drivers.length

  const data = query.data
  const stops = useMemo(() => data?.stops ?? [], [data])

  const stopById = useMemo(() => new Map(stops.map((s) => [s.id, s])), [stops])
  const validSelectedIds = useMemo(
    () => selectedIds.filter((id) => stopById.has(id)),
    [selectedIds, stopById],
  )
  const selectedSet = useMemo(() => new Set(validSelectedIds), [validSelectedIds])
  const selectedStops = useMemo(
    () => validSelectedIds.map((id) => stopById.get(id)!),
    [validSelectedIds, stopById],
  )
  const selectedTotalKg = useMemo(
    () => selectedStops.reduce((sum, s) => sum + (Number(s.quantityKg) || 0), 0),
    [selectedStops],
  )

  const undispatchedCount = useMemo(
    () => stops.filter((s) => !s.dispatch).length,
    [stops],
  )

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

  function toggleStop(stopId: string) {
    setSelectedIds((current) => {
      const clean = current.filter((id) => stopById.has(id))
      return clean.includes(stopId) ? clean.filter((id) => id !== stopId) : [...clean, stopId]
    })
  }

  function toggleGroup(groupStops: DispatchStop[]) {
    const ids = groupStops.map((s) => s.id)
    const allSelected = ids.every((id) => selectedSet.has(id))
    setSelectedIds((current) => {
      const clean = current.filter((id) => stopById.has(id))
      if (allSelected) {
        const removeSet = new Set(ids)
        return clean.filter((id) => !removeSet.has(id))
      }
      const next = [...clean]
      for (const id of ids) {
        if (!next.includes(id)) next.push(id)
      }
      return next
    })
  }

  function switchRange(next: DispatchRange) {
    setRange(next)
    setSelectedIds([])
  }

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
        'Maps Link',
        'Expected (quintals)',
        'Driver',
        'Driver Phone',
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
        resolvePreviewMapsLink(s)?.url ?? '',
        s.quantityQuintals,
        s.dispatch?.driverName ?? '',
        s.dispatch?.driverPhoneNumber ?? '',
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
        const maps = resolvePreviewMapsLink(s)
        lines.push(
          `${idx + 1}. ${s.farmerName ?? 'Farmer'} (${s.farmerPhoneNumber ?? 'No phone'}) — ${s.quantityQuintals} qtl`,
        )
        lines.push(`   Village: ${s.farmerVillage ?? '—'} | Location: ${s.pickupLocation ?? '—'}`)
        if (maps) lines.push(`   ${maps.exact ? 'Maps' : 'Maps (approx)'}: ${maps.url}`)
      }
      lines.push('')
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      toastSuccess('Driver manifest copied for WhatsApp / Arattai.')
    } catch {
      toastError('Could not copy manifest. Try Export CSV instead.')
    }
  }

  return (
    <section className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="font-heading text-2xl">Pickup dispatch</h1>
          <p className="text-sm text-muted-foreground tabular-nums">
            Scheduled pickups grouped by date and mandal. Select stops to send a combined route to one driver.
            {stops.length > 0 && undispatchedCount > 0 ? (
              <span className="ml-1.5 font-medium text-foreground">
                · {undispatchedCount} of {stops.length} not yet sent
              </span>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setRosterOpen(true)}>
            <UsersIcon data-icon="inline-start" aria-hidden />
            Drivers
            {activeDriverCount !== undefined ? (
              <Badge variant="secondary" className="ml-1 tabular-nums">
                {activeDriverCount}
              </Badge>
            ) : null}
          </Button>
          <Button variant="outline" size="sm" disabled={stops.length === 0} onClick={() => void copyDriverManifest()}>
            <CopyIcon data-icon="inline-start" aria-hidden />
            Copy sheet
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

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filter dispatch range" data-cuelume-emphasis="subtle">
          {(['today', 'overdue', 'upcoming', 'all'] as const).map((item) => (
            <Button
              key={item}
              size="sm"
              variant={range === item ? 'secondary' : 'ghost'}
              aria-pressed={range === item}
              data-cuelume-select=""
              onClick={() => switchRange(item)}
            >
              {rangeLabels[item]}
            </Button>
          ))}
        </div>

        {selectedStops.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 border border-primary/30 bg-primary/5 px-3 py-1.5">
            <span className="text-xs font-medium tabular-nums">
              {selectedStops.length} {selectedStops.length === 1 ? 'stop' : 'stops'} selected ·{' '}
              {(selectedTotalKg / 100).toFixed(2).replace(/\.?0+$/, '')} qtl
            </span>
            <Button
              size="xs"
              onClick={() =>
                setDialogState({
                  stops: selectedStops.map(toStopPreview),
                  mode: 'dispatch',
                  clearSelectionOnDone: true,
                })
              }
            >
              <PaperPlaneTiltIcon data-icon="inline-start" aria-hidden />
              Send {selectedStops.length === 1 ? 'stop' : `${selectedStops.length} stops`} to driver
            </Button>
            <Button size="xs" variant="ghost" onClick={() => setSelectedIds([])}>
              Clear
            </Button>
          </div>
        ) : null}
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
          {grouped.map((group) => {
            const allGroupSelected = group.stops.every((s) => selectedSet.has(s.id))
            const someGroupSelected = !allGroupSelected && group.stops.some((s) => selectedSet.has(s.id))

            return (
              <Card key={`${group.date}::${group.mandal}`}>
                <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
                  <div className="grid gap-1">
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
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="xs"
                      variant={allGroupSelected ? 'secondary' : 'outline'}
                      onClick={() => toggleGroup(group.stops)}
                    >
                      {allGroupSelected
                        ? 'Unselect mandal'
                        : someGroupSelected
                          ? 'Select rest'
                          : `Select all (${group.stops.length})`}
                    </Button>
                    {group.stops.length > 1 ? (
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() =>
                          setDialogState({
                            stops: group.stops.map(toStopPreview),
                            mode: 'dispatch',
                            clearSelectionOnDone: false,
                          })
                        }
                      >
                        <PaperPlaneTiltIcon data-icon="inline-start" aria-hidden />
                        Send mandal
                      </Button>
                    ) : null}
                  </div>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10">
                          <span className="sr-only">Select stop</span>
                        </TableHead>
                        <TableHead>Farmer</TableHead>
                        <TableHead>Village &amp; location</TableHead>
                        <TableHead className="text-right">Expected qty</TableHead>
                        <TableHead>Driver</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {group.stops.map((stop) => {
                        const checked = selectedSet.has(stop.id)
                        const maps = resolvePreviewMapsLink(stop)
                        return (
                          <TableRow key={stop.id} data-state={checked ? 'selected' : undefined}>
                            <TableCell>
                              <input
                                type="checkbox"
                                aria-label={`Select pickup for ${stop.farmerName ?? 'farmer'}`}
                                checked={checked}
                                onChange={() => toggleStop(stop.id)}
                                className="size-4 cursor-pointer accent-primary"
                              />
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-2.5">
                                <FarmerAvatar
                                  avatarUrl={stop.farmerAvatarUrl}
                                  name={stop.farmerName}
                                  size="sm"
                                />
                                <div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Link
                                      to="/farmers/$farmerId"
                                      params={{ farmerId: stop.farmerUserId }}
                                      className="font-medium underline-offset-4 hover:underline"
                                    >
                                      {stop.farmerName ?? stop.farmerPhoneNumber ?? 'Unknown farmer'}
                                    </Link>
                                    {stop.isOverdue ? (
                                      <Badge variant="destructive">Overdue</Badge>
                                    ) : null}
                                    {stop.rescheduleRequest?.status === 'pending' ? (
                                      <Badge
                                        variant="outline"
                                        className="border-amber-500/50 text-amber-700 dark:text-amber-300"
                                      >
                                        Reschedule → {formatDateForIndia(stop.rescheduleRequest.requestedPickupDate)}
                                      </Badge>
                                    ) : null}
                                  </div>
                                  {stop.farmerPhoneNumber ? (
                                    <a
                                      href={`tel:${stop.farmerPhoneNumber}`}
                                      className="inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums underline-offset-4 hover:text-foreground hover:underline"
                                    >
                                      <PhoneIcon className="size-3" aria-hidden />
                                      {stop.farmerPhoneNumber}
                                    </a>
                                  ) : null}
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="max-w-80">
                              <div className="grid gap-0.5 text-sm">
                                {stop.farmerVillage ? (
                                  <span className="font-medium">{stop.farmerVillage}</span>
                                ) : null}
                                <span className="whitespace-pre-wrap text-xs text-muted-foreground">
                                  {stop.pickupLocation ?? '—'}
                                </span>
                                {maps ? (
                                  <a
                                    href={maps.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex w-fit items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline"
                                  >
                                    <MapPinIcon className="size-3" aria-hidden />
                                    {maps.exact ? 'Exact pin' : 'Maps'}
                                    <ArrowSquareOutIcon className="size-3" aria-hidden />
                                  </a>
                                ) : null}
                              </div>
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              <span className="font-medium">{stop.quantityQuintals} qtl</span>
                              <span className="block text-xs text-muted-foreground">
                                ₹{stop.offeredPricePerKg}/kg
                              </span>
                            </TableCell>
                            <TableCell>
                              {stop.dispatch ? (
                                <div className="grid gap-0.5 text-xs">
                                  <span className="inline-flex items-center gap-1 font-medium">
                                    <TruckIcon className="size-3.5 text-primary" aria-hidden />
                                    {stop.dispatch.driverName}
                                  </span>
                                  {stop.dispatch.driverReport ? (
                                    <Badge className="w-fit text-[10px] tabular-nums">
                                      Reported {stop.dispatch.driverReport.weightQuintals} qtl
                                    </Badge>
                                  ) : stop.dispatch.isStale ? (
                                    <Badge variant="destructive" className="w-fit text-[10px]">
                                      Update needed
                                    </Badge>
                                  ) : (
                                    <span className="text-muted-foreground tabular-nums">
                                      {stop.dispatch.vehicleNumber ?? stop.dispatch.driverPhoneNumber}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-xs text-muted-foreground">Not sent</span>
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                {stop.dispatch?.isStale ? (
                                  <Button
                                    size="sm"
                                    variant="destructive"
                                    onClick={() =>
                                      setDialogState({
                                        stops: [toStopPreview(stop)],
                                        mode: 'resend',
                                        clearSelectionOnDone: false,
                                      })
                                    }
                                  >
                                    <PaperPlaneTiltIcon aria-hidden />
                                    Update
                                  </Button>
                                ) : stop.dispatch ? (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                      setDialogState({
                                        stops: [toStopPreview(stop)],
                                        mode: 'resend',
                                        clearSelectionOnDone: false,
                                      })
                                    }
                                  >
                                    Resend
                                  </Button>
                                ) : (
                                  <Button
                                    size="sm"
                                    onClick={() =>
                                      setDialogState({
                                        stops: [toStopPreview(stop)],
                                        mode: 'dispatch',
                                        clearSelectionOnDone: false,
                                      })
                                    }
                                  >
                                    <PaperPlaneTiltIcon aria-hidden />
                                    Send
                                  </Button>
                                )}
                                <Link
                                  to="/deals"
                                  search={{ deal: stop.id }}
                                  className={buttonVariants({ size: 'sm', variant: 'ghost' })}
                                >
                                  Deal
                                </Link>
                              </div>
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      <DriversRosterSheet open={rosterOpen} onOpenChange={setRosterOpen} />

      <SendToDriverDialog
        open={dialogState !== null}
        onOpenChange={(open) => {
          if (!open) setDialogState(null)
        }}
        stops={dialogState?.stops ?? []}
        businessDate={data?.businessDate}
        mode={dialogState?.mode ?? 'dispatch'}
        onDispatched={() => {
          if (dialogState?.clearSelectionOnDone) {
            setSelectedIds([])
          }
        }}
      />
    </section>
  )
}
