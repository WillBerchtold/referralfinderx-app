import { useEffect } from 'react'
import { useToast } from '../ui/Toast'
import { subscribePasswordNotice, takePasswordNotice } from './passwordChangeMessage'

/** Shows the message SetPassword left (passwordChangeMessage.ts) as a standing toast, so it is still there after the
 *  person is let in. Draws nothing itself. */
export default function PasswordNotice() {
  const { toast } = useToast()
  useEffect(() => {
    const show = () => {
      const message = takePasswordNotice()
      if (message) toast({ intent: 'caution', title: message, persistent: true, dedupeKey: 'password-notice' })
    }
    show()
    return subscribePasswordNotice(show)
  }, [toast])
  return null
}
