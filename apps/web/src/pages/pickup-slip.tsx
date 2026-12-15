import {
  ArrowSquareOutIcon,
  CameraIcon,
  CheckCircleIcon,
  MapPinIcon,
  PhoneIcon,
  ScalesIcon,
  TruckIcon,
  WarningCircleIcon,
  XIcon,
} from '@phosphor-icons/react'
import { useCallback, useEffect, useState } from 'react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { API_BASE_URL, resolveMediaUrl } from '@/lib/api'
import type { DriverPickupReport } from '@/lib/drivers'
import { convertWeightInput, formatDateForIndia, formatSubmittedAt } from '@/lib/format'
import { formatPhone } from '@/pages/farmer-detail'

type PublicPickupStop = {
  dispatchId: string
  dealId: string
  ref: string
  stopOrder: number
  status: 'active' | 'completed'
  farmerName: string | null
  farmerPhoneNumber: string | null
  farmerVillage: string | null
  farmerMandal: string | null
  pickupScheduledOn: string | null
  pickupLocation: string | null
  mapsUrl: string | null
  mapsExact: boolean
  quantityKg: string
  quantityQuintals: string
  instructions: string | null
  collectedOn: string | null
  collectedWeightQuintals: string | null
  otpRequired: boolean
  otpVerified: boolean
  otpLocked: boolean
  otpAttemptsRemaining: number
  driverReport: DriverPickupReport | null
}

type PublicPickupSlipResponse = {
  businessDate: string
  driverName: string
  vehicleNumber: string | null
  adminPhoneNumber: string | null
  expiresAt: string | null
  stops: PublicPickupStop[]
}

type Unit = 'quintal' | 'kg'

function StopCard({
  token,
  stop,
  multiStop,
  businessDate,
  onReported,
  onOtpState,
}: {
  token: string
  stop: PublicPickupStop
  multiStop: boolean
  businessDate: string
  onReported: (dispatchId: string, report: DriverPickupReport) => void
  onOtpState: (dispatchId: string, patch: { otpLocked: boolean; otpAttemptsRemaining: number }) => void
}) {
  const [formOpen, setFormOpen] = useState(false)
  const [unit, setUnit] = useState<Unit>(stop.driverReport?.unit ?? 'quintal')
  const [quantity, setQuantity] = useState(
    stop.driverReport
      ? stop.driverReport.unit === 'kg'
        ? stop.driverReport.weightKg.replace(/\.?0+$/, '')
        : stop.driverReport.weightQuintals
      : '',
  )
  const [otp, setOtp] = useState('')
  const [note, setNote] = useState(stop.driverReport?.note ?? '')
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl)
    }
  }, [photoPreviewUrl])

  function handleSelectPhoto(file: File | null) {
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl)
    setPhotoFile(file)
    setPhotoPreviewUrl(file ? URL.createObjectURL(file) : null)
  }

  async function submitReport() {
    const trimmed = quantity.trim()
    if (!trimmed) {
      setError('Enter the weighed quantity you collected.')
      return
    }
    const cleanOtp = otp.replace(/\D/g, '')
    if (stop.otpRequired && cleanOtp.length !== 4) {
      setError("Enter the 4-digit pickup code shown on the farmer's app.")
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const formData = new FormData()
      formData.append('quantity', trimmed)
      formData.append('quantityUnit', unit)
      if (stop.otpRequired) formData.append('otp', cleanOtp)
      if (note.trim()) formData.append('note', note.trim())
      if (photoFile) formData.append('photo', photoFile)

      const response = await fetch(
        `${API_BASE_URL}/api/public/pickup/${encodeURIComponent(token)}/stops/${encodeURIComponent(stop.dispatchId)}/report`,
        {
          method: 'POST',
          credentials: 'omit',
          body: formData,
        },
      )
      const payload = (await response.json().catch(() => null)) as
        | {
            driverReport?: DriverPickupReport
            error?: string
            otpLocked?: boolean
            otpAttemptsRemaining?: number
          }
        | null
      if (!response.ok || !payload?.driverReport) {
        if (typeof payload?.otpLocked === 'boolean' && typeof payload?.otpAttemptsRemaining === 'number') {
          onOtpState(stop.dispatchId, {
            otpLocked: payload.otpLocked,
            otpAttemptsRemaining: payload.otpAttemptsRemaining,
          })
          if (payload.otpLocked) setFormOpen(false)
        }
        throw new Error(payload?.error ?? 'Could not save pickup report. Try again.')
      }
      onReported(stop.dispatchId, payload.driverReport)
      setOtp('')
      handleSelectPhoto(null)
      setFormOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save pickup report. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const place = [stop.farmerVillage, stop.farmerMandal].filter(Boolean).join(', ')
  const isToday = stop.pickupScheduledOn === businessDate
  const isOverdue = Boolean(stop.pickupScheduledOn && stop.pickupScheduledOn < businessDate)
  const savedPhotoUrl = resolveMediaUrl(stop.driverReport?.photoUrl)

  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b bg-muted/25 pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="grid gap-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {multiStop ? (
                <Badge variant="outline" className="tabular-nums">
                  Stop {stop.stopOrder}
                </Badge>
              ) : null}
              <span className="font-mono text-xs text-muted-foreground">{stop.ref}</span>
            </div>
            <CardTitle className="text-lg">
              {stop.farmerName ?? 'Cocoa farmer'}
            </CardTitle>
            {place ? <p className="text-xs text-muted-foreground">{place}</p> : null}
          </div>

          <div className="flex flex-col items-end gap-1">
            {stop.status === 'completed' ? (
              <Badge className="gap-1">
                <CheckCircleIcon weight="fill" className="size-3.5" aria-hidden />
                Confirmed
              </Badge>
            ) : stop.driverReport ? (
              <Badge variant="secondary" className="gap-1">
                <CheckCircleIcon weight="fill" className="size-3.5 text-primary" aria-hidden />
                Picked up
              </Badge>
            ) : isOverdue ? (
              <Badge variant="destructive">Overdue</Badge>
            ) : isToday ? (
              <Badge>Today</Badge>
            ) : stop.pickupScheduledOn ? (
              <Badge variant="outline" className="tabular-nums">
                {formatDateForIndia(stop.pickupScheduledOn)}
              </Badge>
            ) : null}
          </div>
        </div>
      </CardHeader>

      <CardContent className="grid gap-4 pt-4">
        {/* Expected quantity highlight */}
        <div className="flex items-baseline justify-between border bg-muted/30 px-3.5 py-2.5 tabular-nums">
          <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Expected quantity
          </span>
          <div className="text-right">
            <span className="font-heading text-xl font-semibold">{stop.quantityQuintals} qtl</span>
            <span className="ml-1.5 text-xs text-muted-foreground">
              ({Number(stop.quantityKg).toLocaleString('en-IN')} kg)
            </span>
          </div>
        </div>

        {/* Pickup location */}
        <div className="grid gap-1 text-sm">
          <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            Pickup location
          </span>
          <p className="whitespace-pre-wrap">{stop.pickupLocation ?? 'Call farmer for directions'}</p>
        </div>

        {stop.instructions ? (
          <div className="border bg-muted/25 px-3 py-2 text-xs">
            <span className="font-medium text-foreground">Admin note: </span>
            <span className="text-muted-foreground">{stop.instructions}</span>
          </div>
        ) : null}

        {/* Big thumb-friendly Call & Navigate buttons */}
        <div className="grid grid-cols-2 gap-2.5">
          {stop.farmerPhoneNumber ? (
            <a
              href={`tel:${stop.farmerPhoneNumber}`}
              className={buttonVariants({ variant: 'outline', size: 'lg', className: 'w-full' })}
            >
              <PhoneIcon data-icon="inline-start" aria-hidden />
              Call farmer
            </a>
          ) : (
            <Button variant="outline" size="lg" disabled className="w-full">
              No phone
            </Button>
          )}

          {stop.mapsUrl ? (
            <a
              href={stop.mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: 'outline', size: 'lg', className: 'w-full' })}
            >
              <MapPinIcon data-icon="inline-start" aria-hidden />
              {stop.mapsExact ? 'Navigate' : 'Maps (approx)'}
              <ArrowSquareOutIcon className="size-3.5" aria-hidden />
            </a>
          ) : (
            <Button variant="outline" size="lg" disabled className="w-full">
              No Maps link
            </Button>
          )}
        </div>

        {/* Completed / Reported / Mark Picked Up section */}
        <div className="border-t pt-3.5">
          {stop.status === 'completed' ? (
            <div className="grid gap-2 text-sm tabular-nums">
              <div className="flex items-center gap-2 font-medium text-primary">
                <CheckCircleIcon weight="fill" className="size-4 shrink-0" aria-hidden />
                <span>
                  Collection confirmed
                  {stop.collectedWeightQuintals ? ` · ${stop.collectedWeightQuintals} qtl` : ''}
                  {stop.collectedOn ? ` on ${formatDateForIndia(stop.collectedOn)}` : ''}
                </span>
              </div>
              {savedPhotoUrl ? (
                <a href={savedPhotoUrl} target="_blank" rel="noopener noreferrer" className="block w-fit">
                  <img
                    src={savedPhotoUrl}
                    alt="Uploaded scale photo"
                    className="h-24 w-32 rounded border object-cover"
                  />
                </a>
              ) : null}
            </div>
          ) : stop.otpLocked ? (
            <Alert variant="destructive">
              <WarningCircleIcon aria-hidden />
              <AlertDescription>
                Pickup code locked after too many wrong attempts. Please call the admin to confirm collection or resend pickup details.
              </AlertDescription>
            </Alert>
          ) : formOpen ? (
            <form
              className="grid gap-3.5"
              onSubmit={(event) => {
                event.preventDefault()
                void submitReport()
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <ScalesIcon className="size-4 text-primary" aria-hidden />
                  Enter weighed quantity
                </span>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  disabled={submitting}
                  onClick={() => {
                    setFormOpen(false)
                    setError(null)
                  }}
                >
                  Cancel
                </Button>
              </div>

              <div className="grid gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor={`slip-weight-${stop.dispatchId}`}>
                    Picked up ({unit === 'quintal' ? 'quintals' : 'kg'})
                  </Label>
                  <div className="flex gap-1" role="group" aria-label="Weight unit">
                    {(['quintal', 'kg'] as const).map((nextUnit) => (
                      <Button
                        key={nextUnit}
                        type="button"
                        size="xs"
                        variant={unit === nextUnit ? 'default' : 'outline'}
                        onClick={() => {
                          setQuantity((current) => convertWeightInput(current, unit, nextUnit))
                          setUnit(nextUnit)
                        }}
                      >
                        {nextUnit === 'quintal' ? 'Quintals' : 'Kg'}
                      </Button>
                    ))}
                  </div>
                </div>
                <Input
                  id={`slip-weight-${stop.dispatchId}`}
                  inputMode="decimal"
                  placeholder={
                    unit === 'quintal'
                      ? `e.g. ${stop.quantityQuintals}`
                      : `e.g. ${Number(stop.quantityKg)}`
                  }
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="h-11 text-base"
                />
              </div>

              {stop.otpRequired ? (
                <div className="grid gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor={`slip-otp-${stop.dispatchId}`}>Farmer pickup code (4 digits)</Label>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {stop.otpAttemptsRemaining} {stop.otpAttemptsRemaining === 1 ? 'try' : 'tries'} left
                    </span>
                  </div>
                  <Input
                    id={`slip-otp-${stop.dispatchId}`}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={4}
                    placeholder="e.g. 4829"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className="h-12 text-center font-mono text-2xl tracking-[0.4em] tabular-nums"
                  />
                  <p className="text-xs text-muted-foreground">
                    Ask the farmer for the 4-digit code shown on their Farmbridge app after weighing.
                  </p>
                </div>
              ) : null}

              <div className="grid gap-1.5">
                <Label htmlFor={`slip-note-${stop.dispatchId}`}>
                  Note <span className="text-muted-foreground">(optional)</span>
                </Label>
                <Textarea
                  id={`slip-note-${stop.dispatchId}`}
                  rows={2}
                  maxLength={500}
                  placeholder="e.g. 9 gunny bags loaded"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor={`slip-photo-${stop.dispatchId}`}>
                  Weighing scale / sacks photo <span className="text-muted-foreground">(optional)</span>
                </Label>
                {photoPreviewUrl ? (
                  <div className="relative w-fit">
                    <img
                      src={photoPreviewUrl}
                      alt="Scale photo preview"
                      className="h-28 w-40 rounded border object-cover"
                    />
                    <button
                      type="button"
                      aria-label="Remove photo"
                      onClick={() => handleSelectPhoto(null)}
                      className="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full bg-destructive text-destructive-foreground shadow"
                    >
                      <XIcon className="size-3.5" aria-hidden />
                    </button>
                  </div>
                ) : (
                  <label
                    htmlFor={`slip-photo-${stop.dispatchId}`}
                    className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed bg-muted/25 px-3 py-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/45"
                  >
                    <CameraIcon className="size-4" aria-hidden />
                    <span>Take or choose photo (max 5 MB)</span>
                    <input
                      id={`slip-photo-${stop.dispatchId}`}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/*"
                      capture="environment"
                      className="sr-only"
                      onChange={(e) => handleSelectPhoto(e.target.files?.[0] ?? null)}
                    />
                  </label>
                )}
              </div>

              {error ? (
                <p className="text-sm text-destructive" role="alert">
                  {error}
                </p>
              ) : null}

              <Button type="submit" size="lg" disabled={submitting} className="w-full">
                <CheckCircleIcon data-icon="inline-start" aria-hidden />
                {submitting ? 'Submitting…' : 'Submit picked-up weight'}
              </Button>
            </form>
          ) : stop.driverReport ? (
            <div className="grid gap-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="grid gap-0.5 text-sm tabular-nums">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium text-primary">
                      Reported {stop.driverReport.weightQuintals} qtl ({Number(stop.driverReport.weightKg).toLocaleString('en-IN')} kg)
                    </span>
                    {stop.driverReport.otpVerified ? (
                      <Badge variant="secondary" className="text-[10px]">
                        Code verified
                      </Badge>
                    ) : null}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    Sent {formatSubmittedAt(stop.driverReport.reportedAt)} · Waiting for admin confirmation
                  </span>
                </div>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => setFormOpen(true)}
                >
                  Edit
                </Button>
              </div>
              {stop.driverReport.note ? (
                <p className="text-xs text-muted-foreground">Note: {stop.driverReport.note}</p>
              ) : null}
              {savedPhotoUrl ? (
                <a href={savedPhotoUrl} target="_blank" rel="noopener noreferrer" className="block w-fit">
                  <img
                    src={savedPhotoUrl}
                    alt="Uploaded scale photo"
                    className="h-24 w-32 rounded border object-cover"
                  />
                </a>
              ) : null}
            </div>
          ) : (
            <Button
              type="button"
              size="lg"
              className="w-full"
              onClick={() => setFormOpen(true)}
            >
              <ScalesIcon data-icon="inline-start" aria-hidden />
              Mark picked up
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

export function PickupSlipPage({ token }: { token: string }) {
  const [data, setData] = useState<PublicPickupSlipResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadNonce, setReloadNonce] = useState(0)

  const fetchSlip = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch(
      `${API_BASE_URL}/api/public/pickup/${encodeURIComponent(token)}`,
      { credentials: 'omit', signal },
    )
    const payload = (await response.json().catch(() => null)) as
      | (PublicPickupSlipResponse & { error?: string })
      | null
    if (!response.ok || !payload?.stops) {
      throw new Error(payload?.error ?? 'Could not load this pickup slip.')
    }
    return payload
  }, [token])

  useEffect(() => {
    const controller = new AbortController()
    void fetchSlip(controller.signal)
      .then((payload) => {
        setData(payload)
        setError(null)
      })
      .catch((err) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Could not load this pickup slip.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [fetchSlip, reloadNonce])

  function retry() {
    setLoading(true)
    setError(null)
    setReloadNonce((n) => n + 1)
  }

  function handleReported(dispatchId: string, report: DriverPickupReport) {
    setData((current) =>
      current
        ? {
            ...current,
            stops: current.stops.map((stop) =>
              stop.dispatchId === dispatchId
                ? {
                    ...stop,
                    driverReport: report,
                    otpRequired: false,
                    otpVerified: report.otpVerified,
                    otpLocked: false,
                  }
                : stop,
            ),
          }
        : current,
    )
  }

  function handleOtpState(
    dispatchId: string,
    patch: { otpLocked: boolean; otpAttemptsRemaining: number },
  ) {
    setData((current) =>
      current
        ? {
            ...current,
            stops: current.stops.map((stop) =>
              stop.dispatchId === dispatchId ? { ...stop, ...patch } : stop,
            ),
          }
        : current,
    )
  }

  const completedOrReported =
    data?.stops.filter((s) => s.status === 'completed' || Boolean(s.driverReport)).length ?? 0

  return (
    <main className="min-h-screen bg-muted/40">
      <div className="mx-auto grid w-full max-w-lg gap-5 px-4 py-6">
        {/* Compact brand header */}
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className="flex size-8 items-center justify-center bg-primary font-heading text-sm text-primary-foreground"
              aria-hidden="true"
            >
              F
            </span>
            <div className="grid leading-tight">
              <span className="font-heading text-base font-medium">Farmbridge Pickup Slip</span>
              {data ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <TruckIcon className="size-3.5" aria-hidden />
                  {data.driverName}
                  {data.vehicleNumber ? ` · ${data.vehicleNumber}` : ''}
                </span>
              ) : null}
            </div>
          </div>
          {data && data.stops.length > 1 ? (
            <Badge variant="secondary" className="tabular-nums">
              {completedOrReported}/{data.stops.length} done
            </Badge>
          ) : null}
        </header>

        {loading ? (
          <Card>
            <CardContent className="flex min-h-40 items-center justify-center text-sm text-muted-foreground">
              Loading pickup details…
            </CardContent>
          </Card>
        ) : error || !data ? (
          <Alert variant="destructive">
            <WarningCircleIcon aria-hidden />
            <AlertDescription className="grid gap-3">
              <span>{error ?? 'This pickup slip is unavailable.'}</span>
              <Button size="sm" variant="outline" className="w-fit" onClick={retry}>
                Try again
              </Button>
            </AlertDescription>
          </Alert>
        ) : (
          <div className="grid gap-4">
            {data.stops.map((stop) => (
              <StopCard
                key={stop.dispatchId}
                token={token}
                stop={stop}
                multiStop={data.stops.length > 1}
                businessDate={data.businessDate}
                onReported={handleReported}
                onOtpState={handleOtpState}
              />
            ))}

            {data.adminPhoneNumber ? (
              <div className="flex items-center justify-between gap-3 border bg-background px-4 py-3 text-xs">
                <span className="text-muted-foreground">Need help or farmer not reachable?</span>
                <a
                  href={`tel:${data.adminPhoneNumber}`}
                  className={buttonVariants({ size: 'xs', variant: 'outline' })}
                >
                  <PhoneIcon aria-hidden />
                  Call Admin ({formatPhone(data.adminPhoneNumber)})
                </a>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </main>
  )
}
