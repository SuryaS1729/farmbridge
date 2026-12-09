import { UserIcon } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'

import { resolveMediaUrl } from '@/lib/api'
import { cn } from '@/lib/utils'

export function FarmerAvatar({
  avatarUrl,
  name,
  size = 'md',
  className,
}: {
  avatarUrl?: string | null
  name?: string | null
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const resolved = resolveMediaUrl(avatarUrl)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [resolved])

  const dimensions =
    size === 'sm' ? 'size-8' : size === 'lg' ? 'size-14' : 'size-10'
  const iconSize =
    size === 'sm' ? 'size-4' : size === 'lg' ? 'size-7' : 'size-5'

  return (
    <div
      className={cn(
        'shrink-0 overflow-hidden rounded-full border bg-muted text-muted-foreground flex items-center justify-center',
        dimensions,
        className,
      )}
    >
      {resolved && !failed ? (
        <img
          src={resolved}
          alt={name ? `${name}'s profile photo` : 'Farmer profile photo'}
          className="size-full object-cover"
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <UserIcon className={iconSize} aria-hidden />
      )}
    </div>
  )
}
