import { Toast } from '@base-ui/react/toast'

/** Lives outside React so any page or handler can confirm an action. Rendered by <Toaster />. */
export const toastManager = Toast.createToastManager()

export function toastSuccess(title: string) {
  toastManager.add({ title, type: 'success' })
}

export function toastError(title: string) {
  toastManager.add({ title, type: 'error' })
}
