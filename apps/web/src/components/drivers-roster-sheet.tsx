import {
  PencilSimpleIcon,
  PhoneIcon,
  PlusIcon,
  TruckIcon,
  XIcon,
} from '@phosphor-icons/react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SheetContent } from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { apiRequest, getErrorMessage } from '@/lib/api'
import { driversQueryOptions, type Driver } from '@/lib/drivers'
import { invalidateQueries, queryKeys } from '@/lib/queries'
import { toastSuccess } from '@/lib/toast'
import { formatPhone } from '@/pages/farmer-detail'

type FormState = {
  mode: 'create' | 'edit'
  driverId: string | null
  name: string
  phoneNumber: string
  vehicleNumber: string
  vehicleCapacityQuintals: string
  notes: string
  isActive: boolean
}

function emptyCreateForm(): FormState {
  return {
    mode: 'create',
    driverId: null,
    name: '',
    phoneNumber: '',
    vehicleNumber: '',
    vehicleCapacityQuintals: '',
    notes: '',
    isActive: true,
  }
}

function formFromDriver(driver: Driver): FormState {
  return {
    mode: 'edit',
    driverId: driver.id,
    name: driver.name,
    phoneNumber: driver.phoneNumber,
    vehicleNumber: driver.vehicleNumber ?? '',
    vehicleCapacityQuintals: driver.vehicleCapacityQuintals ?? '',
    notes: driver.notes ?? '',
    isActive: driver.isActive,
  }
}

export function DriversRosterSheet({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const query = useQuery({
    ...driversQueryOptions(true),
    enabled: open,
  })
  const drivers = useMemo(() => query.data?.drivers ?? [], [query.data])
  const activeDrivers = useMemo(() => drivers.filter((d) => d.isActive), [drivers])
  const inactiveDrivers = useMemo(() => drivers.filter((d) => !d.isActive), [drivers])

  const [form, setForm] = useState<FormState | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [togglingId, setTogglingId] = useState<string | null>(null)

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiRequest<{ driver: Driver }>('/api/admin/drivers', { method: 'POST', body }),
    onSuccess: () => invalidateQueries(queryKeys.drivers),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      apiRequest<{ driver: Driver }>(`/api/admin/drivers/${id}`, { method: 'PATCH', body }),
    onSuccess: () => invalidateQueries(queryKeys.drivers),
  })

  const saving = createMutation.isPending || updateMutation.isPending

  async function submitForm() {
    if (!form) return
    const name = form.name.trim()
    const phone = form.phoneNumber.trim()
    if (name.length < 2) {
      setFormError("Enter the driver's name (at least 2 characters).")
      return
    }
    if (phone.replace(/\D/g, '').length < 10) {
      setFormError('Enter a valid 10-digit Indian mobile number.')
      return
    }
    setFormError(null)
    const body = {
      name,
      phoneNumber: phone,
      vehicleNumber: form.vehicleNumber.trim() || null,
      vehicleCapacityQuintals: form.vehicleCapacityQuintals.trim() || null,
      notes: form.notes.trim() || null,
    }
    try {
      if (form.mode === 'create') {
        await createMutation.mutateAsync(body)
        toastSuccess(`Added ${name} to your driver roster.`)
      } else if (form.driverId) {
        await updateMutation.mutateAsync({
          id: form.driverId,
          body: { ...body, isActive: form.isActive },
        })
        toastSuccess(`Updated ${name}.`)
      }
      setForm(null)
    } catch (requestError) {
      setFormError(getErrorMessage(requestError))
    }
  }

  async function toggleActive(driver: Driver) {
    setTogglingId(driver.id)
    setFormError(null)
    try {
      await updateMutation.mutateAsync({
        id: driver.id,
        body: {
          name: driver.name,
          phoneNumber: driver.phoneNumber,
          vehicleNumber: driver.vehicleNumber,
          vehicleCapacityQuintals: driver.vehicleCapacityQuintals,
          notes: driver.notes,
          isActive: !driver.isActive,
        },
      })
      toastSuccess(driver.isActive ? `${driver.name} deactivated.` : `${driver.name} reactivated.`)
    } catch (requestError) {
      setFormError(getErrorMessage(requestError))
    } finally {
      setTogglingId(null)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          setForm(null)
          setFormError(null)
        }
        onOpenChange(nextOpen)
      }}
    >
      <SheetContent>
        <header className="flex items-start justify-between gap-3 border-b px-5 py-4">
          <div className="grid gap-1">
            <DialogTitle className="flex items-center gap-2 text-lg">
              <TruckIcon className="size-5 text-primary" aria-hidden />
              Pickup drivers
            </DialogTitle>
            <DialogDescription>
              Save regular drivers and truck capacities for quick 1-click dispatch.
            </DialogDescription>
          </div>
          <DialogClose render={<Button variant="ghost" size="icon-sm" aria-label="Close" />}>
            <XIcon aria-hidden />
          </DialogClose>
        </header>

        <div className="grid flex-1 content-start gap-5 overflow-y-auto p-5">
          {form ? (
            <form
              className="grid gap-3.5 border bg-muted/25 p-4"
              onSubmit={(event) => {
                event.preventDefault()
                void submitForm()
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-medium">
                  {form.mode === 'create' ? 'Add driver' : `Edit ${form.name || 'driver'}`}
                </h3>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  disabled={saving}
                  onClick={() => {
                    setForm(null)
                    setFormError(null)
                  }}
                >
                  Cancel
                </Button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="roster-driver-name">Name</Label>
                  <Input
                    id="roster-driver-name"
                    placeholder="e.g. Ramesh"
                    maxLength={80}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="roster-driver-phone">Mobile number</Label>
                  <Input
                    id="roster-driver-phone"
                    inputMode="tel"
                    placeholder="10-digit mobile"
                    maxLength={20}
                    value={form.phoneNumber}
                    onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="roster-driver-vehicle">
                    Vehicle no. <span className="text-muted-foreground">(optional)</span>
                  </Label>
                  <Input
                    id="roster-driver-vehicle"
                    placeholder="e.g. AP 05 TG 4321"
                    maxLength={30}
                    value={form.vehicleNumber}
                    onChange={(e) => setForm({ ...form, vehicleNumber: e.target.value })}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="roster-driver-capacity">
                    Capacity (qtl) <span className="text-muted-foreground">(optional)</span>
                  </Label>
                  <Input
                    id="roster-driver-capacity"
                    inputMode="decimal"
                    placeholder="e.g. 10"
                    value={form.vehicleCapacityQuintals}
                    onChange={(e) => setForm({ ...form, vehicleCapacityQuintals: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="roster-driver-notes">
                  Notes <span className="text-muted-foreground">(optional)</span>
                </Label>
                <Textarea
                  id="roster-driver-notes"
                  rows={2}
                  maxLength={500}
                  placeholder="e.g. Covers Eluru & Rampachodavaram; carries digital weighing scale"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </div>

              {formError ? (
                <p className="text-sm text-destructive" role="alert">
                  {formError}
                </p>
              ) : null}

              <div className="flex justify-end gap-2">
                <Button type="submit" size="sm" disabled={saving}>
                  {saving ? 'Saving…' : form.mode === 'create' ? 'Save driver' : 'Save changes'}
                </Button>
              </div>
            </form>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground tabular-nums">
                {activeDrivers.length} active {activeDrivers.length === 1 ? 'driver' : 'drivers'}
              </p>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setFormError(null)
                  setForm(emptyCreateForm())
                }}
              >
                <PlusIcon data-icon="inline-start" aria-hidden />
                Add driver
              </Button>
            </div>
          )}

          {formError && !form ? (
            <Alert variant="destructive">
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          ) : null}

          {query.isPending ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Loading drivers…</p>
          ) : query.isError ? (
            <Alert variant="destructive">
              <AlertDescription className="flex items-center justify-between gap-2">
                {getErrorMessage(query.error)}
                <Button size="xs" variant="outline" onClick={() => void query.refetch()}>
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          ) : drivers.length === 0 ? (
            <div className="border border-dashed p-6 text-center text-sm text-muted-foreground">
              No saved drivers yet. Add your regular pickup drivers here so you can assign them in one click.
            </div>
          ) : (
            <div className="grid gap-5">
              {activeDrivers.length > 0 ? (
                <div className="grid gap-2.5">
                  {activeDrivers.map((driver) => (
                    <div key={driver.id} className="grid gap-2 border bg-background p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="grid gap-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium">{driver.name}</span>
                            {driver.vehicleNumber ? (
                              <Badge variant="outline" className="tabular-nums">
                                {driver.vehicleNumber}
                              </Badge>
                            ) : null}
                            {driver.vehicleCapacityQuintals ? (
                              <Badge variant="secondary" className="tabular-nums">
                                {driver.vehicleCapacityQuintals} qtl max
                              </Badge>
                            ) : null}
                          </div>
                          <a
                            href={`tel:${driver.phoneNumber}`}
                            className="inline-flex w-fit items-center gap-1 text-xs text-muted-foreground tabular-nums underline-offset-4 hover:text-foreground hover:underline"
                          >
                            <PhoneIcon className="size-3.5" aria-hidden />
                            {formatPhone(driver.phoneNumber)}
                          </a>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() => {
                              setFormError(null)
                              setForm(formFromDriver(driver))
                            }}
                          >
                            <PencilSimpleIcon aria-hidden />
                            Edit
                          </Button>
                          <Button
                            type="button"
                            size="xs"
                            variant="ghost"
                            disabled={togglingId === driver.id}
                            onClick={() => void toggleActive(driver)}
                          >
                            Deactivate
                          </Button>
                        </div>
                      </div>
                      {driver.notes ? (
                        <p className="text-xs text-muted-foreground">{driver.notes}</p>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}

              {inactiveDrivers.length > 0 ? (
                <div className="grid gap-2">
                  <h4 className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                    Inactive ({inactiveDrivers.length})
                  </h4>
                  {inactiveDrivers.map((driver) => (
                    <div
                      key={driver.id}
                      className="flex items-center justify-between gap-2 border bg-muted/20 px-3.5 py-2.5 opacity-80"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">{driver.name}</p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {formatPhone(driver.phoneNumber)}
                          {driver.vehicleNumber ? ` · ${driver.vehicleNumber}` : ''}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        disabled={togglingId === driver.id}
                        onClick={() => void toggleActive(driver)}
                      >
                        Reactivate
                      </Button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          )}
        </div>
      </SheetContent>
    </Dialog>
  )
}
