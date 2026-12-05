import { CaretRightIcon, CheckCircleIcon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'

import { PriceDialog } from '@/components/price-dialog'
import { PriceHistoryCard } from '@/components/price-history-card'
import { RefreshStatus } from '@/components/refresh-status'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { getErrorMessage } from '@/lib/api'
import { defaultDealListQueryOptions, type DealsSearch } from '@/lib/deals'
import { formatDateForIndia, formatPrice, greetingForIndia } from '@/lib/format'
import { defaultOfferQueueQueryOptions, type QuotesSearch } from '@/lib/offers'
import { todayPriceQueryOptions } from '@/lib/price'
import { useNow } from '@/lib/use-now'

type Task = {
  count: number
  label: string
  hint: string
  urgent?: boolean
  /** The list that shows exactly these items. */
  link: { to: '/quotes'; search: QuotesSearch } | { to: '/deals'; search: DealsSearch }
}

function plural(count: number, one: string, many: string) {
  return count === 1 ? one : many
}

function TaskRow({ task }: { task: Task }) {
  const className = 'flex items-center gap-4 px-6 py-3 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50'
  const content = (
    <>
      <span
        className={`min-w-10 text-right font-heading text-2xl tabular-nums ${task.urgent ? 'text-destructive' : ''}`}
      >
        {task.count}
      </span>
      <span className="flex-1">
        <span className="font-medium">{task.label}</span>
        <span className="block text-muted-foreground">{task.hint}</span>
      </span>
      <CaretRightIcon className="size-4 text-muted-foreground" aria-hidden />
    </>
  )
  return (
    <li>
      {task.link.to === '/quotes' ? (
        <Link to="/quotes" search={task.link.search} className={className}>{content}</Link>
      ) : (
        <Link to="/deals" search={task.link.search} className={className}>{content}</Link>
      )}
    </li>
  )
}

function TaskCard({ title, description, tasks }: { title: string; description: string; tasks: Task[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <ul className="divide-y border-t">
        {tasks.map((task) => (
          <TaskRow key={task.label} task={task} />
        ))}
      </ul>
    </Card>
  )
}

export function TodayPage() {
  const now = useNow()
  const [editingPrice, setEditingPrice] = useState(false)
  const priceQuery = useQuery(todayPriceQueryOptions)
  const offersQuery = useQuery(defaultOfferQueueQueryOptions)
  const dealsQuery = useQuery(defaultDealListQueryOptions)
  const today = priceQuery.data
  const quotes = offersQuery.data?.counts
  const deals = dealsQuery.data?.counts
  const pickups = dealsQuery.data?.pickupsDue

  const queries = [priceQuery, offersQuery, dealsQuery]
  const refreshing = queries.some((query) => query.isFetching)
  const loadError = queries.find((query) => query.error)?.error
  // The oldest of the three, so the time shown is true of everything on the page.
  const updatedAt = Math.min(...queries.map((query) => query.dataUpdatedAt))

  function refresh() {
    for (const query of queries) void query.refetch()
  }

  // Most urgent first. Tasks with nothing to do are left out.
  const yourTasks: Task[] = []
  const farmerTasks: Task[] = []
  if (deals && pickups) {
    yourTasks.push(
      {
        count: pickups.overdue,
        label: plural(pickups.overdue, 'Overdue pickup', 'Overdue pickups'),
        hint: 'Record the collection or reschedule',
        urgent: true,
        link: { to: '/deals', search: {} },
      },
      {
        count: pickups.today,
        label: plural(pickups.today, 'Pickup today', 'Pickups today'),
        hint: 'Record the weight once collected',
        link: { to: '/deals', search: {} },
      },
    )
  }
  if (quotes) {
    yourTasks.push({
      count: quotes.pending,
      label: plural(quotes.pending, 'Quote to review', 'Quotes to review'),
      hint: 'Accept or reject before they expire',
      link: { to: '/quotes', search: {} },
    })
    farmerTasks.push({
      count: quotes.invalid_needs_revision,
      label: plural(quotes.invalid_needs_revision, 'Quote needs a new price', 'Quotes need a new price'),
      hint: 'Below today’s base price after it went up',
      link: { to: '/quotes', search: { status: 'invalid_needs_revision' } },
    })
  }
  if (deals) {
    yourTasks.push({
      count: deals.to_schedule,
      label: plural(deals.to_schedule, 'Pickup to schedule', 'Pickups to schedule'),
      hint: 'Accepted without a pickup date',
      link: { to: '/deals', search: { stage: 'to_schedule' } },
    })
    farmerTasks.push({
      count: deals.needs_location,
      label: plural(deals.needs_location, 'Deal without a pickup location', 'Deals without a pickup location'),
      hint: 'Call the farmer to add it in the app',
      link: { to: '/deals', search: { stage: 'needs_location' } },
    })
  }
  const openTasks = yourTasks.filter((task) => task.count > 0)
  const waitingTasks = farmerTasks.filter((task) => task.count > 0)
  // Never say "all done" unless both lists actually loaded.
  const countsLoaded = Boolean(quotes && deals)

  return (
    <section className="mx-auto grid w-full max-w-4xl flex-1 content-start gap-6 px-4 py-8 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="font-heading text-2xl">{greetingForIndia(now)}</h1>
          <p className="text-sm text-muted-foreground tabular-nums">
            {today ? `Here’s what needs attention on ${formatDateForIndia(today.businessDate)}.` : 'Here’s what needs attention today.'}
          </p>
        </div>
        <RefreshStatus label="Refresh today" updatedAt={updatedAt} refreshing={refreshing} onRefresh={refresh} />
      </div>

      {loadError ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            Some of this page couldn’t be updated. {getErrorMessage(loadError)}
            <Button size="xs" variant="outline" disabled={refreshing} onClick={refresh}>
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {today ? (
        <Card size="sm" className={today.price ? undefined : 'ring-2 ring-destructive/50'}>
          <CardContent className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-muted-foreground">Today’s Cocoa price</h2>
              {today.price ? (
                <p className="tabular-nums">
                  <span className="font-heading text-2xl">₹{formatPrice(today.price.basePricePerKg)}</span> / kg
                  <span className="ml-3 text-muted-foreground">
                    ₹{formatPrice(today.price.basePricePerQuintal)} / quintal
                  </span>
                </p>
              ) : (
                <>
                  <p className="font-heading text-2xl">Not published yet</p>
                  <p className="text-muted-foreground">Farmers can’t submit quotes until you publish it.</p>
                </>
              )}
            </div>
            <Button variant={today.price ? 'outline' : 'default'} onClick={() => setEditingPrice(true)}>
              {today.price ? 'Edit price' : 'Publish price'}
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <PriceHistoryCard />

      {openTasks.length > 0 ? (
        <TaskCard title="Needs you" description="Most urgent first." tasks={openTasks} />
      ) : countsLoaded ? (
        <Card>
          <CardContent className="flex items-center gap-3">
            <CheckCircleIcon weight="fill" className="size-6 shrink-0 text-primary" aria-hidden />
            <p>No quotes to review, and no pickups to schedule or collect today.</p>
          </CardContent>
        </Card>
      ) : !loadError ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>
      ) : null}

      {waitingTasks.length > 0 ? (
        <TaskCard
          title="Waiting on farmers"
          description="These move forward once the farmer acts in the app."
          tasks={waitingTasks}
        />
      ) : null}

      {today ? <PriceDialog today={today} open={editingPrice} onOpenChange={setEditingPrice} /> : null}
    </section>
  )
}
