import { createContext, useContext } from 'react'
import type { ToastOptions } from './Toast'

export interface ToastApi {
  toast: (options: ToastOptions) => void
  /**
   * Remove a keyed toast without firing its `onClose`.
   *
   * The counterpart to a persistent toast: something that was dismissed on
   * another device is gone, and calling its close handler would be reporting
   * that dismissal back to the server a second time.
   */
  closeToast: (dedupeKey: string) => void
}

export const ToastContext = createContext<ToastApi | undefined>(undefined)

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>')
  return ctx
}
