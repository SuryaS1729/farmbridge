export function formatPrice(value: string) {
  const [whole, fraction = ''] = value.split('.')
  const trimmedFraction = fraction.replace(/0+$/, '')
  return trimmedFraction ? `${whole}.${trimmedFraction}` : whole
}

export function formatSubmittedAt(value: string) {
  const date = new Date(value)
  const dateParts: Record<string, string> = {}
  for (const part of new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)) {
    dateParts[part.type] = part.value
  }
  const time = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
  return formatDateForIndia(dateParts.year + '-' + dateParts.month + '-' + dateParts.day) + ' · ' + time
}

export function formatDateForIndia(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  return match ? match[3] + '-' + match[2] + '-' + match[1] : value
}

export function indianDateToIso(value: string) {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value)
  if (!match) return null
  const isoDate = match[3] + '-' + match[2] + '-' + match[1]
  const parsed = new Date(isoDate + 'T00:00:00.000Z')
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === isoDate
    ? isoDate
    : null
}

export function greetingForIndia(now: number) {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23' }).format(now),
  )
  if (hour < 12) return 'Good morning.'
  return hour < 17 ? 'Good afternoon.' : 'Good evening.'
}

/** Time left on a quote; `urgent` once under two hours remain. */
export function formatExpiry(expiresAt: string, now: number) {
  const minutes = Math.floor((new Date(expiresAt).getTime() - now) / 60_000)
  if (minutes < 0) return { label: 'Expired', urgent: true }
  if (minutes < 60) return { label: `Expires in ${Math.max(minutes, 1)}m`, urgent: true }
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return { label: `Expires in ${hours}h`, urgent: hours < 2 }
  return { label: `Expires ${formatSubmittedAt(expiresAt)}`, urgent: false }
}

export function formatTimeForIndia(value: number) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }).format(value)
}

/** Rupees with Indian digit grouping; paise only when there are any, e.g. ₹1,27,750 or ₹30,314.87. */
export function formatRupees(value: string) {
  const trimmed = value.trim()
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(trimmed)
  if (!match) return `₹${value}`
  const [, sign, whole, fraction = ''] = match
  const grouped = new Intl.NumberFormat('en-IN').format(BigInt(whole))
  const paise = fraction.padEnd(2, '0').slice(0, 2)
  const isZero = BigInt(whole) === 0n && paise === '00'
  return `${sign && !isZero ? '-' : ''}₹${grouped}${paise === '00' ? '' : `.${paise}`}`
}

/**
 * Converts a typed weight between quintals (up to 2 decimals) and kg (up to 3 decimals)
 * using exact integer math so toggling units never causes a 100× entry mistake.
 */
export function convertWeightInput(value: string, from: 'quintal' | 'kg', to: 'quintal' | 'kg'): string {
  if (from === to) return value
  const trimmed = value.trim()
  if (!trimmed) return ''
  const kg = weightToKg(trimmed, from)
  if (!kg) return value
  if (to === 'kg') {
    return formatPrice(kg)
  }
  const [wholeKg, fracKg = ''] = kg.split('.')
  const milliKg = BigInt(wholeKg) * 1000n + BigInt(fracKg.padEnd(3, '0'))
  // 1 quintal = 100 kg = 100_000 milliKg; round half-up to 2 decimal places (1_000 milliKg = 0.01 quintal).
  const hundredths = (milliKg + 500n) / 1000n
  const qWhole = hundredths / 100n
  const qFrac = (hundredths % 100n).toString().padStart(2, '0').replace(/0+$/, '')
  return qFrac ? `${qWhole}.${qFrac}` : qWhole.toString()
}

/** Escapes a single CSV cell, neutralizing spreadsheet formula prefixes as well. */
export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return ''
  let str = String(value)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

/** Builds a UTF-8 CSV string (with BOM for Excel compatibility) and triggers a browser download. */
export function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ]
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

/**
 * What a weight is worth at a price per kg, as a rupee string with two decimals: the same
 * exact sum the API makes (kg to three decimals × price to two, rounded half up to the paisa).
 * Null when either value isn't a plain decimal.
 */
export function payableFor(weightKg: string, pricePerKg: string) {
  const kg = /^(\d+)(?:\.(\d{1,3}))?$/.exec(weightKg)
  const price = /^(\d+)(?:\.(\d{1,2})\d*)?$/.exec(pricePerKg)
  if (!kg || !price) return null
  const milliKg = BigInt(kg[1]) * 1000n + BigInt((kg[2] ?? '').padEnd(3, '0'))
  const pricePaise = BigInt(price[1]) * 100n + BigInt((price[2] ?? '').padEnd(2, '0'))
  const paise = (milliKg * pricePaise + 500n) / 1000n
  return `${paise / 100n}.${(paise % 100n).toString().padStart(2, '0')}`
}

/** A weight typed in quintals or kg, as kg with up to three decimals; null if it isn't a valid entry. */
export function weightToKg(value: string, unit: 'quintal' | 'kg') {
  const pattern = unit === 'kg' ? /^(\d{1,9})(?:\.(\d{1,3}))?$/ : /^(\d{1,7})(?:\.(\d{1,2}))?$/
  const match = pattern.exec(value.trim())
  if (!match) return null
  const milliKg =
    unit === 'kg'
      ? BigInt(match[1]) * 1000n + BigInt((match[2] ?? '').padEnd(3, '0'))
      : (BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0'))) * 1000n
  return `${milliKg / 1000n}.${(milliKg % 1000n).toString().padStart(3, '0')}`
}
