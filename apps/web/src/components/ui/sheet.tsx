import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'

import { DialogOverlay, DialogPortal } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

/** A dialog that slides in from the right. Use inside `Dialog`, in place of `DialogContent`. */
export function SheetContent({ className, ...props }: DialogPrimitive.Popup.Props) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="sheet-content"
        className={cn(
          'fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l bg-popover text-sm text-popover-foreground shadow-lg duration-200 outline-none sm:max-w-lg data-open:animate-in data-open:slide-in-from-right data-closed:animate-out data-closed:slide-out-to-right motion-reduce:animate-none',
          className,
        )}
        {...props}
      />
    </DialogPortal>
  )
}
