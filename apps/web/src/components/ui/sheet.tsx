import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'

import { DialogOverlay, DialogPortal } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

/** A dialog that slides in from a screen edge. Use inside `Dialog`, in place of `DialogContent`. */
export function SheetContent({
  className,
  side = 'right',
  ...props
}: DialogPrimitive.Popup.Props & { side?: 'left' | 'right' }) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="sheet-content"
        className={cn(
          'fixed inset-y-0 z-50 flex w-full flex-col bg-popover text-sm text-popover-foreground shadow-lg duration-200 outline-none data-open:animate-in data-closed:animate-out motion-reduce:animate-none',
          side === 'left'
            ? 'left-0 max-w-xs border-r data-open:slide-in-from-left data-closed:slide-out-to-left'
            : 'right-0 border-l sm:max-w-lg data-open:slide-in-from-right data-closed:slide-out-to-right',
          className,
        )}
        {...props}
      />
    </DialogPortal>
  )
}
