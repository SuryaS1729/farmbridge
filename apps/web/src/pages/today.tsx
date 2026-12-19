import {
  ArrowsClockwiseIcon,
  BankIcon,
  CalendarBlankIcon,
  CaretRightIcon,
  CheckCircleIcon,
  ClipboardTextIcon,
  MapPinIcon,
  ScalesIcon,
  TruckIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'

import { PriceHistoryCard } from '@/components/price-history-card'
import { RefreshStatus } from '@/components/refresh-status'
import { TodayPriceCard } from '@/components/today-price-card'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { getErrorMessage } from '@/lib/api'
import { defaultDealListQueryOptions, type DealsSearch } from '@/lib/deals'
import { formatDateForIndia, greetingForIndia } from '@/lib/format'
import { defaultOfferQueueQueryOptions, type QuotesSearch } from '@/lib/offers'
import { todayPriceQueryOptions } from '@/lib/price'
import { useNow } from '@/lib/use-now'
import { cn } from '@/lib/utils'

type TaskIcon = typeof TruckIcon

type Task = {
  count: number
  label: string
  hint: string
  icon: TaskIcon
  urgent?: boolean
  /** The list that shows exactly these items. */
  link: { to: '/quotes'; search: QuotesSearch } | { to: '/deals'; search: DealsSearch }
}

type PulseLink =
  | { to: '/quotes'; search?: QuotesSearch }
  | { to: '/deals'; search?: DealsSearch }
  | { to: '/dispatch' }

function plural(count: number, one: string, many: string) {
  return count === 1 ? one : many
}

function PulseTile({
  label,
  count,
  hint,
  icon: Icon,
  urgent = false,
  link,
}: {
  label: string
  count: number | null
  hint: string
  icon: TaskIcon
  urgent?: boolean
  link: PulseLink
}) {
  const className = cn(
    'group/tile flex flex-col justify-between rounded-xl bg-card p-4 shadow-xs ring-1 transition-colors outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50',
    urgent ? 'ring-destructive/35 hover:bg-destructive/[0.04]' : 'ring-foreground/10',
  )
  const content = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <Icon
          className={cn('size-4 shrink-0', urgent ? 'text-destructive' : 'text-muted-foreground')}
          aria-hidden
        />
      </div>
      <div className="mt-2.5 flex items-baseline justify-between gap-2">
        <span
          className={cn(
            'font-heading text-3xl leading-none font-semibold tabular-nums',
            urgent ? 'text-destructive' : count === 0 ? 'text-muted-foreground' : 'text-foreground',
          )}
        >
          {count === null ? '—' : count}
        </span>
        <CaretRightIcon
          className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-all group-hover/tile:translate-x-0.5 group-hover/tile:opacity-100"
          aria-hidden
        />
      </div>
      <span className={cn('mt-1.5 truncate text-xs tabular-nums', urgent ? 'text-destructive' : 'text-muted-foreground')}>
        {hint}
      </span>
    </>
  )

  if (link.to === '/dispatch') {
    return (
      <Link to="/dispatch" className={className}>
        {content}
      </Link>
    )
  }
  if (link.to === '/quotes') {
    return (
      <Link to="/quotes" search={link.search ?? {}} className={className}>
        {content}
      </Link>
    )
  }
  return (
    <Link to="/deals" search={link.search ?? {}} className={className}>
      {content}
    </Link>
  )
}

function TaskRow({ task, quiet = false }: { task: Task; quiet?: boolean }) {
  const Icon = task.icon
  const className = cn(
    'group/row flex items-center gap-3.5 px-6 py-3.5 transition-colors outline-none focus-visible:bg-muted/60',
    task.urgent ? 'bg-destructive/[0.03] hover:bg-destructive/[0.06]' : 'hover:bg-muted/50',
  )
  const content = (
    <>
      <span
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-lg',
          task.urgent
            ? 'bg-destructive/10 text-destructive'
            : quiet
              ? 'bg-muted/70 text-muted-foreground'
              : 'bg-muted text-foreground/80',
        )}
        aria-hidden
      >
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-foreground">{task.label}</span>
        <span className="block truncate text-xs text-muted-foreground">{task.hint}</span>
      </span>
      <span
        className={cn(
          'font-heading text-xl font-semibold tabular-nums',
          task.urgent ? 'text-destructive' : quiet ? 'text-muted-foreground' : 'text-foreground',
        )}
      >
        {task.count}
      </span>
      <CaretRightIcon
        className="size-4 shrink-0 text-muted-foreground transition-transform group-hover/row:translate-x-0.5"
        aria-hidden
      />
    </>
  )
  return (
    <li>
      {task.link.to === '/quotes' ? (
        <Link to="/quotes" search={task.link.search} className={className}>
          {content}
        </Link>
      ) : (
        <Link to="/deals" search={task.link.search} className={className}>
          {content}
        </Link>
      )}
    </li>
  )
}

function TaskCard({
  title,
  description,
  tasks,
  quiet = false,
}: {
  title: string
  description: string
  tasks: Task[]
  quiet?: boolean
}) {
  const totalCount = tasks.reduce((sum, task) => sum + task.count, 0)
  return (
    <Card className="gap-0 pb-0">
      <CardHeader className="pb-4">
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
        <CardAction>
          <Badge variant={quiet ? 'outline' : 'secondary'} className="tabular-nums">
            {totalCount} {plural(totalCount, 'item', 'items')}
          </Badge>
        </CardAction>
      </CardHeader>
      <ul className="divide-y border-t">
        {tasks.map((task) => (
          <TaskRow key={task.label} task={task} quiet={quiet} />
        ))}
      </ul>
    </Card>
  )
}

export function TodayPage() {
  const now = useNow()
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
        icon: WarningCircleIcon,
        urgent: true,
        link: { to: '/deals', search: { due: 'overdue' } },
      },
      {
        count: pickups.today,
        label: plural(pickups.today, 'Pickup today', 'Pickups today'),
        hint: 'Record the weight once collected',
        icon: TruckIcon,
        link: { to: '/deals', search: { due: 'today' } },
      },
    )
  }
  if (quotes) {
    yourTasks.push({
      count: quotes.pending,
      label: plural(quotes.pending, 'Quote to review', 'Quotes to review'),
      hint: 'Accept or reject before they expire',
      icon: ClipboardTextIcon,
      link: { to: '/quotes', search: {} },
    })
    farmerTasks.push({
      count: quotes.invalid_needs_revision,
      label: plural(quotes.invalid_needs_revision, 'Quote needs a new price', 'Quotes need a new price'),
      hint: 'Below today’s base price after it went up',
      icon: ArrowsClockwiseIcon,
      link: { to: '/quotes', search: { status: 'invalid_needs_revision' } },
    })
  }
  if (deals) {
    yourTasks.push(
      {
        count: deals.to_schedule,
        label: plural(deals.to_schedule, 'Pickup to schedule', 'Pickups to schedule'),
        hint: 'Accepted without a pickup date',
        icon: CalendarBlankIcon,
        link: { to: '/deals', search: { stage: 'to_schedule' } },
      },
      {
        count: deals.to_inspect,
        label: plural(deals.to_inspect, 'Collection to inspect', 'Collections to inspect'),
        hint: 'Record the accepted weight',
        icon: ScalesIcon,
        link: { to: '/deals', search: { stage: 'to_inspect' } },
      },
      {
        count: deals.awaiting_payment,
        label: plural(deals.awaiting_payment, 'Farmer to pay', 'Farmers to pay'),
        hint: 'Send the money, then record it',
        icon: BankIcon,
        link: { to: '/deals', search: { stage: 'awaiting_payment' } },
      },
    )
    farmerTasks.push({
      count: deals.needs_location,
      label: plural(deals.needs_location, 'Deal without a pickup location', 'Deals without a pickup location'),
      hint: 'Call the farmer to add it in the app',
      icon: MapPinIcon,
      link: { to: '/deals', search: { stage: 'needs_location' } },
    })
  }
  const openTasks = yourTasks.filter((task) => task.count > 0)
  const waitingTasks = farmerTasks.filter((task) => task.count > 0)
  // Never say "all done" unless both lists actually loaded.
  const countsLoaded = Boolean(quotes && deals)
  const pickupsDueTotal = pickups ? pickups.overdue + pickups.today : null
  const priceUnpublished = Boolean(today && !today.price)

  return (
    <section className="mx-auto grid w-full max-w-7xl flex-1 content-start gap-6 px-4 py-8 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="font-heading text-2xl">{greetingForIndia(now)}</h1>
          <p className="text-sm text-muted-foreground tabular-nums">
            {today
              ? `Operations overview for ${formatDateForIndia(today.businessDate)}.`
              : 'Operations overview for today.'}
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

      {priceUnpublished && today ? <TodayPriceCard today={today} /> : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <PulseTile
          label="Quotes to review"
          count={quotes ? quotes.pending : null}
          hint={
            quotes
              ? quotes.pending > 0
                ? 'Waiting for accept or reject'
                : 'Queue is clear'
              : 'Loading…'
          }
          icon={ClipboardTextIcon}
          link={{ to: '/quotes' }}
        />
        <PulseTile
          label="Pickups due"
          count={pickupsDueTotal}
          hint={
            pickups
              ? pickups.overdue > 0
                ? `${pickups.overdue} overdue · ${pickups.today} today`
                : pickups.today > 0
                  ? 'Scheduled for today · open Dispatch'
                  : 'No pickups due today'
              : 'Loading…'
          }
          icon={TruckIcon}
          urgent={Boolean(pickups && pickups.overdue > 0)}
          link={{ to: '/dispatch' }}
        />
        <PulseTile
          label="To inspect"
          count={deals ? deals.to_inspect : null}
          hint={
            deals
              ? deals.to_inspect > 0
                ? 'Collected · record accepted weight'
                : 'None waiting at godown'
              : 'Loading…'
          }
          icon={ScalesIcon}
          link={{ to: '/deals', search: { stage: 'to_inspect' } }}
        />
        <PulseTile
          label="To pay"
          count={deals ? deals.awaiting_payment : null}
          hint={
            deals
              ? deals.awaiting_payment > 0
                ? 'Inspected · awaiting payout'
                : 'All payouts settled'
              : 'Loading…'
          }
          icon={BankIcon}
          link={{ to: '/deals', search: { stage: 'awaiting_payment' } }}
        />
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="grid gap-6 lg:col-span-7">
          {openTasks.length > 0 ? (
            <TaskCard title="Needs you" description="Most urgent first." tasks={openTasks} />
          ) : countsLoaded ? (
            <Card>
              <CardContent className="flex items-start gap-3.5 py-2">
                <CheckCircleIcon weight="fill" className="mt-0.5 size-6 shrink-0 text-primary" aria-hidden />
                <div className="grid gap-0.5">
                  <p className="font-medium text-foreground">All caught up</p>
                  <p className="text-sm text-muted-foreground">
                    No quotes to review, no pickups due today, and no farmers waiting to be paid.
                  </p>
                </div>
              </CardContent>
            </Card>
          ) : !loadError ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">Loading tasks…</CardContent>
            </Card>
          ) : null}

          {waitingTasks.length > 0 ? (
            <TaskCard
              title="Waiting on farmers"
              description="These move forward once the farmer acts in the app."
              tasks={waitingTasks}
              quiet
            />
          ) : null}
        </div>

        <div className="lg:col-span-5">
          {today?.price ? <TodayPriceCard today={today} includeHistory /> : <PriceHistoryCard />}
        </div>
      </div>
    </section>
  )
}
