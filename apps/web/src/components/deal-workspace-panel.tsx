import {
  ArrowSquareOutIcon,
  BankIcon,
  CalendarBlankIcon,
  CaretDownIcon,
  CaretLeftIcon,
  CaretRightIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockCountdownIcon,
  MapPinIcon,
  PaperPlaneTiltIcon,
  PhoneIcon,
  ScalesIcon,
  TruckIcon,
  WarningCircleIcon,
  XIcon,
} from '@phosphor-icons/react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'

import { BankDetailsPanel } from '@/components/bank-details-panel'
import { DatePicker } from '@/components/date-picker'
import { FarmerAvatar } from '@/components/farmer-avatar'
import { farmerLabel } from '@/components/farmer-cell'
import { SendToDriverDialog } from '@/components/send-to-driver-dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { apiRequest, getErrorMessage, resolveMediaUrl } from '@/lib/api'
import {
  dealDetailQueryOptions,
  stageLabels,
  workStage,
  type AdminDeal,
  type DealPayment,
  type PaymentMethod,
  type PaymentSummary,
} from '@/lib/deals'
import {
  resolvePreviewMapsLink,
  staleReasonSummary,
  type DispatchStopPreview,
} from '@/lib/drivers'
import {
  convertWeightInput,
  formatDateForIndia,
  formatPrice,
  formatRupees,
  formatSubmittedAt,
  indianDateToIso,
  payableFor,
  weightToKg,
} from '@/lib/format'
import { invalidateQueries, queryKeys } from '@/lib/queries'
import { toastSuccess } from '@/lib/toast'
import { formatPhone } from '@/pages/farmer-detail'

type DealStep = 'location' | 'pickup' | 'collection' | 'inspection' | 'payment'
type Unit = 'quintal' | 'kg'

type StepDefinition = {
  id: DealStep
  label: string
  icon: typeof MapPinIcon
}

const STEPS: readonly StepDefinition[] = [
  { id: 'location', label: 'Location', icon: MapPinIcon },
  { id: 'pickup', label: 'Pickup', icon: CalendarBlankIcon },
  { id: 'collection', label: 'Collect', icon: TruckIcon },
  { id: 'inspection', label: 'Inspect', icon: ScalesIcon },
  { id: 'payment', label: 'Pay', icon: BankIcon },
]

const METHOD_LABEL: Record<PaymentMethod, string> = {
  upi: 'UPI',
  bank_transfer: 'Bank transfer',
}

type DealEvent = {
  id: string
  eventType: string
  reason: string | null
  actorType: string
  createdAt: string
}

type DealEventsResponse = {
  dealId: string
  offerId: string
  events: DealEvent[]
}

type RecordPaymentResult = PaymentSummary & { dealStatus: 'open' | 'completed' }

function defaultStepForDeal(deal: AdminDeal): DealStep {
  const stage = workStage(deal)
  switch (stage) {
    case 'needs_location':
      return 'location'
    case 'to_schedule':
      return 'pickup'
    case 'awaiting_collection':
      return 'collection'
    case 'to_inspect':
      return 'inspection'
    case 'awaiting_payment':
    case 'completed':
      return 'payment'
    case 'cancelled':
    case 'closed':
      if (deal.acceptedWeightKg) return 'payment'
      if (deal.collectedOn) return 'inspection'
      if (deal.pickupScheduledOn) return 'collection'
      if (deal.pickupLocation) return 'pickup'
      return 'location'
  }
}

function isStepDone(deal: AdminDeal, step: DealStep): boolean {
  switch (step) {
    case 'location':
      return Boolean(deal.pickupLocation)
    case 'pickup':
      return Boolean(deal.pickupScheduledOn || deal.collectedOn)
    case 'collection':
      return Boolean(deal.collectedOn)
    case 'inspection':
      return Boolean(deal.acceptedWeightKg)
    case 'payment':
      return deal.status === 'completed' || deal.paymentStatus === 'paid'
  }
}

function isStepReachable(deal: AdminDeal, step: DealStep): boolean {
  if (isStepDone(deal, step)) return true
  const current = defaultStepForDeal(deal)
  if (step === current) return true
  // Recording collection without scheduling first is allowed once location exists.
  if (step === 'collection' && deal.status === 'open' && Boolean(deal.pickupLocation)) return true
  return false
}

function startingWeight(quintals: string | null, kg: string | null): { quantity: string; unit: Unit } {
  if (quintals && /^\d+(?:\.\d{1,2})?$/.test(quintals)) return { quantity: quintals, unit: 'quintal' }
  return { quantity: kg ? formatPrice(kg) : '', unit: 'kg' }
}

function formatEventTitle(eventType: string) {
  return eventType
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

function readyStatusLabel(readyOn: string, businessDate: string): string {
  if (!businessDate) return 'Ready on'
  if (readyOn === businessDate) return 'Ready today'
  return readyOn < businessDate ? 'Ready since' : 'Ready on'
}

/** Dedicated card for the farmer's ready date, kept separate from pickup location. */
function FarmerReadyBox({ readyOn, businessDate }: { readyOn: string; businessDate: string }) {
  const statusText = readyStatusLabel(readyOn, businessDate)
  return (
    <div className="flex items-center justify-between gap-3 border bg-muted/35 px-3.5 py-2.5 text-sm">
      <div className="grid gap-0.5">
        <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          Farmer ready
        </span>
        <span className="font-medium tabular-nums">
          {statusText} {formatDateForIndia(readyOn)}
        </span>
      </div>
      {businessDate && readyOn <= businessDate ? (
        <Badge variant="secondary" className="shrink-0">
          {readyOn === businessDate ? 'Today' : 'Ready now'}
        </Badge>
      ) : null}
    </div>
  )
}

function dealToStopPreview(deal: AdminDeal): DispatchStopPreview {
  return {
    dealId: deal.id,
    farmerName: deal.farmerName,
    farmerPhoneNumber: deal.farmerPhoneNumber,
    farmerVillage: deal.farmerVillage,
    farmerMandal: deal.farmerMandal,
    pickupScheduledOn: deal.pickupScheduledOn,
    pickupLocation: deal.pickupLocation,
    pickupLatitude: deal.pickupLatitude,
    pickupLongitude: deal.pickupLongitude,
    pickupMapsUrl: deal.pickupMapsUrl,
    quantityKg: deal.quantityKg,
    quantityQuintals: deal.quantityQuintals,
    dispatch: deal.dispatch,
  }
}

function PickupLocationBox({
  location,
  deal,
}: {
  location: string
  deal?: Pick<
    AdminDeal,
    'pickupLatitude' | 'pickupLongitude' | 'pickupMapsUrl' | 'pickupLocation' | 'farmerVillage' | 'farmerMandal'
  >
}) {
  const maps = deal ? resolvePreviewMapsLink(deal) : null
  return (
    <div className="grid gap-1 border bg-muted/35 px-3.5 py-2.5 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          Pickup location
        </span>
        {maps ? (
          <a
            href={maps.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline"
          >
            <MapPinIcon className="size-3.5" aria-hidden />
            {maps.exact ? 'Open exact pin' : 'Open in Maps'}
            <ArrowSquareOutIcon className="size-3" aria-hidden />
          </a>
        ) : null}
      </div>
      <p className="whitespace-pre-wrap">{location}</p>
    </div>
  )
}

function StepBar({
  deal,
  activeStep,
  onSelectStep,
}: {
  deal: AdminDeal
  activeStep: DealStep
  onSelectStep: (step: DealStep) => void
}) {
  const currentStep = defaultStepForDeal(deal)
  const stage = workStage(deal)

  return (
    <nav aria-label="Deal progress" className="grid grid-cols-5 gap-1 border-b bg-muted/30 px-4 py-3 sm:px-6">
      {STEPS.map((step, idx) => {
        const done = isStepDone(deal, step.id)
        const reachable = isStepReachable(deal, step.id)
        const selected = activeStep === step.id
        const isWaitingOnFarmer = step.id === 'location' && stage === 'needs_location'
        const isCurrent = step.id === currentStep && deal.status === 'open'

        return (
          <button
            key={step.id}
            type="button"
            disabled={!reachable}
            aria-current={selected ? 'step' : undefined}
            onClick={() => onSelectStep(step.id)}
            className={`group flex flex-col items-center gap-1 rounded-md px-1.5 py-1.5 text-center transition-colors ${
              selected
                ? 'bg-background shadow-xs ring-1 ring-border'
                : reachable
                  ? 'hover:bg-background/70'
                  : 'cursor-not-allowed opacity-45'
            }`}
          >
            <span
              className={`flex size-6 items-center justify-center rounded-full text-xs font-medium tabular-nums ${
                done
                  ? 'bg-primary text-primary-foreground'
                  : isWaitingOnFarmer
                    ? 'bg-destructive/15 text-destructive ring-1 ring-destructive/40'
                    : isCurrent
                      ? 'bg-foreground text-background'
                      : 'border bg-background text-muted-foreground'
              }`}
            >
              {done ? <CheckIcon weight="bold" className="size-3.5" aria-hidden /> : idx + 1}
            </span>
            <span
              className={`text-xs leading-tight ${
                selected ? 'font-medium text-foreground' : 'text-muted-foreground'
              }`}
            >
              {step.label}
            </span>
          </button>
        )
      })}
    </nav>
  )
}

function LocationStep({ deal, businessDate }: { deal: AdminDeal; businessDate: string }) {
  const hasLocation = Boolean(deal.pickupLocation)
  return (
    <div className="grid gap-4">
      <div className="grid gap-1">
        <h3 className="font-medium">1. Pickup location</h3>
        <p className="text-muted-foreground">
          {hasLocation
            ? 'Confirmed by the farmer for this deal.'
            : 'The farmer hasn’t added a pickup address yet. Once they add it in the app, you can schedule a pickup date.'}
        </p>
      </div>

      <FarmerReadyBox readyOn={deal.readyOn} businessDate={businessDate} />

      {hasLocation && deal.pickupLocation ? (
        <PickupLocationBox location={deal.pickupLocation} deal={deal} />
      ) : (
        <div className="grid gap-3 border border-dashed p-4">
          <div className="flex items-start gap-2.5 text-sm">
            <ClockCountdownIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            <div className="grid gap-1">
              <p className="font-medium">Waiting on farmer</p>
              <p className="text-xs text-muted-foreground">
                Call {farmerLabel(deal)} and ask them to open this deal in the app and pick their pickup address.
              </p>
            </div>
          </div>
          {deal.farmerPhoneNumber ? (
            <div>
              <a
                href={`tel:${deal.farmerPhoneNumber}`}
                className={buttonVariants({ size: 'sm' })}
              >
                <PhoneIcon aria-hidden />
                Call {formatPhone(deal.farmerPhoneNumber)}
              </a>
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}

function PickupStep({
  deal,
  businessDate,
  onSaved,
  onSkipToCollect,
}: {
  deal: AdminDeal
  businessDate: string
  onSaved: (message: string) => void
  onSkipToCollect: () => void
}) {
  const [pickupDate, setPickupDate] = useState(
    deal.pickupScheduledOn ? formatDateForIndia(deal.pickupScheduledOn) : '',
  )
  const [error, setError] = useState<string | null>(null)
  const readOnly = deal.status !== 'open' || Boolean(deal.collectedOn)

  const mutation = useMutation({
    mutationFn: (pickupScheduledOn: string) =>
      apiRequest(`/api/admin/deals/${deal.id}/pickup-date`, {
        method: 'POST',
        body: { pickupScheduledOn },
      }),
    onSuccess: () => invalidateQueries(queryKeys.deals, queryKeys.farmers),
  })

  async function submit() {
    const iso = indianDateToIso(pickupDate.trim())
    if (!iso) {
      setError('Pick the pickup date.')
      return
    }
    setError(null)
    try {
      await mutation.mutateAsync(iso)
      const formatted = formatDateForIndia(iso)
      toastSuccess(`Pickup set for ${formatted}. The farmer can see the date.`)
      onSaved(`Pickup scheduled for ${formatted}. Ready when the driver collects at the farm.`)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  const pickupIso = indianDateToIso(pickupDate.trim())
  const isOverdue =
    deal.stage === 'awaiting_collection' && deal.pickupScheduledOn && deal.pickupScheduledOn < businessDate
  const isToday =
    deal.stage === 'awaiting_collection' && deal.pickupScheduledOn && deal.pickupScheduledOn === businessDate

  return (
    <div className="grid gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="grid gap-1">
          <h3 className="font-medium">
            {deal.pickupScheduledOn ? '2. Pickup date' : '2. Schedule pickup'}
          </h3>
          <p className="text-muted-foreground">
            Set the date for the driver to collect cocoa from {farmerLabel(deal)}.
          </p>
        </div>
        {isOverdue ? (
          <Badge variant="destructive">Overdue</Badge>
        ) : isToday ? (
          <Badge>Today</Badge>
        ) : null}
      </div>

      {/* Separate boxes: Farmer ready above Pickup location */}
      <div className="grid gap-2.5">
        <FarmerReadyBox readyOn={deal.readyOn} businessDate={businessDate} />
        {deal.pickupLocation ? <PickupLocationBox location={deal.pickupLocation} deal={deal} /> : null}
      </div>

      {!readOnly && deal.dispatch ? (
        <Alert>
          <WarningCircleIcon aria-hidden />
          <AlertDescription>
            Driver <strong>{deal.dispatch.driverName}</strong> was already dispatched for this pickup. If you change the date, resend updated details from the Collect step.
          </AlertDescription>
        </Alert>
      ) : null}

      {readOnly ? (
        <p className="text-sm text-muted-foreground tabular-nums">
          {deal.pickupScheduledOn
            ? `Scheduled for ${formatDateForIndia(deal.pickupScheduledOn)}.`
            : 'Collected without a scheduled pickup date.'}
        </p>
      ) : (
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="workspace-pickup-date">Pickup date</Label>
            <DatePicker
              id="workspace-pickup-date"
              placeholder="Pick the pickup date"
              value={pickupDate}
              onChange={setPickupDate}
            />
            {pickupIso && pickupIso < deal.readyOn ? (
              <p className="text-xs font-medium text-destructive" role="status">
                This is before the farmer’s ready date ({formatDateForIndia(deal.readyOn)}). Check with them first.
              </p>
            ) : null}
          </div>
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending
                ? 'Saving…'
                : deal.pickupScheduledOn
                  ? 'Update pickup date'
                  : 'Save pickup date'}
            </Button>
            {!deal.pickupScheduledOn ? (
              <Button type="button" variant="ghost" size="sm" onClick={onSkipToCollect}>
                Already collected? Record now
              </Button>
            ) : null}
          </div>
        </form>
      )}
    </div>
  )
}

function RescheduleRequestCard({
  deal,
  onResolved,
}: {
  deal: AdminDeal
  onResolved: (message: string) => void
}) {
  const req = deal.rescheduleRequest
  const [approvedDate, setApprovedDate] = useState(
    req ? formatDateForIndia(req.requestedPickupDate) : '',
  )
  const [adminNote, setAdminNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  const approveMutation = useMutation({
    mutationFn: (body: { approvedPickupDate?: string; adminNote?: string | null }) =>
      apiRequest<{ pickupScheduledOn: string; activeDriverName: string | null }>(
        `/api/admin/deals/${deal.id}/reschedule-request/approve`,
        { method: 'POST', body },
      ),
    onSuccess: () => invalidateQueries(queryKeys.deals, queryKeys.farmers, queryKeys.dispatchAll),
  })

  const declineMutation = useMutation({
    mutationFn: (body: { adminNote?: string | null }) =>
      apiRequest(`/api/admin/deals/${deal.id}/reschedule-request/decline`, {
        method: 'POST',
        body,
      }),
    onSuccess: () => invalidateQueries(queryKeys.deals, queryKeys.farmers, queryKeys.dispatchAll),
  })

  if (!req || req.status !== 'pending' || deal.status !== 'open' || deal.collectedOn) return null

  const busy = approveMutation.isPending || declineMutation.isPending

  async function approve() {
    const iso = indianDateToIso(approvedDate.trim())
    if (!iso) {
      setError('Pick a valid pickup date to approve.')
      return
    }
    setError(null)
    try {
      const res = await approveMutation.mutateAsync({
        approvedPickupDate: iso,
        adminNote: adminNote.trim() || null,
      })
      const formatted = formatDateForIndia(res.pickupScheduledOn)
      toastSuccess(`Pickup rescheduled to ${formatted}.`)
      onResolved(
        res.activeDriverName
          ? `Pickup moved to ${formatted}. Driver ${res.activeDriverName} still has the old date — send updated details below.`
          : `Pickup moved to ${formatted}. The farmer can see the new date.`,
      )
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function decline() {
    setError(null)
    try {
      await declineMutation.mutateAsync({ adminNote: adminNote.trim() || null })
      toastSuccess('Reschedule request declined. Original pickup date kept.')
      onResolved(
        `Reschedule request declined. Pickup stays on ${formatDateForIndia(req!.currentPickupDate)}.`,
      )
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  return (
    <div className="grid gap-3 border border-amber-500/40 bg-amber-500/5 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <CalendarBlankIcon className="size-4 text-amber-600 dark:text-amber-400" aria-hidden />
            <span className="text-sm font-medium">Farmer requested a reschedule</span>
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            {formatDateForIndia(req.currentPickupDate)} →{' '}
            <strong className="text-foreground">{formatDateForIndia(req.requestedPickupDate)}</strong>
            {' · '}Requested {formatSubmittedAt(req.requestedAt)}
          </p>
        </div>
        <Badge variant="outline" className="border-amber-500/50 text-amber-700 dark:text-amber-300">
          Pending approval
        </Badge>
      </div>

      {req.reason ? (
        <p className="border bg-background px-3 py-2 text-xs">
          <strong className="text-foreground">Farmer’s reason:</strong>{' '}
          <span className="text-muted-foreground">{req.reason}</span>
        </p>
      ) : null}

      {deal.dispatch ? (
        <Alert>
          <WarningCircleIcon aria-hidden />
          <AlertDescription>
            Driver <strong>{deal.dispatch.driverName}</strong> ({formatPhone(deal.dispatch.driverPhoneNumber)}) was already dispatched for {formatDateForIndia(req.currentPickupDate)}. Approving will mark their dispatch as needing an update.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor={`reschedule-approve-date-${deal.id}`}>Date to approve</Label>
          <DatePicker
            id={`reschedule-approve-date-${deal.id}`}
            placeholder="Pick date"
            value={approvedDate}
            onChange={setApprovedDate}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`reschedule-admin-note-${deal.id}`}>
            Note for farmer <span className="text-muted-foreground">(optional)</span>
          </Label>
          <Input
            id={`reschedule-admin-note-${deal.id}`}
            maxLength={500}
            placeholder="e.g. Approved, or why declined"
            value={adminNote}
            onChange={(e) => setAdminNote(e.target.value)}
          />
        </div>
      </div>

      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" disabled={busy} onClick={() => void approve()}>
          {approveMutation.isPending
            ? 'Approving…'
            : `Approve ${approvedDate.trim() || formatDateForIndia(req.requestedPickupDate)}`}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void decline()}>
          {declineMutation.isPending ? 'Declining…' : 'Decline & keep date'}
        </Button>
      </div>
    </div>
  )
}

function DriverDispatchCard({
  deal,
  businessDate,
  onOpenDispatch,
}: {
  deal: AdminDeal
  businessDate: string
  onOpenDispatch: (mode: 'dispatch' | 'resend') => void
}) {
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [cancelError, setCancelError] = useState<string | null>(null)

  const cancelMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/admin/deals/${deal.id}/dispatch/cancel`, {
        method: 'POST',
        body: { reason: 'Cancelled by admin' },
      }),
    onSuccess: () => invalidateQueries(queryKeys.deals, queryKeys.dispatchAll),
  })

  if (deal.status !== 'open' || deal.collectedOn || !deal.pickupLocation) return null

  const dispatch = deal.dispatch
  const isToday = Boolean(deal.pickupScheduledOn && deal.pickupScheduledOn === businessDate)
  const isOverdue = Boolean(deal.pickupScheduledOn && deal.pickupScheduledOn < businessDate)

  async function handleCancelDispatch() {
    setCancelError(null)
    try {
      await cancelMutation.mutateAsync()
      setConfirmCancel(false)
      toastSuccess(`Dispatch for ${dispatch?.driverName ?? 'driver'} cancelled. Remember to inform them.`)
    } catch (requestError) {
      setCancelError(getErrorMessage(requestError))
    }
  }

  if (!dispatch) {
    return (
      <div className="grid gap-3 border border-primary/25 bg-primary/5 p-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="grid gap-0.5">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">Send pickup to driver</span>
              {isOverdue ? (
                <Badge variant="destructive">Overdue</Badge>
              ) : isToday ? (
                <Badge>Pickup today</Badge>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">
              Share location, Maps link, farmer phone, and {deal.quantityQuintals} qtl quantity via WhatsApp or copy for Arattai.
            </p>
          </div>
          <Button type="button" size="sm" onClick={() => onOpenDispatch('dispatch')}>
            <PaperPlaneTiltIcon data-icon="inline-start" aria-hidden />
            Send to driver
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="grid gap-3 border bg-muted/25 p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-medium">
              <TruckIcon className="size-4 text-primary" aria-hidden />
              {dispatch.driverName}
            </span>
            {dispatch.vehicleNumber ? (
              <Badge variant="outline" className="tabular-nums">
                {dispatch.vehicleNumber}
              </Badge>
            ) : null}
            {dispatch.otpLocked ? (
        <Alert variant="destructive">
          <WarningCircleIcon aria-hidden />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {dispatch.driverName} entered the wrong farmer pickup code 5 times. Resend details to issue a new pickup code, or record collection directly below.
            </span>
            <Button type="button" size="xs" variant="outline" onClick={() => onOpenDispatch('resend')}>
              Issue new code
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {dispatch.isStale ? (
              <Badge variant="destructive">Update needed</Badge>
            ) : (
              <Badge variant="secondary">Dispatched</Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            <a
              href={`tel:${dispatch.driverPhoneNumber}`}
              className="underline-offset-4 hover:text-foreground hover:underline"
            >
              {formatPhone(dispatch.driverPhoneNumber)}
            </a>
            {' · '}Sent {formatSubmittedAt(dispatch.dispatchedAt)}
            {dispatch.lastResentAt ? ` · Resent ${formatSubmittedAt(dispatch.lastResentAt)}` : ''}
          </p>
        </div>
        <a
          href={`tel:${dispatch.driverPhoneNumber}`}
          className={buttonVariants({ size: 'xs', variant: 'outline' })}
        >
          <PhoneIcon aria-hidden />
          Call driver
        </a>
      </div>

      {dispatch.instructions ? (
        <p className="border bg-background px-2.5 py-1.5 text-xs text-muted-foreground">
          <strong className="text-foreground">Note:</strong> {dispatch.instructions}
        </p>
      ) : null}

      {dispatch.otpLocked ? (
        <Alert variant="destructive">
          <WarningCircleIcon aria-hidden />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {dispatch.driverName} entered the wrong farmer pickup code 5 times. Resend details to issue a new pickup code, or record collection directly below.
            </span>
            <Button type="button" size="xs" variant="outline" onClick={() => onOpenDispatch('resend')}>
              Issue new code
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {dispatch.isStale ? (
        <Alert>
          <WarningCircleIcon aria-hidden />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>
              The {staleReasonSummary(dispatch.staleReasons)} changed after this was sent to {dispatch.driverName}.
            </span>
            <Button type="button" size="xs" onClick={() => onOpenDispatch('resend')}>
              Send updated details
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {cancelError ? (
        <p className="text-xs text-destructive" role="alert">
          {cancelError}
        </p>
      ) : null}

      {confirmCancel ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-xs">
          <span className="text-muted-foreground">
            Cancel dispatch to {dispatch.driverName}? Remember to let them know.
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="xs"
              variant="ghost"
              disabled={cancelMutation.isPending}
              onClick={() => setConfirmCancel(false)}
            >
              Keep
            </Button>
            <Button
              type="button"
              size="xs"
              variant="destructive"
              disabled={cancelMutation.isPending}
              onClick={() => void handleCancelDispatch()}
            >
              {cancelMutation.isPending ? 'Cancelling…' : 'Confirm cancel'}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5 border-t pt-2.5">
          {!dispatch.isStale ? (
            <Button type="button" size="xs" variant="outline" onClick={() => onOpenDispatch('resend')}>
              <PaperPlaneTiltIcon data-icon="inline-start" aria-hidden />
              Resend details
            </Button>
          ) : null}
          <Button type="button" size="xs" variant="outline" onClick={() => onOpenDispatch('dispatch')}>
            Reassign driver
          </Button>
          <Button
            type="button"
            size="xs"
            variant="ghost"
            className="ml-auto text-muted-foreground hover:text-destructive"
            onClick={() => setConfirmCancel(true)}
          >
            Cancel dispatch
          </Button>
        </div>
      )}
    </div>
  )
}

function CollectionStep({
  deal,
  businessDate,
  onSaved,
  onOpenDispatch,
}: {
  deal: AdminDeal
  businessDate: string
  onSaved: (message: string) => void
  onOpenDispatch: (mode: 'dispatch' | 'resend') => void
}) {
  const driverReport = !deal.collectedOn ? (deal.dispatch?.driverReport ?? null) : null
  const initial = deal.collectedWeightKg
    ? startingWeight(deal.collectedWeightQuintals, deal.collectedWeightKg)
    : driverReport
      ? driverReport.unit === 'kg'
        ? { quantity: formatPrice(driverReport.weightKg), unit: 'kg' as Unit }
        : startingWeight(driverReport.weightQuintals, driverReport.weightKg)
      : { quantity: '', unit: 'quintal' as Unit }

  const [collectedOn, setCollectedOn] = useState(
    formatDateForIndia(deal.collectedOn ?? businessDate),
  )
  const [quantity, setQuantity] = useState(initial.quantity)
  const [quantityUnit, setQuantityUnit] = useState<Unit>(initial.unit)
  const [error, setError] = useState<string | null>(null)

  const lockedByInspection = Boolean(deal.acceptedWeightKg)
  const readOnly = deal.status !== 'open' || lockedByInspection

  const mutation = useMutation({
    mutationFn: (body: { collectedOn: string; quantity: string; quantityUnit: Unit }) =>
      apiRequest(`/api/admin/deals/${deal.id}/collection`, { method: 'POST', body }),
    onSuccess: () => invalidateQueries(queryKeys.deals, queryKeys.farmers, queryKeys.dispatchAll),
  })

  async function saveWeight(isoDate: string, nextQuantity: string, nextUnit: Unit) {
    setError(null)
    try {
      await mutation.mutateAsync({ collectedOn: isoDate, quantity: nextQuantity, quantityUnit: nextUnit })
      toastSuccess(`Collection from ${farmerLabel(deal)} saved.`)
      onSaved(
        'Collection recorded at the farm. Inspect the lot below once the truck arrives at the godown — or close for now.',
      )
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function submit() {
    const iso = indianDateToIso(collectedOn.trim())
    if (!iso) {
      setError('Pick the collection date.')
      return
    }
    const trimmed = quantity.trim()
    if (!trimmed) {
      setError('Enter the collected weight.')
      return
    }
    await saveWeight(iso, trimmed, quantityUnit)
  }

  const reportPhotoUrl = resolveMediaUrl(driverReport?.photoUrl)

  return (
    <div className="grid gap-4">
      <div className="grid gap-1">
        <h3 className="font-medium">
          {deal.collectedOn ? '3. Farm collection' : '3. Record farm collection'}
        </h3>
        <p className="text-muted-foreground">
          Enter what the driver weighed and collected at {farmerLabel(deal)}’s farm.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border bg-muted/35 px-3.5 py-2.5 text-sm tabular-nums">
        <span>
          <strong>Quoted:</strong> {deal.quantityQuintals} quintals
        </span>
        {deal.pickupScheduledOn ? (
          <span className="text-xs text-muted-foreground">
            Scheduled {formatDateForIndia(deal.pickupScheduledOn)}
          </span>
        ) : null}
      </div>

      <DriverDispatchCard deal={deal} businessDate={businessDate} onOpenDispatch={onOpenDispatch} />

      {driverReport && !readOnly ? (
        <div className="grid gap-3 border border-primary/35 bg-primary/5 p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="grid gap-0.5 tabular-nums">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-medium">
                  <CheckCircleIcon weight="fill" className="size-4 text-primary" aria-hidden />
                  {deal.dispatch?.driverName ?? 'Driver'} reported {driverReport.weightQuintals} qtl
                </span>
                {driverReport.otpVerified ? (
                  <Badge variant="secondary" className="text-[11px]">
                    Farmer code verified
                  </Badge>
                ) : null}
              </div>
              <span className="text-xs text-muted-foreground">
                {formatPrice(driverReport.weightKg)} kg · Reported {formatSubmittedAt(driverReport.reportedAt)} · Pre-filled below
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={mutation.isPending}
              onClick={() =>
                void saveWeight(
                  indianDateToIso(collectedOn.trim()) ?? businessDate,
                  driverReport.unit === 'kg'
                    ? formatPrice(driverReport.weightKg)
                    : driverReport.weightQuintals,
                  driverReport.unit,
                )
              }
            >
              {mutation.isPending ? 'Confirming…' : `Confirm ${driverReport.weightQuintals} qtl`}
            </Button>
          </div>
          {driverReport.note ? (
            <p className="text-xs text-muted-foreground">
              <strong className="text-foreground">Driver note:</strong> {driverReport.note}
            </p>
          ) : null}
          {reportPhotoUrl ? (
            <a
              href={reportPhotoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex w-fit items-center gap-2.5 border bg-background p-1.5 pr-3 text-xs"
            >
              <img
                src={reportPhotoUrl}
                alt="Driver uploaded scale photo"
                className="h-14 w-20 rounded-xs object-cover"
              />
              <span className="inline-flex items-center gap-1 font-medium text-primary group-hover:underline">
                View scale photo
                <ArrowSquareOutIcon className="size-3" aria-hidden />
              </span>
            </a>
          ) : null}
        </div>
      ) : null}

      {readOnly ? (
        <div className="grid gap-1 text-sm tabular-nums">
          <p>
            Collected <strong>{deal.collectedWeightQuintals} quintals</strong> on{' '}
            {deal.collectedOn ? formatDateForIndia(deal.collectedOn) : '—'}.
          </p>
          {lockedByInspection && deal.status === 'open' ? (
            <p className="text-xs text-muted-foreground">
              Inspection has already been recorded for this collection.
            </p>
          ) : null}
        </div>
      ) : (
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="workspace-collected-on">Collection date</Label>
            <DatePicker
              id="workspace-collected-on"
              placeholder="Pick the collection date"
              disableFuture
              value={collectedOn}
              onChange={setCollectedOn}
            />
          </div>
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="workspace-collected-weight">
                Collected weight{' '}
                <span className="text-muted-foreground">
                  ({quantityUnit === 'quintal' ? 'quintals' : 'kg'})
                </span>
              </Label>
              <div className="flex gap-1" role="group" aria-label="Weight unit" data-cuelume-emphasis="subtle">
                {(['quintal', 'kg'] as const).map((unit) => (
                  <Button
                    key={unit}
                    type="button"
                    size="xs"
                    variant={quantityUnit === unit ? 'default' : 'outline'}
                    aria-pressed={quantityUnit === unit}
                    data-cuelume-select=""
                    onClick={() => {
                      setQuantity((current) => convertWeightInput(current, quantityUnit, unit))
                      setQuantityUnit(unit)
                    }}
                  >
                    {unit === 'quintal' ? 'Quintals' : 'Kg'}
                  </Button>
                ))}
              </div>
            </div>
            <Input
              id="workspace-collected-weight"
              inputMode="decimal"
              placeholder={quantityUnit === 'quintal' ? `e.g. ${deal.quantityQuintals}` : 'e.g. 1250'}
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
            />
          </div>
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <div>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending
                ? 'Saving…'
                : deal.collectedOn
                  ? 'Save collection changes'
                  : 'Save collection'}
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}

const REJECTION_HEADER_RE = /^\d+(?:\.\d+)? kg not accepted(?:\n|$)/

/** Keeps line 1 of inspection notes synced with the unaccepted weight while preserving the admin's reason. */
function syncRejectionNote(currentNotes: string, nextRejectedKg: number): string {
  const withoutHeader = currentNotes.replace(REJECTION_HEADER_RE, '')
  if (nextRejectedKg <= 0) {
    return /^Reason:\s*$/.test(withoutHeader.trim()) ? '' : withoutHeader.trimStart()
  }
  const header = `${formatPrice(nextRejectedKg.toFixed(3))} kg not accepted`
  if (!withoutHeader.trim()) {
    return `${header}\nReason: `
  }
  return `${header}\n${withoutHeader}`
}

function InspectionStep({
  deal,
  onSaved,
}: {
  deal: AdminDeal
  onSaved: (message: string) => void
}) {
  // Starts from the collected weight: most lots are accepted whole.
  const initial = deal.acceptedWeightKg
    ? startingWeight(deal.acceptedWeightQuintals, deal.acceptedWeightKg)
    : startingWeight(deal.collectedWeightQuintals, deal.collectedWeightKg)

  const [quantity, setQuantity] = useState(initial.quantity)
  const [unit, setUnit] = useState<Unit>(initial.unit)
  const [notes, setNotes] = useState(deal.inspectionNotes ?? '')
  const [error, setError] = useState<string | null>(null)

  const hasPaid = deal.paymentStatus === 'part_paid' || deal.paymentStatus === 'paid'
  const readOnly = deal.status !== 'open' || hasPaid

  const mutation = useMutation({
    mutationFn: (body: { quantity: string; quantityUnit: Unit; notes: string }) =>
      apiRequest<{ payableAmount: string }>(`/api/admin/deals/${deal.id}/inspection`, {
        method: 'POST',
        body,
      }),
    onSuccess: () => invalidateQueries(queryKeys.deals, queryKeys.farmers),
  })

  const acceptedKg = weightToKg(quantity, unit)
  const collectedKg = deal.collectedWeightKg ?? '0'
  const tooMuch = acceptedKg !== null && Number(acceptedKg) > Number(collectedKg)
  const rejectedKg = acceptedKg !== null && !tooMuch ? Number(collectedKg) - Number(acceptedKg) : 0
  const payable = acceptedKg && !tooMuch ? payableFor(acceptedKg, deal.offeredPricePerKg) : null

  function handleWeightChange(nextQuantity: string, nextUnit: Unit = unit) {
    setQuantity(nextQuantity)
    const nextAcceptedKg = weightToKg(nextQuantity, nextUnit)
    if (nextAcceptedKg === null) return
    const nextAcceptedNum = Number(nextAcceptedKg)
    const collectedNum = Number(collectedKg)
    if (nextAcceptedNum <= 0 || nextAcceptedNum > collectedNum) return
    const nextRejected = collectedNum - nextAcceptedNum
    setNotes((current) => syncRejectionNote(current, nextRejected))
  }

  async function submit() {
    if (!acceptedKg || Number(acceptedKg) <= 0) {
      setError(
        unit === 'kg'
          ? 'Enter the accepted weight in kg, up to three decimals.'
          : 'Enter the accepted weight in quintals, up to two decimals.',
      )
      return
    }
    if (tooMuch) {
      setError(`The accepted weight can't be more than the ${deal.collectedWeightQuintals} quintals collected.`)
      return
    }
    setError(null)
    // Avoid sending a dangling empty "Reason:" line if the admin left it blank.
    const cleanedNotes = notes.replace(/\nReason:\s*$/, '').trim()
    try {
      const result = await mutation.mutateAsync({
        quantity: quantity.trim(),
        quantityUnit: unit,
        notes: cleanedNotes,
      })
      toastSuccess(`Inspection saved. ${formatRupees(result.payableAmount)} owed to ${farmerLabel(deal)}.`)
      onSaved(`Inspection complete — ${formatRupees(result.payableAmount)} owed. Ready to pay the farmer below.`)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  return (
    <div className="grid gap-4">
      <div className="grid gap-1">
        <h3 className="font-medium">
          {deal.acceptedWeightKg ? '4. Godown inspection' : '4. Inspect at godown'}
        </h3>
        <p className="text-muted-foreground">
          Record how much of the collected cocoa passed inspection. Payment is based on the accepted weight.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border bg-muted/35 px-3.5 py-2.5 text-sm tabular-nums">
        <span>
          <strong>Collected:</strong> {deal.collectedWeightQuintals} qtl at ₹{deal.offeredPricePerKg} / kg
        </span>
        {deal.collectedOn ? (
          <span className="text-xs text-muted-foreground">
            On {formatDateForIndia(deal.collectedOn)}
          </span>
        ) : null}
      </div>

      {readOnly ? (
        <div className="grid gap-2 text-sm tabular-nums">
          <p>
            Accepted <strong>{deal.acceptedWeightQuintals} quintals</strong> →{' '}
            <strong>{deal.payableAmount ? formatRupees(deal.payableAmount) : '—'}</strong> owed.
          </p>
          {deal.inspectionNotes ? (
            <p className="border bg-muted/30 p-2.5 text-xs whitespace-pre-line text-muted-foreground">
              {deal.inspectionNotes}
            </p>
          ) : null}
          {hasPaid && deal.status === 'open' ? (
            <p className="text-xs text-muted-foreground">
              Inspection is locked because payments have been recorded. Void recorded payments first to edit it.
            </p>
          ) : null}
        </div>
      ) : (
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="workspace-accepted-weight">
                Accepted weight{' '}
                <span className="text-muted-foreground">({unit === 'quintal' ? 'quintals' : 'kg'})</span>
              </Label>
              <div className="flex gap-1" role="group" aria-label="Weight unit" data-cuelume-emphasis="subtle">
                {(['quintal', 'kg'] as const).map((item) => (
                  <Button
                    key={item}
                    type="button"
                    size="xs"
                    variant={unit === item ? 'default' : 'outline'}
                    aria-pressed={unit === item}
                    data-cuelume-select=""
                    onClick={() => {
                      setQuantity((current) => convertWeightInput(current, unit, item))
                      setUnit(item)
                    }}
                  >
                    {item === 'quintal' ? 'Quintals' : 'Kg'}
                  </Button>
                ))}
              </div>
            </div>
            <Input
              id="workspace-accepted-weight"
              inputMode="decimal"
              value={quantity}
              onChange={(event) => handleWeightChange(event.target.value)}
            />
            {rejectedKg > 0 ? (
              <p className="text-xs text-muted-foreground tabular-nums">
                {formatPrice(rejectedKg.toFixed(3))} kg not accepted. Add the reason in the notes below; the farmer sees them.
              </p>
            ) : null}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="workspace-inspection-notes">
              Inspection notes <span className="text-muted-foreground">(optional)</span>
            </Label>
            <Textarea
              id="workspace-inspection-notes"
              rows={3}
              maxLength={1000}
              placeholder="e.g. 50 kg not accepted&#10;Reason: High moisture in outer sacks"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
          <div className="flex items-baseline justify-between border-y py-2.5">
            <span className="text-sm text-muted-foreground">Amount owed</span>
            <span className="font-heading text-xl tabular-nums">{payable ? formatRupees(payable) : '—'}</span>
          </div>
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <div>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending
                ? 'Saving…'
                : deal.acceptedWeightKg
                  ? 'Save inspection changes'
                  : 'Save inspection & continue to pay'}
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}

function PaymentRow({ deal, payment }: { deal: AdminDeal; payment: DealPayment }) {
  const [voiding, setVoiding] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const mutation = useMutation({
    mutationFn: (body: { reason: string }) =>
      apiRequest<PaymentSummary>(`/api/admin/deals/${deal.id}/payments/${payment.id}/void`, {
        method: 'POST',
        body,
      }),
    onSuccess: () => invalidateQueries(queryKeys.deals, queryKeys.farmers),
  })
  const voided = payment.voidedAt !== null

  async function confirmVoid() {
    if (!reason.trim()) {
      setError('Say why this payment is being voided.')
      return
    }
    setError(null)
    try {
      await mutation.mutateAsync({ reason: reason.trim() })
      setVoiding(false)
      setReason('')
      toastSuccess(`Payment of ${formatRupees(payment.amount)} voided.`)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  return (
    <li className="grid gap-2 border-b py-2.5 text-sm last:border-b-0">
      <div className="flex items-center justify-between gap-3">
        <div className={voided ? 'text-muted-foreground line-through' : undefined}>
          <span className="font-medium tabular-nums">{formatRupees(payment.amount)}</span>
          <span className="text-muted-foreground tabular-nums">
            {' '}· {formatDateForIndia(payment.paidOn)} · {METHOD_LABEL[payment.method]}
            {payment.reference ? ` · ${payment.reference}` : ''}
          </span>
        </div>
        {voided ? (
          <Badge variant="secondary">Voided</Badge>
        ) : voiding ? null : (
          <Button size="xs" variant="ghost" onClick={() => setVoiding(true)}>
            Void
          </Button>
        )}
      </div>
      {payment.note ? <p className="text-xs text-muted-foreground">{payment.note}</p> : null}
      {voided && payment.voidReason ? (
        <p className="text-xs text-muted-foreground">Voided: {payment.voidReason}</p>
      ) : null}
      {voiding && !voided ? (
        <div className="grid gap-2">
          <Input
            aria-label="Why is this payment being voided?"
            placeholder="Why? e.g. entered twice"
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          {error ? (
            <p className="text-xs text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-1">
            <Button size="xs" variant="outline" onClick={() => setVoiding(false)}>
              Keep it
            </Button>
            <Button
              size="xs"
              variant="destructive"
              disabled={mutation.isPending}
              onClick={() => void confirmVoid()}
            >
              {mutation.isPending ? 'Voiding…' : 'Void payment'}
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  )
}

function PaymentForm({
  deal,
  businessDate,
  onSaved,
}: {
  deal: AdminDeal
  businessDate: string
  onSaved: (message: string) => void
}) {
  const [amount, setAmount] = useState(deal.outstandingAmount?.replace(/\.00$/, '') ?? '')
  const [paidOn, setPaidOn] = useState(formatDateForIndia(businessDate))
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: (body: {
      amount: string
      paidOn: string
      method: PaymentMethod
      reference: string
      note: string
    }) => apiRequest<RecordPaymentResult>(`/api/admin/deals/${deal.id}/payments`, { method: 'POST', body }),
    onSuccess: () => invalidateQueries(queryKeys.deals, queryKeys.farmers),
  })

  async function submit() {
    const value = amount.trim().replace(/,/g, '')
    if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(value) || Number(value) <= 0) {
      setError('Enter the amount in rupees, up to two decimals.')
      return
    }
    const date = indianDateToIso(paidOn.trim())
    if (!date) {
      setError('Pick the payment date.')
      return
    }
    setError(null)
    try {
      const result = await mutation.mutateAsync({ amount: value, paidOn: date, method, reference, note })
      if (result.dealStatus === 'completed') {
        toastSuccess(`${formatRupees(value)} recorded. ${farmerLabel(deal)} is fully paid.`, undefined, {
          emphasis: 'strong',
        })
        onSaved(`Paid in full (${formatRupees(value)}). This deal is now complete.`)
      } else {
        toastSuccess(
          `${formatRupees(value)} recorded. ${formatRupees(result.outstandingAmount ?? '0')} still to pay.`,
        )
        onSaved(
          `Recorded ${formatRupees(value)}. ${formatRupees(result.outstandingAmount ?? '0')} remaining.`,
        )
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  return (
    <form
      className="grid gap-3 border p-4"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        Record external payment
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="workspace-payment-amount">Amount (₹)</Label>
          <Input
            id="workspace-payment-amount"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="workspace-payment-date">Paid on</Label>
          <DatePicker
            id="workspace-payment-date"
            placeholder="Pick the payment date"
            disableFuture
            value={paidOn}
            onChange={setPaidOn}
          />
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label>Sent by</Label>
        <div className="flex gap-1" role="group" aria-label="Payment method" data-cuelume-emphasis="subtle">
          {(['bank_transfer', 'upi'] as const).map((item) => (
            <Button
              key={item}
              type="button"
              size="sm"
              variant={method === item ? 'default' : 'outline'}
              aria-pressed={method === item}
              data-cuelume-select=""
              onClick={() => setMethod(item)}
            >
              {METHOD_LABEL[item]}
            </Button>
          ))}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="workspace-payment-ref">
            {method === 'upi' ? 'UPI transaction ID' : 'UTR number'}{' '}
            <span className="text-muted-foreground">(optional)</span>
          </Label>
          <Input
            id="workspace-payment-ref"
            maxLength={100}
            value={reference}
            onChange={(event) => setReference(event.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="workspace-payment-note">
            Note <span className="text-muted-foreground">(optional)</span>
          </Label>
          <Input
            id="workspace-payment-note"
            maxLength={500}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
      </div>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <div>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? 'Saving…' : 'Record payment'}
        </Button>
      </div>
    </form>
  )
}

function PaymentStep({
  deal,
  businessDate,
  onSaved,
}: {
  deal: AdminDeal
  businessDate: string
  onSaved: (message: string) => void
}) {
  const canPay =
    deal.status === 'open' && deal.outstandingAmount !== null && deal.outstandingAmount !== '0.00'

  const totals = [
    { label: 'Owed', value: deal.payableAmount },
    { label: 'Paid', value: deal.paidAmount },
    { label: 'Balance', value: deal.outstandingAmount },
  ]

  return (
    <div className="grid gap-4">
      <div className="grid gap-1">
        <h3 className="font-medium">
          {canPay ? '5. Pay farmer' : '5. Payment summary'}
        </h3>
        <p className="text-muted-foreground tabular-nums">
          {deal.acceptedWeightQuintals} qtl accepted at ₹{deal.offeredPricePerKg} / kg.
          {canPay ? ' Send via bank transfer or UPI, then record it below.' : ''}
        </p>
      </div>

      <dl className="grid grid-cols-3 gap-2 border-y py-3">
        {totals.map((item) => (
          <div key={item.label} className="grid gap-0.5">
            <dt className="text-xs text-muted-foreground">{item.label}</dt>
            <dd className="font-heading text-lg tabular-nums">
              {item.value ? formatRupees(item.value) : '—'}
            </dd>
          </div>
        ))}
      </dl>

      {canPay ? (
        <>
          {deal.bankDetailId ? (
            <div className="grid gap-2 border bg-muted/20 p-3.5">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Pay into farmer’s chosen account
              </p>
              <BankDetailsPanel bankDetailId={deal.bankDetailId} />
            </div>
          ) : (
            <div className="flex min-h-16 items-center justify-center border border-dashed px-4 py-3 text-center text-sm text-muted-foreground">
              No bank account on this deal yet. Ask the farmer to choose one on the deal screen in the
              app, under Paid into.
            </div>
          )}

          <PaymentForm
            key={`${deal.id}-${deal.paidAmount}-${deal.outstandingAmount}`}
            deal={deal}
            businessDate={businessDate}
            onSaved={onSaved}
          />
        </>
      ) : null}

      <div className="grid gap-1">
        <h4 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Recorded payments
        </h4>
        {deal.payments.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing paid yet.</p>
        ) : (
          <ul>
            {deal.payments.map((payment) => (
              <PaymentRow key={payment.id} deal={deal} payment={payment} />
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function DealActivitySection({ dealId }: { dealId: string }) {
  const [open, setOpen] = useState(false)
  const query = useQuery({
    queryKey: queryKeys.dealEvents(dealId),
    queryFn: ({ signal }) =>
      apiRequest<DealEventsResponse>(`/api/admin/deals/${encodeURIComponent(dealId)}/events`, {
        signal,
      }),
    enabled: open,
  })

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="border bg-background">
      <CollapsibleTrigger className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-medium hover:bg-muted/50">
        <span>Activity timeline</span>
        <CaretDownIcon
          className="size-3.5 text-muted-foreground transition-transform in-data-[panel-open]:rotate-180"
          aria-hidden
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="border-t px-3 py-2.5">
        {query.isPending ? (
          <p className="text-xs text-muted-foreground">Loading activity…</p>
        ) : query.error ? (
          <p className="text-xs text-destructive" role="alert">
            {getErrorMessage(query.error)}
          </p>
        ) : (query.data?.events.length ?? 0) === 0 ? (
          <p className="text-xs text-muted-foreground">No events recorded yet.</p>
        ) : (
          <ol className="grid gap-2">
            {query.data?.events.map((event) => (
              <li key={event.id} className="grid gap-0.5 border-b pb-2 last:border-b-0 last:pb-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium">{formatEventTitle(event.eventType)}</span>
                  <Badge variant="outline" className="text-[10px]">
                    {event.actorType}
                  </Badge>
                </div>
                {event.reason ? <p className="text-xs text-foreground">{event.reason}</p> : null}
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  {formatSubmittedAt(event.createdAt)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </CollapsibleContent>
    </Collapsible>
  )
}

/** Persistent left sidebar showing full deal context while the admin works on any step on the right. */
function DealDetailsSidebar({
  deal,
  businessDate,
  activeStep,
  canCancel,
  onSelectStep,
  onRequestCancel,
}: {
  deal: AdminDeal
  businessDate: string
  activeStep: DealStep
  canCancel: boolean
  onSelectStep: (step: DealStep) => void
  onRequestCancel: () => void
}) {
  const stage = workStage(deal)
  const place = [deal.farmerVillage, deal.farmerMandal].filter(Boolean).join(', ')
  const farm =
    deal.farmerFarmSizeAcres && deal.farmerCocoaTreeCount
      ? `${formatPrice(deal.farmerFarmSizeAcres)} acres · ${deal.farmerCocoaTreeCount.toLocaleString('en-IN')} trees`
      : null

  const isOverdue =
    stage === 'awaiting_collection' && deal.pickupScheduledOn && deal.pickupScheduledOn < businessDate
  const isToday =
    stage === 'awaiting_collection' && deal.pickupScheduledOn && deal.pickupScheduledOn === businessDate

  const milestones: Array<{
    step: DealStep
    label: string
    value: React.ReactNode
    reachable: boolean
  }> = [
    {
      step: 'location',
      label: 'Pickup location',
      value: deal.pickupLocation ? (
        <span className="line-clamp-2 whitespace-pre-wrap">{deal.pickupLocation}</span>
      ) : (
        <span className="text-muted-foreground">Not shared yet</span>
      ),
      reachable: isStepReachable(deal, 'location'),
    },
    {
      step: 'pickup',
      label: 'Pickup date',
      value: deal.pickupScheduledOn ? (
        <span className="inline-flex items-center gap-1.5">
          {formatDateForIndia(deal.pickupScheduledOn)}
          {isOverdue ? (
            <span className="text-destructive">Overdue</span>
          ) : isToday ? (
            <span className="text-primary">Today</span>
          ) : null}
        </span>
      ) : (
        <span className="text-muted-foreground">Not scheduled</span>
      ),
      reachable: isStepReachable(deal, 'pickup'),
    },
    {
      step: 'collection',
      label: 'Collected',
      value:
        deal.collectedOn && deal.collectedWeightQuintals ? (
          `${deal.collectedWeightQuintals} qtl · ${formatDateForIndia(deal.collectedOn)}`
        ) : deal.dispatch ? (
          <span className="inline-flex items-center gap-1.5">
            <span>{deal.dispatch.driverName}</span>
            {deal.dispatch.isStale ? (
              <span className="text-destructive">Update</span>
            ) : (
              <span className="text-primary">Sent</span>
            )}
          </span>
        ) : (
          <span className="text-muted-foreground">Pending</span>
        ),
      reachable: isStepReachable(deal, 'collection'),
    },
    {
      step: 'inspection',
      label: 'Accepted',
      value: deal.acceptedWeightQuintals ? (
        `${deal.acceptedWeightQuintals} qtl${deal.payableAmount ? ` · ${formatRupees(deal.payableAmount)}` : ''}`
      ) : (
        <span className="text-muted-foreground">Pending</span>
      ),
      reachable: isStepReachable(deal, 'inspection'),
    },
    {
      step: 'payment',
      label: 'Payment',
      value: deal.payableAmount ? (
        deal.paymentStatus === 'paid' ? (
          <span className="text-primary">Paid {formatRupees(deal.payableAmount)}</span>
        ) : (
          `${formatRupees(deal.paidAmount)} / ${formatRupees(deal.payableAmount)} paid`
        )
      ) : (
        <span className="text-muted-foreground">After inspection</span>
      ),
      reachable: isStepReachable(deal, 'payment'),
    },
  ]

  return (
    <aside className="flex w-full shrink-0 flex-col gap-4 border-b bg-muted/25 p-5 md:w-[350px] md:overflow-y-auto md:border-r md:border-b-0 lg:w-[380px]">
      {/* Farmer identity card */}
      <section className="grid gap-3 border bg-background p-3.5">
        <div className="flex items-start gap-3">
          <FarmerAvatar
            avatarUrl={deal.farmerAvatarUrl}
            name={deal.farmerName}
            size="lg"
            className="mt-0.5 shrink-0"
          />
          <div className="grid min-w-0 flex-1 gap-1">
            <div className="flex flex-wrap items-start justify-between gap-1.5">
              <DialogTitle className="text-base leading-snug">
                <Link
                  to="/farmers/$farmerId"
                  params={{ farmerId: deal.farmerUserId }}
                  className="underline-offset-4 hover:underline"
                >
                  {farmerLabel(deal, 'Unknown farmer')}
                </Link>
              </DialogTitle>
              <Badge
                variant={
                  stage === 'completed'
                    ? 'default'
                    : stage === 'cancelled' || stage === 'needs_location'
                      ? 'destructive'
                      : 'secondary'
                }
              >
                {stageLabels[stage]}
              </Badge>
            </div>
            <DialogDescription className="grid gap-0.5 text-xs tabular-nums">
              {deal.farmerPhoneNumber ? (
                <a
                  href={`tel:${deal.farmerPhoneNumber}`}
                  className="inline-flex w-fit items-center gap-1 text-foreground/85 underline-offset-4 hover:text-foreground hover:underline"
                >
                  <PhoneIcon className="size-3.5" aria-hidden />
                  {formatPhone(deal.farmerPhoneNumber)}
                </a>
              ) : null}
            </DialogDescription>
          </div>
        </div>

        {place || farm ? (
          <dl className="grid grid-cols-2 gap-3 border-t pt-2.5 text-xs">
            {place ? (
              <div className="grid gap-0.5">
                <dt className="text-[11px] tracking-wide text-muted-foreground uppercase">Location</dt>
                <dd className="font-medium text-foreground">{place}</dd>
              </div>
            ) : null}
            {farm ? (
              <div className="grid gap-0.5">
                <dt className="text-[11px] tracking-wide text-muted-foreground uppercase">Farm</dt>
                <dd className="font-medium text-foreground tabular-nums">{farm}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}
      </section>

      {/* Locked quote terms */}
      <div className="grid gap-3 border bg-background p-3.5">
        <div className="flex items-baseline justify-between gap-2 border-b pb-2.5 tabular-nums">
          <div>
            <span className="font-heading text-2xl">₹{deal.offeredPricePerKg}</span>
            <span className="text-xs text-muted-foreground"> / kg</span>
          </div>
          <span className="font-heading text-base font-medium">{deal.quantityQuintals} qtl</span>
        </div>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs tabular-nums">
          <div>
            <dt className="text-muted-foreground">Moisture</dt>
            <dd className="font-medium">{deal.moisturePercent}%</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Bean count</dt>
            <dd className="font-medium">{deal.beanCountPer100g} / 100 g</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Farmer ready</dt>
            <dd className="font-medium">{formatDateForIndia(deal.readyOn)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Accepted</dt>
            <dd className="font-medium">{formatSubmittedAt(deal.acceptedAt).split(' · ')[0]}</dd>
          </div>
        </dl>
      </div>

      {/* Persistent live milestone tracker */}
      <div className="grid gap-1.5">
        <h4 className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          Deal summary
        </h4>
        <div className="divide-y border bg-background">
          {milestones.map((item) => {
            const isActive = activeStep === item.step
            return (
              <button
                key={item.step}
                type="button"
                disabled={!item.reachable}
                onClick={() => onSelectStep(item.step)}
                className={`flex w-full items-start justify-between gap-3 px-3 py-2 text-left text-xs transition-colors ${
                  isActive
                    ? 'bg-muted/60 font-medium'
                    : item.reachable
                      ? 'hover:bg-muted/35'
                      : 'cursor-default opacity-75'
                }`}
              >
                <span className="shrink-0 text-muted-foreground">{item.label}</span>
                <span className="min-w-0 text-right font-medium tabular-nums">{item.value}</span>
              </button>
            )
          })}
        </div>
      </div>

      {deal.inspectionNotes ? (
        <div className="grid gap-1 border bg-background px-3 py-2 text-xs">
          <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            Inspection notes
          </span>
          <p className="whitespace-pre-line text-muted-foreground">{deal.inspectionNotes}</p>
        </div>
      ) : null}

      <DealActivitySection dealId={deal.id} />

      {canCancel ? (
        <div className="mt-auto flex items-center justify-between border-t pt-3">
          <span className="text-xs text-muted-foreground">Call off deal?</span>
          <Button
            size="xs"
            variant="outline"
            className="text-destructive hover:text-destructive"
            onClick={onRequestCancel}
          >
            Cancel deal
          </Button>
        </div>
      ) : null}
    </aside>
  )
}

type DealWorkspacePanelProps = {
  /** The open deal ID, or undefined when the modal is closed. */
  dealId: string | undefined
  /** Deals in the current view for instant open and Previous/Next stepping. */
  deals: AdminDeal[]
  /** Fallback business date from the parent list query. */
  businessDate?: string
  onSelect: (dealId: string | undefined) => void
}

export function DealWorkspacePanel({
  dealId,
  deals,
  businessDate: parentBusinessDate,
  onSelect,
}: DealWorkspacePanelProps) {
  const [selectedStep, setSelectedStep] = useState<DealStep | null>(null)
  const [handoffMessage, setHandoffMessage] = useState<string | null>(null)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [cancelError, setCancelError] = useState<string | null>(null)
  const [dispatchDialogMode, setDispatchDialogMode] = useState<'dispatch' | 'resend' | null>(null)
  const [lastDealId, setLastDealId] = useState<string | undefined>(dealId)

  if (dealId !== lastDealId) {
    setLastDealId(dealId)
    setSelectedStep(null)
    setHandoffMessage(null)
    setCancelOpen(false)
    setCancelReason('')
    setCancelError(null)
    setDispatchDialogMode(null)
  }

  const index = dealId ? deals.findIndex((item) => item.id === dealId) : -1
  const fromList = index === -1 ? undefined : deals[index]

  const detailQuery = useQuery({
    ...dealDetailQueryOptions(dealId ?? ''),
    enabled: Boolean(dealId),
  })

  // Prefer the dedicated detail query once loaded (always fresh even if a deal moves out of a filtered list),
  // falling back to the list copy for zero-latency opening.
  const deal = detailQuery.data?.deal ?? fromList ?? null
  const businessDate = detailQuery.data?.businessDate ?? parentBusinessDate ?? ''

  const cancelMutation = useMutation({
    mutationFn: ({ targetId, reason }: { targetId: string; reason: string }) =>
      apiRequest(`/api/admin/deals/${targetId}/cancel`, { method: 'POST', body: { reason } }),
    onSuccess: () => invalidateQueries(queryKeys.deals, queryKeys.farmers),
  })

  async function submitCancel() {
    if (!deal) return
    const reason = cancelReason.trim()
    if (!reason) {
      setCancelError('Enter a reason for cancelling this deal.')
      return
    }
    setCancelError(null)
    try {
      await cancelMutation.mutateAsync({ targetId: deal.id, reason })
      setCancelOpen(false)
      setCancelReason('')
      toastSuccess(`Deal with ${farmerLabel(deal)} cancelled.`)
      setHandoffMessage('This deal has been cancelled.')
    } catch (requestError) {
      setCancelError(getErrorMessage(requestError))
    }
  }

  const activeStep: DealStep =
    deal && selectedStep && isStepReachable(deal, selectedStep)
      ? selectedStep
      : deal
        ? defaultStepForDeal(deal)
        : 'location'

  const hasPaid = deal?.paymentStatus === 'part_paid' || deal?.paymentStatus === 'paid'
  const canCancel = Boolean(deal && deal.status === 'open' && !hasPaid)

  function handleStepSaved(message: string) {
    // Clearing manual step selection lets the workspace smoothly follow the deal's new stage.
    setSelectedStep(null)
    setHandoffMessage(message)
  }

  return (
    <Dialog
      open={dealId !== undefined}
      onOpenChange={(open) => {
        if (!open) onSelect(undefined)
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[90vh] w-full max-w-[calc(100%-2rem)] flex-col gap-0 overflow-y-auto p-0 sm:max-w-5xl md:h-[min(86vh,760px)] md:flex-row md:overflow-hidden"
      >
        {/* Left pane: persistent deal details */}
        {deal ? (
          <DealDetailsSidebar
            deal={deal}
            businessDate={businessDate}
            activeStep={activeStep}
            canCancel={canCancel}
            onSelectStep={(step) => {
              setSelectedStep(step)
              setHandoffMessage(null)
            }}
            onRequestCancel={() => {
              setCancelReason('')
              setCancelError(null)
              setCancelOpen(true)
            }}
          />
        ) : (
          <aside className="flex w-full shrink-0 flex-col gap-2 border-b bg-muted/25 p-5 md:w-[350px] md:border-r md:border-b-0 lg:w-[380px]">
            <DialogTitle className="text-lg">
              {detailQuery.isPending ? 'Loading deal…' : 'Deal'}
            </DialogTitle>
            <DialogDescription>
              {detailQuery.isPending ? 'Fetching deal details…' : 'Deal not available'}
            </DialogDescription>
          </aside>
        )}

        {/* Right pane: stepper + active workflow */}
        <div className="flex min-w-0 flex-1 flex-col md:overflow-hidden">
          <header className="flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-6">
            <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Deal workflow
            </span>
            <div className="flex shrink-0 items-center gap-1">
              {index !== -1 && deals.length > 1 ? (
                <>
                  <span className="mr-1 text-xs text-muted-foreground tabular-nums">
                    {index + 1} of {deals.length}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Previous deal"
                    disabled={index === 0}
                    onClick={() => onSelect(deals[index - 1].id)}
                  >
                    <CaretLeftIcon aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Next deal"
                    disabled={index === deals.length - 1}
                    onClick={() => onSelect(deals[index + 1].id)}
                  >
                    <CaretRightIcon aria-hidden />
                  </Button>
                </>
              ) : null}
              <DialogClose render={<Button variant="ghost" size="icon-sm" aria-label="Close" />}>
                <XIcon aria-hidden />
              </DialogClose>
            </div>
          </header>

          {deal ? (
            <StepBar
              deal={deal}
              activeStep={activeStep}
              onSelectStep={(step) => {
                setSelectedStep(step)
                setHandoffMessage(null)
              }}
            />
          ) : null}

          <div
            key={deal?.id}
            className="grid flex-1 content-start gap-5 p-4 sm:px-6 sm:py-5 md:overflow-y-auto"
          >
            {detailQuery.isError && !deal ? (
              <Alert variant="destructive">
                <WarningCircleIcon aria-hidden />
                <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                  {getErrorMessage(detailQuery.error)}
                  <Button size="xs" variant="outline" onClick={() => void detailQuery.refetch()}>
                    Try again
                  </Button>
                </AlertDescription>
              </Alert>
            ) : null}

            {handoffMessage ? (
              <Alert>
                <CheckCircleIcon weight="fill" className="text-primary" aria-hidden />
                <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                  <span>{handoffMessage}</span>
                  <Button size="xs" variant="outline" onClick={() => onSelect(undefined)}>
                    Done for now
                  </Button>
                </AlertDescription>
              </Alert>
            ) : null}

            {deal ? (
              <section className="grid gap-4">
                {deal.rescheduleRequest?.status === 'pending' ? (
                  <RescheduleRequestCard
                    key={`reschedule-${deal.id}-${deal.rescheduleRequest.id}`}
                    deal={deal}
                    onResolved={(message) => setHandoffMessage(message)}
                  />
                ) : null}
                {activeStep === 'location' ? (
                  <LocationStep deal={deal} businessDate={businessDate} />
                ) : null}
                {activeStep === 'pickup' ? (
                  <PickupStep
                    key={`pickup-${deal.id}-${deal.pickupScheduledOn ?? ''}`}
                    deal={deal}
                    businessDate={businessDate}
                    onSaved={handleStepSaved}
                    onSkipToCollect={() => {
                      setSelectedStep('collection')
                      setHandoffMessage(null)
                    }}
                  />
                ) : null}
                {activeStep === 'collection' ? (
                  <CollectionStep
                    key={`collection-${deal.id}-${deal.collectedOn ?? ''}-${deal.collectedWeightKg ?? ''}-${deal.dispatch?.driverReport?.reportedAt ?? ''}`}
                    deal={deal}
                    businessDate={businessDate}
                    onSaved={handleStepSaved}
                    onOpenDispatch={(mode) => setDispatchDialogMode(mode)}
                  />
                ) : null}
                {activeStep === 'inspection' ? (
                  <InspectionStep
                    key={`inspection-${deal.id}-${deal.acceptedWeightKg ?? ''}-${deal.collectedWeightKg ?? ''}`}
                    deal={deal}
                    onSaved={handleStepSaved}
                  />
                ) : null}
                {activeStep === 'payment' ? (
                  <PaymentStep
                    deal={deal}
                    businessDate={businessDate}
                    onSaved={handleStepSaved}
                  />
                ) : null}
              </section>
            ) : !detailQuery.isError ? (
              <p className="py-12 text-center text-sm text-muted-foreground">Loading deal…</p>
            ) : null}
          </div>
        </div>

        {/* Nested cancel confirmation dialog, so closing it leaves the deal workspace open. */}
        <Dialog
          open={cancelOpen}
          onOpenChange={(open) => {
            if (!open && !cancelMutation.isPending) setCancelOpen(false)
          }}
        >
          <DialogContent className="sm:max-w-md">
            {deal ? (
              <form
                className="grid gap-4"
                onSubmit={(event) => {
                  event.preventDefault()
                  void submitCancel()
                }}
              >
                <DialogHeader>
                  <DialogTitle>Cancel deal</DialogTitle>
                  <DialogDescription>
                    Cancel the open deal with {farmerLabel(deal)} ({deal.quantityQuintals} quintals at ₹
                    {deal.offeredPricePerKg}/kg). The farmer will see this deal as cancelled.
                  </DialogDescription>
                </DialogHeader>
                {deal.dispatch ? (
                  <Alert>
                    <WarningCircleIcon aria-hidden />
                    <AlertDescription>
                      Driver <strong>{deal.dispatch.driverName}</strong> ({formatPhone(deal.dispatch.driverPhoneNumber)}) was already dispatched for this pickup. Cancelling this deal will cancel the dispatch — remember to inform them.
                    </AlertDescription>
                  </Alert>
                ) : null}
                <div className="grid gap-2">
                  <Label htmlFor="workspace-cancel-reason">Reason</Label>
                  <Textarea
                    id="workspace-cancel-reason"
                    rows={3}
                    maxLength={500}
                    placeholder="Why is this deal being cancelled? e.g. Farmer sold stock elsewhere."
                    value={cancelReason}
                    onChange={(event) => setCancelReason(event.target.value)}
                  />
                </div>
                {cancelError ? (
                  <p className="text-sm text-destructive" role="alert">
                    {cancelError}
                  </p>
                ) : null}
                <DialogFooter>
                  <DialogClose render={<Button type="button" variant="outline" />}>Keep deal</DialogClose>
                  <Button type="submit" variant="destructive" disabled={cancelMutation.isPending}>
                    {cancelMutation.isPending ? 'Cancelling…' : 'Cancel deal'}
                  </Button>
                </DialogFooter>
              </form>
            ) : null}
          </DialogContent>
        </Dialog>

        {deal ? (
          <SendToDriverDialog
            open={dispatchDialogMode !== null}
            onOpenChange={(open) => {
              if (!open) setDispatchDialogMode(null)
            }}
            stops={[dealToStopPreview(deal)]}
            businessDate={businessDate}
            mode={dispatchDialogMode ?? 'dispatch'}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
