import { Link } from '@tanstack/react-router'

import { FarmerAvatar } from '@/components/farmer-avatar'
import { formatPrice } from '@/lib/format'

export type FarmerDetails = {
  farmerUserId: string
  farmerPhoneNumber: string | null
  farmerAvatarUrl?: string | null
  farmerName: string | null
  farmerVillage: string | null
  farmerMandal: string | null
  farmerFarmSizeAcres: string | null
  farmerCocoaTreeCount: number | null
}

export function farmerLabel(farmer: FarmerDetails, fallback = 'this farmer') {
  return farmer.farmerName ?? farmer.farmerPhoneNumber ?? fallback
}

/** `compact` leaves out the phone number and farm size, for lists that open a detail view. */
export function FarmerCell({ farmer, compact = false }: { farmer: FarmerDetails; compact?: boolean }) {
  const place = [farmer.farmerVillage, farmer.farmerMandal].filter(Boolean).join(', ')
  const farm =
    farmer.farmerFarmSizeAcres && farmer.farmerCocoaTreeCount
      ? `${formatPrice(farmer.farmerFarmSizeAcres)} ac · ${farmer.farmerCocoaTreeCount.toLocaleString('en-IN')} trees`
      : null
  return (
    <div className="flex min-w-44 items-center gap-3">
      <FarmerAvatar avatarUrl={farmer.farmerAvatarUrl} name={farmer.farmerName} size="sm" />
      <div className="min-w-0">
        <Link
          to="/farmers/$farmerId"
          params={{ farmerId: farmer.farmerUserId }}
          className="font-medium underline-offset-4 hover:underline"
        >
          {farmerLabel(farmer, 'Unknown farmer')}
        </Link>
        {!compact && farmer.farmerName && farmer.farmerPhoneNumber ? (
          <span className="block text-xs text-muted-foreground tabular-nums">{farmer.farmerPhoneNumber}</span>
        ) : null}
        {place ? (
          <span className="block text-xs text-muted-foreground">{place}</span>
        ) : (
          <span className="block text-xs text-muted-foreground">Farm details not provided</span>
        )}
        {!compact && farm ? <span className="block text-xs text-muted-foreground tabular-nums">{farm}</span> : null}
      </div>
    </div>
  )
}
