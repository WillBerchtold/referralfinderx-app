import { useMemo } from 'react'
import { detectSensitive } from '../lib/sensitiveData'
import { STANDING_LINE, type Refusal } from '../lib/phiGuard'
import Icon from './Icon'

/**
 * Sits under every free-text field a user can fill.
 *
 * Always renders the standing line -- "Do not enter patient identifiers." --
 * whether or not anything is typed yet: that is the door notice, not a
 * reaction to what someone wrote.
 *
 * Below it, the live advisory flags
 * anything that looks like patient information as the person types, and it is
 * advisory only -- it never disables the control or blocks submit.
 * Rendered in a polite live region rather than an assertive one because the
 * user is mid-sentence, and interrupting them to
 * announce a pattern that may still be half-typed is worse than telling them
 * a moment later.
 *
 * `refusal` is the submit-time refusal -- from
 * `lib/phiGuard.refuse()` (the browser check, before anything is sent) or
 * `refusalFromError()` (the server's own refusal). It renders as an alert with
 * no dismiss control: the only way to clear it is to change the text, which is
 * the caller's job (clear the `refusal` state in the field's `onChange`), not
 * this component's -- it just renders whatever it is given.
 */
export default function SensitiveWarning({
  text, className = '', refusal = null, standing = true,
}: {
  text: string
  className?: string
  refusal?: Refusal | null
  /** False where the form prints the standing line once elsewhere (a
   *  drawer or a composer with several boxes): the live check and the
   *  refusal still show here, under the box they are about. */
  standing?: boolean
}) {
  const findings = useMemo(() => detectSensitive(text), [text])

  return (
    <div className={className}>
      {standing && <p className="hint mt-1">{STANDING_LINE}</p>}

      {refusal && (
        <p
          role="alert"
          data-callout="phi-refusal"
          data-intent="negative"
          className="notice mt-1.5 !gap-2 !px-3 !py-2 text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-no)]"
        >
          <Icon name="x-circle" size="sm" className="mt-0.5 shrink-0" />
          <span className="min-w-0">{refusal.message}</span>
        </p>
      )}

      <div aria-live="polite">
        {findings.length > 0 && (
          <div data-intent="caution" className="notice mt-1.5 !block !px-3 !py-2">
            <p className="flex items-center gap-1.5 text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-warn)]">
              <Icon name="alert-triangle" size="sm" />
              {findings.length === 1 ? 'This may contain patient information' : 'This may contain patient information'}
            </p>
            <ul className="mt-1 space-y-0.5">
              {findings.map((f) => (
                <li key={f.kind} className="text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">
                  <span className="text-[var(--ds-color-ink)]" data-callout="warn-kind">{f.label}</span>
                  {' — '}
                  <code className="num text-[var(--ds-color-warn)]" data-callout="warn-sample">{f.sample}</code>
                  <span className="block text-[var(--ds-color-muted)]" data-callout="warn-hint">{f.hint}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}
