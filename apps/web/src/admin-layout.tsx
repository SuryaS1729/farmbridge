import {
  CaretDownIcon,
  DesktopIcon,
  ListIcon,
  MoonIcon,
  SignOutIcon,
  SunIcon,
  UserCircleIcon,
  XIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, Outlet } from '@tanstack/react-router'

import { SoundToggle } from '@/components/sound-toggle'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { SheetContent } from '@/components/ui/sheet'
import { Toaster } from '@/components/ui/toast'
import { useAdminAuth } from '@/lib/admin-auth'
import { defaultOfferQueueQueryOptions } from '@/lib/offers'
import { cue } from '@/lib/sound'
import { useTheme, type ThemePreference } from '@/lib/theme'

const NAV_ITEMS = [
  { to: '/', label: 'Today', exact: true },
  { to: '/quotes', label: 'Quotes', showPendingBadge: true },
  { to: '/deals', label: 'Deals' },
  { to: '/dispatch', label: 'Dispatch' },
  { to: '/farmers', label: 'Farmers' },
  { to: '/audit', label: 'Audit log' },
] as const

const THEME_OPTIONS: ReadonlyArray<{ value: ThemePreference; label: string; Icon: typeof SunIcon }> = [
  { value: 'light', label: 'Light', Icon: SunIcon },
  { value: 'dark', label: 'Dark', Icon: MoonIcon },
  { value: 'system', label: 'System', Icon: DesktopIcon },
]

/** How many quotes are waiting for a decision. Shares the Quotes page's data, which polls for new ones. */
function usePendingQuotesCount() {
  const { data } = useQuery(defaultOfferQueueQueryOptions)
  const pending = data?.counts.pending ?? 0

  // Chime once when new quotes arrive while the admin has the app open, not on first load.
  const previous = useRef<number | null>(null)
  useEffect(() => {
    if (data === undefined) return
    if (previous.current !== null && pending > previous.current) cue('attention', { emphasis: 'subtle' })
    previous.current = pending
  }, [data, pending])

  return pending
}

function PendingQuotesBadge({ count }: { count: number }) {
  if (count === 0) return null
  return (
    <Badge className="tabular-nums">
      {count}
      <span className="sr-only"> waiting for review</span>
    </Badge>
  )
}

function AdminAccountMenu() {
  const { session, signOut, signingOut } = useAdminAuth()
  const { preference, setPreference } = useTheme()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="ghost" size="sm" aria-label="Admin account and preferences" className="gap-1.5" />
        }
      >
        <UserCircleIcon className="size-4.5 text-muted-foreground" aria-hidden />
        <span className="hidden sm:inline">Admin</span>
        <CaretDownIcon className="size-3.5 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        <div className="px-2 py-1.5">
          <p className="text-sm font-medium text-popover-foreground">Admin</p>
          {session?.user.phoneNumber ? (
            <p className="text-xs text-muted-foreground tabular-nums">{session.user.phoneNumber}</p>
          ) : null}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Theme</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={preference}
            onValueChange={(value) => {
              cue('select', { emphasis: 'subtle' })
              setPreference(value as ThemePreference)
            }}
          >
            {THEME_OPTIONS.map(({ value, label, Icon }) => (
              <DropdownMenuRadioItem key={value} value={value}>
                <Icon aria-hidden />
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          disabled={signingOut}
          onClick={() => void signOut()}
        >
          <SignOutIcon aria-hidden />
          {signingOut ? 'Signing out…' : 'Sign out'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function AdminLayout() {
  const { session, signOutError } = useAdminAuth()
  const pendingQuotes = usePendingQuotesCount()
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  return (
    <div className="flex min-h-screen flex-col bg-muted/40">
      <a
        href="#main-content"
        className="sr-only fixed top-2 left-2 z-50 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground shadow-sm focus:not-sr-only focus:ring-3 focus:ring-ring/50 focus:outline-none"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-8">
          <div className="flex h-full min-w-0 items-center gap-2 md:gap-6">
            <Button
              variant="ghost"
              size="icon-sm"
              className="relative md:hidden"
              onClick={() => setMobileNavOpen(true)}
              aria-label={
                pendingQuotes > 0
                  ? `Open navigation menu (${pendingQuotes} quotes waiting for review)`
                  : 'Open navigation menu'
              }
            >
              <ListIcon aria-hidden />
              {pendingQuotes > 0 ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1.5 right-1.5 size-1.5 rounded-full bg-primary"
                />
              ) : null}
            </Button>

            <Link
              to="/"
              className="flex shrink-0 items-center gap-2 rounded-md font-heading text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              aria-label="Farmbridge home"
            >
              <span
                className="flex size-7 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground"
                aria-hidden="true"
              >
                F
              </span>
              <span>farmbridge</span>
            </Link>

            <nav
              className="hidden h-full md:flex"
              aria-label="Admin sections"
              data-cuelume-emphasis="subtle"
            >
              <ul className="flex h-full items-center gap-0.5">
                {NAV_ITEMS.map((item) => (
                  <li key={item.to} className="flex h-full items-center">
                    <Link
                      to={item.to}
                      activeOptions={'exact' in item && item.exact ? { exact: true } : undefined}
                      data-cuelume-navigate=""
                      className="group/nav relative flex h-full items-center text-sm text-muted-foreground transition-colors outline-none hover:text-foreground aria-[current=page]:text-foreground"
                    >
                      <span className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 transition-colors group-hover/nav:bg-muted/70 group-focus-visible/nav:ring-3 group-focus-visible/nav:ring-ring/50">
                        <span className="grid">
                          <span className="col-start-1 row-start-1 group-aria-[current=page]/nav:font-medium">
                            {item.label}
                          </span>
                          {/* Reserves bold width ahead of time so selecting a tab never shifts neighbors. */}
                          <span
                            className="invisible col-start-1 row-start-1 font-medium select-none"
                            aria-hidden="true"
                          >
                            {item.label}
                          </span>
                        </span>
                        {'showPendingBadge' in item && item.showPendingBadge ? (
                          <PendingQuotesBadge count={pendingQuotes} />
                        ) : null}
                      </span>
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-2.5 bottom-0 h-0.5 rounded-full bg-primary opacity-0 transition-opacity group-aria-[current=page]/nav:opacity-100"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <SoundToggle />
            <AdminAccountMenu />
          </div>
        </div>
      </header>

      <Dialog open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <SheetContent side="left" className="p-0">
          <div className="flex h-14 items-center justify-between border-b px-4">
            <Link
              to="/"
              onClick={() => setMobileNavOpen(false)}
              className="flex items-center gap-2 rounded-md font-heading text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span
                className="flex size-7 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground"
                aria-hidden="true"
              >
                F
              </span>
              <span>farmbridge</span>
            </Link>
            <DialogTitle className="sr-only">Admin navigation</DialogTitle>
            <DialogDescription className="sr-only">Switch between Farmbridge admin sections.</DialogDescription>
            <DialogClose
              render={<Button variant="ghost" size="icon-sm" aria-label="Close navigation menu" />}
            >
              <XIcon aria-hidden />
            </DialogClose>
          </div>

          <nav
            className="flex-1 overflow-y-auto p-3"
            aria-label="Admin sections (mobile)"
            data-cuelume-emphasis="subtle"
          >
            <ul className="grid gap-1">
              {NAV_ITEMS.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    activeOptions={'exact' in item && item.exact ? { exact: true } : undefined}
                    onClick={() => setMobileNavOpen(false)}
                    data-cuelume-navigate=""
                    className="relative flex items-center justify-between rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors outline-none before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-primary before:opacity-0 hover:bg-muted/70 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:bg-muted aria-[current=page]:font-medium aria-[current=page]:text-foreground aria-[current=page]:before:opacity-100"
                  >
                    <span>{item.label}</span>
                    {'showPendingBadge' in item && item.showPendingBadge ? (
                      <PendingQuotesBadge count={pendingQuotes} />
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {session?.user.phoneNumber ? (
            <div className="border-t px-4 py-3 text-xs text-muted-foreground tabular-nums">
              Admin · {session.user.phoneNumber}
            </div>
          ) : null}
        </SheetContent>
      </Dialog>

      <main id="main-content" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        {signOutError ? (
          <div className="mx-auto w-full max-w-7xl px-4 pt-4 sm:px-8">
            <Alert variant="destructive">
              <AlertDescription>{signOutError}</AlertDescription>
            </Alert>
          </div>
        ) : null}

        <Outlet />
      </main>

      <footer className="border-t bg-background">
        <div className="mx-auto flex w-full max-w-7xl justify-between px-4 py-3 text-xs text-muted-foreground sm:px-8">
          <span>Farmbridge admin</span>
          <span>{import.meta.env.DEV ? 'Local development · Asia/Kolkata' : 'Asia/Kolkata'}</span>
        </div>
      </footer>

      <Toaster />
    </div>
  )
}
