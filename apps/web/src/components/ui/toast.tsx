import { Toast } from '@base-ui/react/toast'
import { CheckCircleIcon, WarningCircleIcon, XIcon } from '@phosphor-icons/react'

import { Button } from '@/components/ui/button'
import { toastManager } from '@/lib/toast'

function ToastList() {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => {
    const isError = toast.type === 'error'
    return (
      <Toast.Root
        key={toast.id}
        toast={toast}
        swipeDirection="left"
        className="translate-x-(--toast-swipe-movement-x) rounded-lg border bg-popover text-popover-foreground shadow-lg transition-[opacity,translate] duration-200 data-ending-style:opacity-0 data-limited:hidden data-starting-style:translate-y-2 data-starting-style:opacity-0 motion-reduce:transition-none"
      >
        <Toast.Content className="flex items-center gap-3 p-3 pl-4">
          {isError ? (
            <WarningCircleIcon weight="fill" className="size-5 shrink-0 text-destructive" aria-hidden />
          ) : (
            <CheckCircleIcon weight="fill" className="size-5 shrink-0 text-primary" aria-hidden />
          )}
          <Toast.Title className="flex-1 text-sm font-medium" />
          {toast.actionProps ? (
            <Toast.Action render={<Button variant="outline" size="xs" className="shrink-0" />} />
          ) : null}
          <Toast.Close aria-label="Dismiss" render={<Button variant="ghost" size="icon-sm" />}>
            <XIcon aria-hidden />
          </Toast.Close>
        </Toast.Content>
      </Toast.Root>
    )
  })
}

/** Render once, near the root. Show a message with `toastSuccess` or `toastError` from `@/lib/toast`. */
export function Toaster() {
  return (
    <Toast.Provider toastManager={toastManager}>
      <Toast.Portal>
        {/* Kept away from the bottom right, where the quote review panel has its buttons. */}
        <Toast.Viewport className="fixed top-4 left-4 z-60 flex w-[calc(100vw-2rem)] flex-col gap-2 sm:top-auto sm:bottom-6 sm:left-6 sm:w-96">
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  )
}
