import { Toast } from '@base-ui/react/toast'
import type { Emphasis } from 'cuelume'

import { cue } from '@/lib/sound'

/** Lives outside React so any page or handler can confirm an action. Rendered by <Toaster />. */
export const toastManager = Toast.createToastManager()

type ToastAction = {
  label: string
  onClick: () => void
}

type ToastOptions = {
  emphasis?: Emphasis
}

export function toastSuccess(title: string, action?: ToastAction, options?: ToastOptions) {
  cue('success', { emphasis: options?.emphasis ?? 'subtle' })
  let id = ''
  id = toastManager.add({
    title,
    type: 'success',
    ...(action
      ? {
          actionProps: {
            children: action.label,
            onClick: () => {
              if (id) toastManager.close(id)
              action.onClick()
            },
          },
        }
      : {}),
  })
}

export function toastError(title: string) {
  cue('error')
  toastManager.add({ title, type: 'error' })
}
