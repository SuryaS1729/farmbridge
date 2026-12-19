import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { getErrorMessage } from '@/lib/api'
import { formatDateForIndia } from '@/lib/format'
import { priceHistoryQueryOptions, type PriceHistoryRange } from '@/lib/price'
import { cn } from '@/lib/utils'

const RANGES: { value: PriceHistoryRange; label: string; phrase: string }[] = [
  { value: 'week', label: '1W', phrase: 'this week' },
  { value: 'month', label: '1M', phrase: 'this month' },
  { value: 'year', label: '1Y', phrase: 'this year' },
]

const chartConfig = {
  price: { label: 'Price per kg', color: 'var(--primary)' },
} satisfies ChartConfig

const rupees = (value: number) =>
  '₹' + new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)

/** "02-12" for a week or month, "Dec 25" across a year. */
function axisDate(isoDate: string, range: PriceHistoryRange) {
  if (range !== 'year') return formatDateForIndia(isoDate).slice(0, 5)
  return new Intl.DateTimeFormat('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(
    new Date(isoDate + 'T00:00:00Z'),
  )
}

/** Published cocoa prices over the last week, month or year, for setting today's price. */
export function PriceHistoryCard({ embedded = false }: { embedded?: boolean }) {
  const [range, setRange] = useState<PriceHistoryRange>('month')
  const query = useQuery(priceHistoryQueryOptions(range))
  const phrase = RANGES.find((r) => r.value === range)?.phrase ?? ''

  const data = (query.data?.points ?? []).map((point) => ({
    date: point.businessDate,
    price: Number(point.basePricePerKg),
  }))
  const prices = data.map((d) => d.price)
  const first = data[0]
  const last = data[data.length - 1]
  const change = first && last && data.length > 1 && first.price > 0 ? last.price - first.price : null

  const rangeToggle = (
    <div
      className="inline-flex shrink-0 items-center rounded-md border bg-muted/40 p-0.5"
      role="group"
      aria-label="Price history range"
      data-cuelume-emphasis="subtle"
    >
      {RANGES.map((r) => (
        <button
          key={r.value}
          type="button"
          aria-pressed={range === r.value}
          data-cuelume-select=""
          onClick={() => setRange(r.value)}
          className={cn(
            'rounded-sm px-2 py-0.5 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
            range === r.value
              ? 'bg-background text-foreground shadow-2xs'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {r.label}
        </button>
      ))}
    </div>
  )

  const summary = (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs tabular-nums">
      <span>
        {change === null ? (
          <span className="text-muted-foreground">Published cocoa base price per kg.</span>
        ) : Math.abs(change) < 0.005 ? (
          <span className="text-muted-foreground">No change {phrase}</span>
        ) : (
          <span className={change > 0 ? 'font-medium text-primary' : 'font-medium text-destructive'}>
            {change > 0 ? '▲' : '▼'} {rupees(Math.abs(change))} (
            {((Math.abs(change) / first!.price) * 100).toFixed(1)}%) {phrase}
          </span>
        )}
      </span>
      {prices.length > 1 ? (
        <span className="text-muted-foreground">
          High {rupees(Math.max(...prices))} · Low {rupees(Math.min(...prices))}
        </span>
      ) : null}
    </div>
  )

  const chartBody = query.isPending ? (
    <p className="py-12 text-center text-sm text-muted-foreground">Loading…</p>
  ) : query.isError ? (
    <div className="flex flex-col items-center gap-2 py-12 text-sm text-muted-foreground">
      {getErrorMessage(query.error)}
      <Button size="xs" variant="outline" onClick={() => void query.refetch()}>
        Try again
      </Button>
    </div>
  ) : data.length < 2 ? (
    <p className="py-12 text-center text-sm text-muted-foreground">
      Not enough published prices yet to chart {phrase}.
    </p>
  ) : (
    <ChartContainer config={chartConfig} className={cn('aspect-auto w-full', embedded ? 'h-44' : 'h-52')}>
      <AreaChart data={data} margin={{ left: 0, right: 8, top: 6, bottom: 0 }}>
        <defs>
          <linearGradient id="fillPrice" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--color-price)" stopOpacity={0.28} />
            <stop offset="95%" stopColor="var(--color-price)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="date"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={36}
          tickFormatter={(value: string) => axisDate(value, range)}
        />
        <YAxis
          dataKey="price"
          tickLine={false}
          axisLine={false}
          width={52}
          domain={['auto', 'auto']}
          tickFormatter={(value: number) => '₹' + value}
        />
        <ChartTooltip
          content={
            <ChartTooltipContent
              indicator="line"
              labelFormatter={(_, payload) => {
                const date = payload?.[0]?.payload?.date as string | undefined
                return date ? formatDateForIndia(date) : ''
              }}
              formatter={(value) => (
                <span className="font-medium tabular-nums">{rupees(Number(value))} / kg</span>
              )}
            />
          }
        />
        <Area
          dataKey="price"
          type="monotone"
          stroke="var(--color-price)"
          strokeWidth={2}
          fill="url(#fillPrice)"
        />
      </AreaChart>
    </ChartContainer>
  )

  if (embedded) {
    return (
      <div className="grid gap-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Price history</h3>
          {rangeToggle}
        </div>
        {summary}
        {chartBody}
      </div>
    )
  }

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <CardTitle className="text-base">Price history</CardTitle>
          <CardDescription>Published cocoa base price per kg.</CardDescription>
        </div>
        {rangeToggle}
      </CardHeader>
      <CardContent className="gap-3">
        {summary}
        {chartBody}
      </CardContent>
    </Card>
  )
}
