import {
  ArrowSquareOutIcon,
  CheckCircleIcon,
  CopyIcon,
  MapPinIcon,
  PaperPlaneTiltIcon,
  PhoneIcon,
  PlusIcon,
  TruckIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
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
import { useAdminAuth } from '@/lib/admin-auth'
import { apiRequest, getErrorMessage } from '@/lib/api'
import {
  driversQueryOptions,
  openWhatsAppUrl,
  previewDriverMessage,
  staleReasonSummary,
  type BatchDispatchResponse,
  type DispatchChannel,
  type DispatchStopPreview,
  type Driver,
  type ResendDispatchResponse,
  type SingleDispatchResponse,
} from '@/lib/drivers'
import { invalidateQueries, queryKeys } from '@/lib/queries'
import { toastError, toastSuccess } from '@/lib/toast'
import { formatPhone } from '@/pages/farmer-detail'

type DispatchCompletedState = {
  driverName: string
  driverPhoneNumber: string
  message: string
  slipUrl: string
  whatsappUrl: string
  popupOpened: boolean
  copied: boolean
  previousDrivers: Array<{ driverName: string; driverPhoneNumber: string }>
}

type SendToDriverDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** One stop (single deal) or multiple stops (batch route from Dispatch page). */
  stops: DispatchStopPreview[]
  businessDate?: string
  /** 'resend' refreshes the currently assigned driver without reassigning. */
  mode?: 'dispatch' | 'resend'
  onDispatched?: (result: { driverName: string; count: number }) => void
}

export function SendToDriverDialog({
  open,
  onOpenChange,
  stops,
  businessDate,
  mode = 'dispatch',
  onDispatched,
}: SendToDriverDialogProps) {
  const { session } = useAdminAuth()
  const driversQuery = useQuery({
    ...driversQueryOptions(false),
    enabled: open && mode === 'dispatch',
  })
  const savedDrivers = useMemo(() => driversQuery.data?.drivers ?? [], [driversQuery.data])

  const isSingle = stops.length === 1
  const singleStop = isSingle ? stops[0]! : null
  const activeSingleDispatch = singleStop?.dispatch ?? null
  const isResend = mode === 'resend' && Boolean(activeSingleDispatch)
  const existingDispatchedStops = useMemo(() => stops.filter((s) => Boolean(s.dispatch)), [stops])

  const resetKey = `${open ? 'open' : 'closed'}:${mode}:${stops.map((s) => s.dealId).join(',')}`
  const [lastResetKey, setLastResetKey] = useState(resetKey)
  const [targetKind, setTargetKind] = useState<'saved' | 'adhoc'>('saved')
  const [selectedDriverId, setSelectedDriverId] = useState<string>('')
  const [adhocName, setAdhocName] = useState('')
  const [adhocPhone, setAdhocPhone] = useState('')
  const [adhocVehicle, setAdhocVehicle] = useState('')
  const [saveAdhocDriver, setSaveAdhocDriver] = useState(true)
  const [instructions, setInstructions] = useState('')
  const [mapsUrl, setMapsUrl] = useState('')
  const [reassignReason, setReassignReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [completed, setCompleted] = useState<DispatchCompletedState | null>(null)

  if (resetKey !== lastResetKey) {
    setLastResetKey(resetKey)
    setTargetKind('saved')
    setSelectedDriverId(activeSingleDispatch?.driverId ?? '')
    setAdhocName('')
    setAdhocPhone('')
    setAdhocVehicle('')
    setSaveAdhocDriver(true)
    setInstructions(activeSingleDispatch?.instructions ?? '')
    setMapsUrl(singleStop?.pickupMapsUrl ?? '')
    setReassignReason('')
    setError(null)
    setCompleted(null)
  }

  // If no saved drivers exist yet, switch cleanly to the inline driver form.
  const effectiveTargetKind: 'saved' | 'adhoc' =
    !driversQuery.isPending && savedDrivers.length === 0 ? 'adhoc' : targetKind

  const selectedDriver: Driver | undefined = useMemo(() => {
    if (effectiveTargetKind !== 'saved') return undefined
    if (selectedDriverId) return savedDrivers.find((d) => d.id === selectedDriverId)
    return savedDrivers[0]
  }, [effectiveTargetKind, savedDrivers, selectedDriverId])

  const totalKg = useMemo(
    () => stops.reduce((sum, stop) => sum + (Number(stop.quantityKg) || 0), 0),
    [stops],
  )
  const totalQuintals = (totalKg / 100).toFixed(2).replace(/\.?0+$/, '')

  const capacityExceeded = Boolean(
    selectedDriver?.vehicleCapacityQuintals &&
      totalKg / 100 > Number(selectedDriver.vehicleCapacityQuintals),
  )

  const previewStops = useMemo<DispatchStopPreview[]>(() => {
    if (!isSingle || !singleStop) return stops
    const trimmedMaps = mapsUrl.trim()
    return [
      {
        ...singleStop,
        pickupMapsUrl: trimmedMaps || null,
      },
    ]
  }, [isSingle, singleStop, stops, mapsUrl])

  const previewText = useMemo(
    () =>
      previewDriverMessage(previewStops, {
        businessDate,
        instructions: instructions.trim() || null,
        adminPhoneNumber: session?.user.phoneNumber ?? null,
      }),
    [previewStops, businessDate, instructions, session?.user.phoneNumber],
  )

  const createDriverMutation = useMutation({
    mutationFn: (body: { name: string; phoneNumber: string; vehicleNumber?: string | null }) =>
      apiRequest<{ driver: Driver }>('/api/admin/drivers', { method: 'POST', body }),
    onSuccess: () => invalidateQueries(queryKeys.drivers),
  })

  const singleDispatchMutation = useMutation({
    mutationFn: ({ dealId, body }: { dealId: string; body: Record<string, unknown> }) =>
      apiRequest<SingleDispatchResponse>(`/api/admin/deals/${dealId}/dispatch`, {
        method: 'POST',
        body,
      }),
    onSuccess: () => invalidateQueries(queryKeys.deals, queryKeys.dispatchAll, queryKeys.drivers),
  })

  const resendMutation = useMutation({
    mutationFn: ({ dealId, body }: { dealId: string; body: Record<string, unknown> }) =>
      apiRequest<ResendDispatchResponse>(`/api/admin/deals/${dealId}/dispatch/resend`, {
        method: 'POST',
        body,
      }),
    onSuccess: () => invalidateQueries(queryKeys.deals, queryKeys.dispatchAll),
  })

  const batchDispatchMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiRequest<BatchDispatchResponse>('/api/admin/dispatch/batch', {
        method: 'POST',
        body,
      }),
    onSuccess: () => invalidateQueries(queryKeys.deals, queryKeys.dispatchAll, queryKeys.drivers),
  })

  const submitting =
    createDriverMutation.isPending ||
    singleDispatchMutation.isPending ||
    resendMutation.isPending ||
    batchDispatchMutation.isPending

  async function copyMessage(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      toastSuccess('Pickup details copied — paste in WhatsApp, Arattai, or SMS.')
      return true
    } catch {
      toastError('Could not copy automatically. Select and copy the message text below.')
      return false
    }
  }

  async function handleSubmit(channel: DispatchChannel) {
    if (stops.length === 0) return
    setError(null)

    try {
      if (isResend && singleStop && activeSingleDispatch) {
        const res = await resendMutation.mutateAsync({
          dealId: singleStop.dealId,
          body: {
            channel,
            instructions: instructions.trim() || null,
            pickupMapsUrl: mapsUrl.trim() || null,
          },
        })
        const popupOpened = channel === 'whatsapp_link' ? openWhatsAppUrl(res.whatsappUrl) : false
        const copied = channel === 'manual_copy' ? await copyMessage(res.message) : false
        setCompleted({
          driverName: res.dispatch.driverName,
          driverPhoneNumber: res.dispatch.driverPhoneNumber,
          message: res.message,
          slipUrl: res.slipUrl,
          whatsappUrl: res.whatsappUrl,
          popupOpened,
          copied,
          previousDrivers: [],
        })
        toastSuccess(`Updated pickup details ready for ${res.dispatch.driverName}.`)
        onDispatched?.({ driverName: res.dispatch.driverName, count: 1 })
        return
      }

      let targetPayload: Record<string, unknown>
      let chosenName: string
      let chosenPhone: string

      if (effectiveTargetKind === 'saved') {
        if (!selectedDriver) {
          setError('Select a driver or add a new driver.')
          return
        }
        targetPayload = { driverId: selectedDriver.id }
        chosenName = selectedDriver.name
        chosenPhone = selectedDriver.phoneNumber
      } else {
        const name = adhocName.trim()
        const phone = adhocPhone.trim()
        const vehicle = adhocVehicle.trim()
        if (name.length < 2) {
          setError("Enter the driver's name (at least 2 characters).")
          return
        }
        if (phone.replace(/\D/g, '').length < 10) {
          setError('Enter a valid 10-digit Indian mobile number.')
          return
        }

        if (saveAdhocDriver) {
          const created = await createDriverMutation.mutateAsync({
            name,
            phoneNumber: phone,
            vehicleNumber: vehicle || null,
          })
          targetPayload = { driverId: created.driver.id }
          chosenName = created.driver.name
          chosenPhone = created.driver.phoneNumber
        } else {
          targetPayload = {
            driverName: name,
            driverPhoneNumber: phone,
            vehicleNumber: vehicle || null,
          }
          chosenName = name
          chosenPhone = phone
        }
      }

      const commonBody: Record<string, unknown> = {
        ...targetPayload,
        channel,
        instructions: instructions.trim() || null,
        ...(existingDispatchedStops.length > 0 && reassignReason.trim()
          ? { reassignReason: reassignReason.trim() }
          : {}),
      }

      if (isSingle && singleStop) {
        const res = await singleDispatchMutation.mutateAsync({
          dealId: singleStop.dealId,
          body: {
            ...commonBody,
            pickupMapsUrl: mapsUrl.trim() || null,
          },
        })
        const popupOpened = channel === 'whatsapp_link' ? openWhatsAppUrl(res.whatsappUrl) : false
        const copied = channel === 'manual_copy' ? await copyMessage(res.message) : false
        setCompleted({
          driverName: res.dispatch.driverName,
          driverPhoneNumber: res.dispatch.driverPhoneNumber,
          message: res.message,
          slipUrl: res.slipUrl,
          whatsappUrl: res.whatsappUrl,
          popupOpened,
          copied,
          previousDrivers: res.previousDriver ? [res.previousDriver] : [],
        })
        toastSuccess(`Dispatched pickup to ${chosenName}.`)
        onDispatched?.({ driverName: chosenName, count: 1 })
      } else {
        const res = await batchDispatchMutation.mutateAsync({
          dealIds: stops.map((s) => s.dealId),
          ...commonBody,
        })
        const popupOpened = channel === 'whatsapp_link' ? openWhatsAppUrl(res.whatsappUrl) : false
        const copied = channel === 'manual_copy' ? await copyMessage(res.message) : false
        // Deduplicate previous drivers by phone number so we show each once.
        const prevMap = new Map<string, { driverName: string; driverPhoneNumber: string }>()
        for (const prev of res.previousDrivers) {
          prevMap.set(prev.driverPhoneNumber, {
            driverName: prev.driverName,
            driverPhoneNumber: prev.driverPhoneNumber,
          })
        }
        setCompleted({
          driverName: chosenName,
          driverPhoneNumber: chosenPhone,
          message: res.message,
          slipUrl: res.slipUrl,
          whatsappUrl: res.whatsappUrl,
          popupOpened,
          copied,
          previousDrivers: Array.from(prevMap.values()),
        })
        toastSuccess(`Dispatched ${stops.length} stops to ${chosenName}.`)
        onDispatched?.({ driverName: chosenName, count: stops.length })
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && submitting) return
        onOpenChange(nextOpen)
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        {completed ? (
          <div className="grid gap-4">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <CheckCircleIcon weight="fill" className="size-5 text-primary" aria-hidden />
                Dispatched to {completed.driverName}
              </DialogTitle>
              <DialogDescription>
                {completed.copied
                  ? 'Pickup details are saved and copied to your clipboard. Paste into WhatsApp, Arattai, or SMS.'
                  : completed.popupOpened
                    ? 'WhatsApp opened in a new tab with the pickup details pre-filled. Tap Send inside WhatsApp.'
                    : 'Pickup dispatch is saved. Tap below to open WhatsApp with the message pre-filled, or copy it for Arattai / SMS.'}
              </DialogDescription>
            </DialogHeader>

            {completed.previousDrivers.length > 0 ? (
              <Alert>
                <WarningCircleIcon aria-hidden />
                <AlertDescription className="grid gap-2">
                  <span>
                    This pickup was previously assigned. Remember to inform the earlier driver so two trucks don’t go:
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {completed.previousDrivers.map((prev) => (
                      <a
                        key={prev.driverPhoneNumber}
                        href={`tel:${prev.driverPhoneNumber}`}
                        className={buttonVariants({ size: 'xs', variant: 'outline' })}
                      >
                        <PhoneIcon aria-hidden />
                        Call {prev.driverName} ({formatPhone(prev.driverPhoneNumber)})
                      </a>
                    ))}
                  </div>
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                  Message for {completed.driverName} ({formatPhone(completed.driverPhoneNumber)})
                </span>
                <a
                  href={completed.slipUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline"
                >
                  Preview pickup slip
                  <ArrowSquareOutIcon className="size-3" aria-hidden />
                </a>
              </div>
              <pre className="max-h-56 overflow-auto border bg-muted/35 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
                {completed.message}
              </pre>
            </div>

            <DialogFooter className="flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => void copyMessage(completed.message)}>
                <CopyIcon data-icon="inline-start" aria-hidden />
                Copy message
              </Button>
              <a
                href={completed.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants()}
              >
                <ArrowSquareOutIcon data-icon="inline-start" aria-hidden />
                Open in WhatsApp
              </a>
              <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              void handleSubmit('whatsapp_link')
            }}
          >
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <TruckIcon className="size-5 text-primary" aria-hidden />
                {isResend
                  ? `Resend pickup to ${activeSingleDispatch?.driverName}`
                  : isSingle
                    ? activeSingleDispatch
                      ? 'Reassign driver'
                      : 'Send pickup to driver'
                    : `Send ${stops.length} stops to driver`}
              </DialogTitle>
              <DialogDescription className="tabular-nums">
                {isSingle && singleStop
                  ? `${singleStop.farmerName ?? 'Farmer'} · ${singleStop.quantityQuintals} qtl · ${[singleStop.farmerVillage, singleStop.farmerMandal].filter(Boolean).join(', ') || 'Pickup'}`
                  : `${stops.length} stops · Total expected load ${totalQuintals} qtl`}
              </DialogDescription>
            </DialogHeader>

            {isResend && activeSingleDispatch?.isStale ? (
              <Alert>
                <WarningCircleIcon aria-hidden />
                <AlertDescription>
                  The {staleReasonSummary(activeSingleDispatch.staleReasons)} changed after this was last sent. Sending again will sync the latest details.
                </AlertDescription>
              </Alert>
            ) : null}

            {!isResend && existingDispatchedStops.length > 0 ? (
              <Alert>
                <WarningCircleIcon aria-hidden />
                <AlertDescription>
                  {isSingle && activeSingleDispatch
                    ? `Currently assigned to ${activeSingleDispatch.driverName} (${formatPhone(activeSingleDispatch.driverPhoneNumber)}). Sending to a new driver will mark the previous dispatch as reassigned.`
                    : `${existingDispatchedStops.length} of the selected stops are already assigned to a driver and will be reassigned.`}
                </AlertDescription>
              </Alert>
            ) : null}

            {!isResend ? (
              <div className="grid gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <Label>Driver</Label>
                  {savedDrivers.length > 0 ? (
                    <div className="flex gap-1" role="group" aria-label="Driver source">
                      <Button
                        type="button"
                        size="xs"
                        variant={effectiveTargetKind === 'saved' ? 'secondary' : 'ghost'}
                        onClick={() => setTargetKind('saved')}
                      >
                        Saved ({savedDrivers.length})
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant={effectiveTargetKind === 'adhoc' ? 'secondary' : 'ghost'}
                        onClick={() => setTargetKind('adhoc')}
                      >
                        <PlusIcon aria-hidden />
                        New / one-time
                      </Button>
                    </div>
                  ) : null}
                </div>

                {driversQuery.isPending ? (
                  <p className="text-xs text-muted-foreground">Loading saved drivers…</p>
                ) : effectiveTargetKind === 'saved' ? (
                  <div className="grid max-h-44 gap-1.5 overflow-y-auto pr-0.5">
                    {savedDrivers.map((driver) => {
                      const active = selectedDriver?.id === driver.id
                      return (
                        <button
                          key={driver.id}
                          type="button"
                          onClick={() => setSelectedDriverId(driver.id)}
                          aria-pressed={active}
                          className={`flex items-center justify-between gap-3 border px-3 py-2 text-left text-sm transition-colors ${
                            active
                              ? 'border-primary bg-primary/5 ring-1 ring-primary'
                              : 'bg-background hover:bg-muted/40'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium">{driver.name}</p>
                            <p className="text-xs text-muted-foreground tabular-nums">
                              {formatPhone(driver.phoneNumber)}
                              {driver.vehicleNumber ? ` · ${driver.vehicleNumber}` : ''}
                            </p>
                          </div>
                          {driver.vehicleCapacityQuintals ? (
                            <Badge variant="outline" className="shrink-0 tabular-nums">
                              {driver.vehicleCapacityQuintals} qtl max
                            </Badge>
                          ) : null}
                        </button>
                      )
                    })}
                  </div>
                ) : (
                  <div className="grid gap-3 border bg-muted/20 p-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="grid gap-1.5">
                        <Label htmlFor="dispatch-driver-name">Driver name</Label>
                        <Input
                          id="dispatch-driver-name"
                          placeholder="e.g. Ramesh"
                          maxLength={80}
                          value={adhocName}
                          onChange={(e) => setAdhocName(e.target.value)}
                        />
                      </div>
                      <div className="grid gap-1.5">
                        <Label htmlFor="dispatch-driver-phone">Mobile number</Label>
                        <Input
                          id="dispatch-driver-phone"
                          inputMode="tel"
                          placeholder="10-digit mobile"
                          maxLength={20}
                          value={adhocPhone}
                          onChange={(e) => setAdhocPhone(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="grid gap-1.5">
                      <Label htmlFor="dispatch-driver-vehicle">
                        Vehicle number <span className="text-muted-foreground">(optional)</span>
                      </Label>
                      <Input
                        id="dispatch-driver-vehicle"
                        placeholder="e.g. AP 05 TG 4321"
                        maxLength={30}
                        value={adhocVehicle}
                        onChange={(e) => setAdhocVehicle(e.target.value)}
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={saveAdhocDriver}
                        onChange={(e) => setSaveAdhocDriver(e.target.checked)}
                        className="size-3.5 accent-primary"
                      />
                      Save this driver to my roster for future pickups
                    </label>
                  </div>
                )}

                {capacityExceeded && selectedDriver ? (
                  <p className="text-xs font-medium text-destructive tabular-nums" role="status">
                    Warning: Total expected load ({totalQuintals} qtl) exceeds {selectedDriver.name}’s saved vehicle capacity ({selectedDriver.vehicleCapacityQuintals} qtl).
                  </p>
                ) : null}
              </div>
            ) : null}

            {isSingle && singleStop ? (
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="dispatch-maps-url">
                    Google Maps link <span className="text-muted-foreground">(optional)</span>
                  </Label>
                  {singleStop.pickupLatitude && singleStop.pickupLongitude ? (
                    <Badge variant="secondary" className="gap-1">
                      <MapPinIcon className="size-3" aria-hidden />
                      GPS pin saved
                    </Badge>
                  ) : null}
                </div>
                <Input
                  id="dispatch-maps-url"
                  type="url"
                  placeholder="Paste Google Maps pin link (otherwise village search link is sent)"
                  value={mapsUrl}
                  onChange={(e) => setMapsUrl(e.target.value)}
                />
              </div>
            ) : null}

            <div className="grid gap-1.5">
              <Label htmlFor="dispatch-instructions">
                Note for driver <span className="text-muted-foreground">(optional)</span>
              </Label>
              <Textarea
                id="dispatch-instructions"
                rows={2}
                maxLength={500}
                placeholder="e.g. Call 30 mins before reaching. Bring weighing scale and 10 gunny bags."
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
              />
            </div>

            {!isResend && existingDispatchedStops.length > 0 ? (
              <div className="grid gap-1.5">
                <Label htmlFor="dispatch-reassign-reason">
                  Reassignment reason <span className="text-muted-foreground">(optional)</span>
                </Label>
                <Input
                  id="dispatch-reassign-reason"
                  maxLength={500}
                  placeholder="e.g. Previous tempo unavailable"
                  value={reassignReason}
                  onChange={(e) => setReassignReason(e.target.value)}
                />
              </div>
            ) : null}

            <div className="grid gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                  Message preview
                </span>
                <span className="text-[11px] text-muted-foreground">
                  Price &amp; bank details are never included
                </span>
              </div>
              <pre className="max-h-44 overflow-auto border bg-muted/35 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
                {previewText}
              </pre>
            </div>

            {error ? (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : null}

            <DialogFooter className="flex-wrap gap-2">
              <DialogClose render={<Button type="button" variant="ghost" disabled={submitting} />}>
                Cancel
              </DialogClose>
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={() => void handleSubmit('manual_copy')}
              >
                <CopyIcon data-icon="inline-start" aria-hidden />
                {isResend ? 'Save & copy' : 'Save & copy text'}
              </Button>
              <Button type="submit" disabled={submitting}>
                <PaperPlaneTiltIcon data-icon="inline-start" aria-hidden />
                {submitting
                  ? 'Saving…'
                  : isResend
                    ? 'Update & open WhatsApp'
                    : 'Save & open WhatsApp'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
