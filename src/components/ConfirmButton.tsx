import { useState } from 'react'
import Button from '../ui/Button'
import type { IconName } from '../ui/Icon'

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'

interface Props {
  onConfirm: () => void | Promise<void>
  label: string
  confirmLabel?: string
  /** A second line of the question, e.g. "This cannot be undone." */
  warning?: string
  /** The armed button that does it, named for its action ("Remove"). */
  yesLabel?: string
  /** The armed button that backs out, named for what it keeps ("Keep"). */
  keepLabel?: string
  /** Styles both the trigger and the confirm action. */
  variant?: Variant
  size?: 'sm' | 'md'
  icon?: IconName
  disabled?: boolean
  className?: string
  /** Back-compat with call sites that only ever meant "make this red". */
  danger?: boolean
}

/**
 * Inline confirm instead of window.confirm() -- native dialogs block automated
 * testing and most in-page interaction, and this reads better anyway.
 *
 * Takes a variant now. Callers previously had to hand it a string of Tailwind
 * classes to look like a button, and ReviewQueue ended up re-implementing
 * Button's primary and danger variants inline to do it.
 */
export default function ConfirmButton({
  onConfirm,
  label,
  confirmLabel = 'Confirm',
  warning,
  yesLabel = 'Yes',
  keepLabel = 'Cancel',
  variant,
  size = 'sm',
  icon,
  disabled = false,
  className = '',
  danger = false,
}: Props) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  const resolved: Variant = variant ?? (danger ? 'danger' : 'secondary')

  if (confirming) {
    /* The countersign (spec sheet 06): the question appears where the hand
       already is; the second click is the signature.
       A destructive action signs in solid red ink. */
    const signing = resolved === 'danger' ? 'danger-solid' : resolved === 'ghost' ? 'secondary' : resolved
    return (
      <span className="inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1">
        <span className="hint text-[length:var(--fs-14)] whitespace-normal text-[var(--ds-color-muted)] [overflow-wrap:anywhere]">
          {confirmLabel}?{warning ? ` ${warning}` : ''}
        </span>
        <Button
          size={size}
          variant={signing}
          loading={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await onConfirm()
            } finally {
              // Runs even when onConfirm rejects, so a failed action can't
              // strand the control in a permanent busy state.
              setBusy(false)
              setConfirming(false)
            }
          }}
        >
          {yesLabel}
        </Button>
        <Button size={size} variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>
          {keepLabel}
        </Button>
      </span>
    )
  }

  return (
    <Button
      size={size}
      variant={resolved}
      icon={icon}
      disabled={disabled}
      className={className}
      onClick={() => setConfirming(true)}
    >
      {label}
    </Button>
  )
}
