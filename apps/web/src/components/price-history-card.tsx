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
  { value: 'week', label: 'Week', phrase: 'this week' },
  { value: 'month', label: 'Month', phrase: 'this month' },
  { value: 'year', label: 'Year', phrase: 'this year' },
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
export function PriceHistoryCard() {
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

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-1">
          <CardTitle className="text-lg">Price history</CardTitle>
          <CardDescription className="tabular-nums">
            {change === null ? (
              'Published cocoa base price per kg.'
            ) : Math.abs(change) < 0.005 ? (
              `No change ${phrase}.`
            ) : (
              <span className={change > 0 ? 'text-primary' : 'text-destructive'}>
                {change > 0 ? '▲' : '▼'} {rupees(Math.abs(change))} (
                {((Math.abs(change) / first!.price) * 100).toFixed(1)}%) {phrase}
              </span>
            )}
            {prices.length > 1 ? (
              <span className="ml-3">
                High {rupees(Math.max(...prices))} · Low {rupees(Math.min(...prices))}
              </span>
            ) : null}
          </CardDescription>
        </div>
        <div className="flex gap-1" role="group" aria-label="Price history range" data-cuelume-emphasis="subtle">
          {RANGES.map((r) => (
            <Button
              key={r.value}
              size="sm"
              variant={range === r.value ? 'default' : 'outline'}
              aria-pressed={range === r.value}
              data-cuelume-select=""
              onClick={() => setRange(r.value)}
            >
              {r.label}
            </Button>
          ))}
        </div>
      </CardHeader>
      <CardContent>
        {query.isPending ? (
          <p className="py-16 text-center text-sm text-muted-foreground">Loading…</p>
        ) : query.isError ? (
          <div className="flex flex-col items-center gap-2 py-16 text-sm text-muted-foreground">
            {getErrorMessage(query.error)}
            <Button size="xs" variant="outline" onClick={() => void query.refetch()}>
              Try again
            </Button>
          </div>
        ) : data.length < 2 ? (
          <p className="py-16 text-center text-sm text-muted-foreground">
            Not enough published prices yet to chart {phrase}.
          </p>
        ) : (
          <ChartContainer config={chartConfig} className={cn('aspect-auto h-64 w-full')}>
            <AreaChart data={data} margin={{ left: 4, right: 12, top: 8 }}>
              <defs>
                <linearGradient id="fillPrice" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--color-price)" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="var(--color-price)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="date"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                minTickGap={32}
                tickFormatter={(value: string) => axisDate(value, range)}
              />
              <YAxis
                dataKey="price"
                tickLine={false}
                axisLine={false}
                width={64}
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
        )}
      </CardContent>
    </Card>
  )
}
