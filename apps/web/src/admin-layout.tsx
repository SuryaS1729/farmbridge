import { SignOutIcon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { Link, Outlet } from '@tanstack/react-router'

import { SoundToggle } from '@/components/sound-toggle'
import { ThemeToggle } from '@/components/theme-toggle'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Toaster } from '@/components/ui/toast'
import { useAdminAuth } from '@/lib/admin-auth'
import { defaultOfferQueueQueryOptions } from '@/lib/offers'
import { cue } from '@/lib/sound'

const navLinkClass =
  'flex shrink-0 items-center gap-1.5 px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground [&.active]:bg-muted [&.active]:font-medium [&.active]:text-foreground'

/** How many quotes are waiting for a decision. Shares the Quotes page's data, which polls for new ones. */
function PendingQuotesBadge() {
  const { data } = useQuery(defaultOfferQueueQueryOptions)
  const pending = data?.counts.pending ?? 0

  // Chime when new quotes arrive while the admin has the app open, not on first load.
  const previous = useRef<number | null>(null)
  useEffect(() => {
    if (data === undefined) return
    if (previous.current !== null && pending > previous.current) cue('attention', { emphasis: 'subtle' })
    previous.current = pending
  }, [data, pending])

  if (pending === 0) return null
  return (
    <Badge className="tabular-nums">
      {pending}
      <span className="sr-only"> waiting for review</span>
    </Badge>
  )
}

export function AdminLayout() {
  const { session, signOut, signingOut, signOutError } = useAdminAuth()

  return (
    <div className="flex min-h-screen flex-col bg-muted/40">
      <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-4 border-b bg-background px-4 sm:px-8">
        <div className="flex min-w-0 items-center gap-2 sm:gap-6">
          <Link to="/" className="flex items-center gap-2 font-heading text-sm" aria-label="Farmbridge home">
            <span className="flex size-7 items-center justify-center bg-primary text-xs text-primary-foreground" aria-hidden="true">
              F
            </span>
            <span className="hidden sm:inline">farmbridge</span>
          </Link>
          <nav
            className="flex min-w-0 items-center gap-1 overflow-x-auto"
            aria-label="Admin sections"
            data-cuelume-emphasis="subtle"
          >
            <Link to="/" className={navLinkClass} activeOptions={{ exact: true }} data-cuelume-navigate="">
              Today
            </Link>
            <Link to="/quotes" className={navLinkClass} data-cuelume-navigate="">
              Quotes
              <PendingQuotesBadge />
            </Link>
            <Link to="/deals" className={navLinkClass} data-cuelume-navigate="">
              Deals
            </Link>
            <Link to="/dispatch" className={navLinkClass} data-cuelume-navigate="">
              Dispatch
            </Link>
            <Link to="/farmers" className={navLinkClass} data-cuelume-navigate="">
              Farmers
            </Link>
            <Link to="/audit" className={navLinkClass} data-cuelume-navigate="">
              Audit log
            </Link>
          </nav>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Badge variant="outline" className="hidden tabular-nums md:inline-flex">
            Admin{session?.user.phoneNumber ? ` · ${session.user.phoneNumber}` : ''}
          </Badge>
          <SoundToggle />
          <ThemeToggle />
          <Button variant="ghost" size="sm" onClick={() => void signOut()} disabled={signingOut}>
            <SignOutIcon data-icon="inline-start" aria-hidden />
            <span className="sr-only sm:not-sr-only">Sign out</span>
          </Button>
        </div>
      </header>

      <main className="flex flex-1 flex-col">
        {signOutError ? (
          <div className="mx-auto w-full max-w-7xl px-4 pt-4 sm:px-8">
            <Alert variant="destructive">
              <AlertDescription>{signOutError}</AlertDescription>
            </Alert>
          </div>
        ) : null}

        <Outlet />
      </main>

      <footer className="flex justify-between border-t bg-background px-4 py-3 text-xs text-muted-foreground sm:px-8">
        <span>Farmbridge admin</span>
        <span>{import.meta.env.DEV ? 'Local development · Asia/Kolkata' : 'Asia/Kolkata'}</span>
      </footer>

      <Toaster />
    </div>
  )
}
