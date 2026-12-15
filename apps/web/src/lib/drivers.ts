import { queryOptions } from '@tanstack/react-query'

import { apiRequest } from '@/lib/api'
import { queryKeys } from '@/lib/queries'

export type DispatchChannel = 'whatsapp_link' | 'manual_copy' | 'whatsapp_api' | 'arattai_api'

export type Driver = {
  id: string
  name: string
  phoneNumber: string
  vehicleNumber: string | null
  vehicleCapacityQuintals: string | null
  notes: string | null
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export type DriverPickupReport = {
  weightKg: string
  weightQuintals: string
  unit: 'kg' | 'quintal'
  note: string | null
  photoUrl: string | null
  reportedAt: string
  otpVerified: boolean
}

export type ActiveDispatchSummary = {
  id: string
  batchId: string | null
  stopOrder: number | null
  driverId: string | null
  driverName: string
  driverPhoneNumber: string
  vehicleNumber: string | null
  channel: DispatchChannel
  instructions: string | null
  dispatchedAt: string
  lastResentAt: string | null
  slipTokenExpiresAt: string | null
  otpLocked: boolean
  driverReport: DriverPickupReport | null
  isStale: boolean
  staleReasons: Array<'pickup_date' | 'pickup_location' | 'maps_url'>
}

export type DispatchStopPreview = {
  dealId: string
  farmerName: string | null
  farmerPhoneNumber: string | null
  farmerVillage: string | null
  farmerMandal: string | null
  pickupScheduledOn: string | null
  pickupLocation: string | null
  pickupLatitude: string | null
  pickupLongitude: string | null
  pickupMapsUrl: string | null
  quantityKg: string
  quantityQuintals: string
  dispatch: ActiveDispatchSummary | null
}

export type SingleDispatchResponse = {
  dispatch: ActiveDispatchSummary
  message: string
  slipUrl: string
  whatsappUrl: string
  previousDriver: {
    driverName: string
    driverPhoneNumber: string
  } | null
}

export type ResendDispatchResponse = {
  dispatch: ActiveDispatchSummary
  message: string
  slipUrl: string
  whatsappUrl: string
}

export type BatchDispatchResponse = {
  batchId: string
  dispatches: Array<{ dealId: string; dispatch: ActiveDispatchSummary }>
  totalQuantityQuintals: string
  capacityExceeded: boolean
  message: string
  slipUrl: string
  whatsappUrl: string
  previousDrivers: Array<{
    dealId: string
    driverName: string
    driverPhoneNumber: string
  }>
}

export function driversQueryOptions(includeInactive = false) {
  return queryOptions({
    queryKey: queryKeys.driversList(includeInactive),
    queryFn: ({ signal }) =>
      apiRequest<{ drivers: Driver[] }>(
        `/api/admin/drivers${includeInactive ? '?includeInactive=true' : ''}`,
        { signal },
      ),
  })
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function formatPickupDate(isoDate: string | null, businessDate?: string): string {
  if (!isoDate) return 'Unscheduled'
  const [year, monthStr, dayStr] = isoDate.split('-')
  const monthIdx = Number(monthStr) - 1
  const day = Number(dayStr)
  if (!year || Number.isNaN(monthIdx) || Number.isNaN(day) || !MONTHS[monthIdx]) return isoDate
  const shortDate = `${day} ${MONTHS[monthIdx]}`
  if (businessDate) {
    if (isoDate === businessDate) return `Today (${shortDate})`
    const todayUtc = Date.parse(`${businessDate}T00:00:00Z`)
    const targetUtc = Date.parse(`${isoDate}T00:00:00Z`)
    if (!Number.isNaN(todayUtc) && !Number.isNaN(targetUtc)) {
      const diffDays = Math.round((targetUtc - todayUtc) / 86_400_000)
      if (diffDays === 1) return `Tomorrow (${shortDate})`
    }
  }
  return `${shortDate} ${year}`
}

function formatPhone(phoneNumber: string | null): string {
  if (!phoneNumber) return 'Not available'
  const digits = phoneNumber.replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`
  }
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`
  }
  return phoneNumber
}

function formatKgClean(quantityKg: string): string {
  const num = Number(quantityKg)
  if (!Number.isFinite(num)) return quantityKg
  return Number.isInteger(num) ? num.toLocaleString('en-IN') : num.toFixed(2).replace(/\.?0+$/, '')
}

function shortDealRef(dealId: string): string {
  return `FB-${dealId.slice(0, 6).toUpperCase()}`
}

export function resolvePreviewMapsLink(stop: {
  pickupLatitude: string | null
  pickupLongitude: string | null
  pickupMapsUrl: string | null
  pickupLocation: string | null
  farmerVillage: string | null
  farmerMandal: string | null
}): { url: string; exact: boolean } | null {
  if (stop.pickupLatitude && stop.pickupLongitude) {
    return {
      url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${stop.pickupLatitude},${stop.pickupLongitude}`,
      )}`,
      exact: true,
    }
  }
  if (stop.pickupMapsUrl?.trim()) {
    return { url: stop.pickupMapsUrl.trim(), exact: true }
  }
  const parts = [stop.pickupLocation, stop.farmerVillage, stop.farmerMandal]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part))
  if (parts.length === 0) return null
  return {
    url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(parts.join(', '))}`,
    exact: false,
  }
}

export function previewDriverMessage(
  stops: DispatchStopPreview[],
  options: {
    businessDate?: string
    instructions?: string | null
    adminPhoneNumber?: string | null
  } = {},
): string {
  if (stops.length === 0) return ''
  if (stops.length === 1) {
    const stop = stops[0]!
    const place = [stop.farmerVillage, stop.farmerMandal].filter(Boolean).join(', ')
    const maps = resolvePreviewMapsLink(stop)
    const lines: string[] = [
      `FARMBRIDGE PICKUP (${shortDealRef(stop.dealId)})`,
      `Date: ${formatPickupDate(stop.pickupScheduledOn, options.businessDate)}`,
      '',
      `Farmer: ${stop.farmerName ?? 'Farmer'}`,
      `Phone: ${formatPhone(stop.farmerPhoneNumber)}`,
      `Qty to pick up: ${stop.quantityQuintals} qtl (${formatKgClean(stop.quantityKg)} kg)`,
      '',
    ]
    if (place) lines.push(`Village/Mandal: ${place}`)
    lines.push(`Address: ${stop.pickupLocation ?? 'Call farmer for directions'}`)
    if (maps) lines.push(`${maps.exact ? 'Maps' : 'Maps (approx)'}: ${maps.url}`)
    if (options.instructions?.trim()) lines.push('', `Note: ${options.instructions.trim()}`)
    lines.push('', 'Pickup slip (call, navigate & mark picked up): [generated link]')
    if (options.adminPhoneNumber) lines.push('', `Admin contact: ${formatPhone(options.adminPhoneNumber)}`)
    return lines.join('\n')
  }

  const totalKg = stops.reduce((sum, s) => sum + (Number(s.quantityKg) || 0), 0)
  const totalQtl = (totalKg / 100).toFixed(2).replace(/\.?0+$/, '')
  const uniqueDates = Array.from(new Set(stops.map((s) => s.pickupScheduledOn).filter(Boolean)))
  const headerDate =
    uniqueDates.length === 1
      ? formatPickupDate(uniqueDates[0]!, options.businessDate)
      : options.businessDate
        ? formatPickupDate(options.businessDate, options.businessDate)
        : 'Scheduled'

  const lines: string[] = [
    `FARMBRIDGE PICKUP ROUTE — ${headerDate}`,
    `${stops.length} stops · Total: ${totalQtl} qtl (${formatKgClean(totalKg.toFixed(3))} kg)`,
    '',
  ]

  for (const [idx, stop] of stops.entries()) {
    const place = [stop.farmerVillage, stop.farmerMandal].filter(Boolean).join(', ')
    const maps = resolvePreviewMapsLink(stop)
    lines.push(
      `${idx + 1}. ${stop.farmerName ?? 'Farmer'} (${shortDealRef(stop.dealId)}) · ${stop.quantityQuintals} qtl (${formatKgClean(stop.quantityKg)} kg)`,
    )
    lines.push(`   Phone: ${formatPhone(stop.farmerPhoneNumber)}`)
    if (uniqueDates.length > 1 && stop.pickupScheduledOn) {
      lines.push(`   Date: ${formatPickupDate(stop.pickupScheduledOn, options.businessDate)}`)
    }
    const addrParts = [place, stop.pickupLocation].filter(Boolean)
    lines.push(`   Location: ${addrParts.join(' — ') || 'Call farmer for directions'}`)
    if (maps) lines.push(`   ${maps.exact ? 'Maps' : 'Maps (approx)'}: ${maps.url}`)
    lines.push('')
  }

  if (options.instructions?.trim()) lines.push(`Note: ${options.instructions.trim()}`)
  lines.push('Pickup slip (call, navigate & mark stops picked up): [generated link]')
  if (options.adminPhoneNumber) lines.push(`Admin contact: ${formatPhone(options.adminPhoneNumber)}`)
  return lines.join('\n').trimEnd()
}

export function staleReasonSummary(reasons: ActiveDispatchSummary['staleReasons']): string {
  const labels = reasons.map((reason) => {
    switch (reason) {
      case 'pickup_date':
        return 'pickup date'
      case 'pickup_location':
        return 'pickup address'
      case 'maps_url':
        return 'Maps pin'
    }
  })
  if (labels.length === 0) return 'Pickup details'
  if (labels.length === 1) return labels[0]!
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`
  return `${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`
}

/** Attempts to open WhatsApp in a new tab; returns true if the browser didn't block the popup. */
export function openWhatsAppUrl(url: string): boolean {
  try {
    const opened = window.open(url, '_blank', 'noopener,noreferrer')
    return Boolean(opened)
  } catch {
    return false
  }
}
