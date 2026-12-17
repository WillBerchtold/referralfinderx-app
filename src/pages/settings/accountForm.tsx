/** The Account tab's shared form pieces: its error line, wording and spacing. */
import Icon from '../../ui/Icon'

/** The spec's `.error-line`: the declined ink, its glyph, one sentence. */
export function ErrorLine({ children }: { children: string }) {
  return (
    <p role="alert" className="error-line">
      <Icon name="alert-triangle" className="mt-px" />
      <span>{children}</span>
    </p>
  )
}

/** One wording for a password mismatch, shared with SetPassword. */
export const MISMATCH = "Passwords don't match."

/** A failed profile save, in one plain line. Supabase-free, so the only
 *  server text worth showing is a patient-information refusal, which is
 *  already a finished sentence written for the person typing. */
export const PROFILE_SAVE_FALLBACK = "Couldn't save your profile. Try again."

/** The form rhythm: one box per question, 16 apart, on one shrinkable track,
 *  so a wide child (the security check) never widens the form past its card.
 *  The action row sits one more 8 below the last
 *  field (ACTIONS), 24 in all. */
export const FORM = 'grid max-w-sm grid-cols-[minmax(0,1fr)] gap-[var(--ds-space-2)]'
export const ACTIONS = 'mt-[var(--ds-space-1)] flex flex-wrap items-center gap-3'
