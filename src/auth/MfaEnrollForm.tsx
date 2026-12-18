import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import Button from '../ui/Button'
import Icon from '../ui/Icon'
import CodeCells from './CodeCells'
import { CODE_LENGTH } from './mfaCode'
import { authErrorText } from './authErrors'
import { APP_NAME } from '../lib/appName'

/** Shown when setting up could not start; the code map has no line for it. */
export const ENROL_START_FAILED = "Couldn't start setting up two-step sign-in. Reload the page to try again."

/** Authenticator apps show and accept the key in groups of four. */
const groupKey = (secret: string) => secret.replace(/(.{4})(?=.)/g, '$1 ')

/**
 * Enrolling a TOTP authenticator. The screen chrome is the caller's problem.
 *
 * Two callers, deliberately sharing one implementation: the sign-in gate, where
 * enrolment is compulsory because enforcement is on, and Settings → Account,
 * where it is voluntary because it is not. Those are the same handful of API
 * calls with different framing, and duplicating them would mean a fix to the
 * abandoned-factor cleanup landing in one place and not the other.
 *
 * Nothing here is a security control. The secret goes from Supabase to the
 * user's phone; the API independently refuses under-authenticated requests
 * whatever this component does or shows.
 */

export default function MfaEnrollForm({
  onEnrolled, onCancel, intro, stepLevel = 3,
}: {
  onEnrolled: () => Promise<void> | void
  /** Omitted at the sign-in gate, where there is nothing to cancel back to. */
  onCancel?: () => void
  intro?: string
  /** The steps' heading level, one under the heading the form sits beneath:
   *  2 at the sign-in gate (the card's h1), 3 in Settings' panel (its h2).
   *  A fixed h3 would skip a level at the gate. */
  stepLevel?: 2 | 3
}) {
  const [qr, setQr] = useState('')
  const [secret, setSecret] = useState('')
  const [factorId, setFactorId] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [startError, setStartError] = useState('')
  const [codeError, setCodeError] = useState('')
  const [copied, setCopied] = useState(false)
  const started = useRef(false)
  const codeRef = useRef<HTMLInputElement>(null)
  // Synchronous guard against a second check for the code already in
  // flight -- see MfaGate.tsx's `Challenge`, which carries the same pattern
  // for the sign-in code screen this form shares its verify step with.
  const verifying = useRef(false)

  // Read via a ref rather than closed over directly: the enrolment effect
  // below is guarded to run its body once (see `started`), but the async
  // work it kicks off can still be in flight when the caller re-renders with
  // a new `onEnrolled` (e.g. a fresh assurance-level read). Without this, the
  // effect's first-render closure would call a stale callback instead of the
  // one the caller means right now -- and adding `onEnrolled` to the effect's
  // dependency array would not fix that (the guard skips re-running the body)
  // while still re-triggering the effect pointlessly on every identity change.
  const onEnrolledRef = useRef(onEnrolled)
  useEffect(() => {
    onEnrolledRef.current = onEnrolled
  })

  useEffect(() => {
    // Guarded because React runs effects twice in development, and enrolling
    // twice leaves an orphaned unverified factor behind on the account.
    if (started.current) return
    started.current = true

    void (async () => {
      try {
        const { data: existing, error: listError } = await supabase.auth.mfa.listFactors()
        if (listError) throw listError

        // Already set up. Reaching this form with a verified factor on the
        // account means the caller acted on an assurance level it had not
        // managed to read; enrolling again could only return 422
        // mfa_factor_name_conflict, so hand control back and let the caller
        // re-read and route to the code prompt instead.
        if ((existing?.all ?? []).some((factor) => factor.status === 'verified')) {
          // Renew the token first. The assurance level is read off the stored
          // session, whose `user.factors` was fixed when that token was issued,
          // so a factor enrolled on another machine is simply not in it. Hand
          // control back without this and the caller re-reads the same stale
          // answer, routes straight back here, and the guard above stops the
          // effect running a second time -- leaving this form on "Preparing..."
          // with nothing to click but Sign out.
          try {
            await supabase.auth.refreshSession()
          } catch {
            // Best effort; onEnrolled still runs and the caller re-reads.
          }
          await onEnrolledRef.current()
          return
        }

        // Clean up anything left unverified by an enrollment that was abandoned
        // half-way -- otherwise the account accumulates factors it cannot use
        // and listFactors starts returning the wrong one.
        for (const factor of existing?.all ?? []) {
          if (factor.status === 'unverified') {
            await supabase.auth.mfa.unenroll({ factorId: factor.id })
          }
        }

        const { data, error: enrolError } = await supabase.auth.mfa.enroll({
          factorType: 'totp',
          // Named, because Supabase treats an omitted name as the empty name and
          // enforces uniqueness on it -- two enrolments on one account collide
          // rather than coexist. The value is never displayed; it exists so that
          // a racing second attempt fails on its own merits instead of on a name
          // clash.
          friendlyName: `totp-${Date.now()}`,
        })
        if (enrolError) throw enrolError
        setFactorId(data.id)
        // Supabase returns the QR as an SVG data: URI, which img-src 'self'
        // data: already permits, so no CSP change is needed.
        setQr(data.totp.qr_code)
        setSecret(data.totp.secret)
      } catch (err) {
        // By code, never the message (written for developers). A rate limit
        // has its own line; anything else is "couldn't start".
        setStartError(authErrorText(err, ENROL_START_FAILED))
      }
    })()
  }, [])

  const ready = Boolean(qr && factorId)

  const verify = async (candidate: string) => {
    if (verifying.current || !factorId || candidate.length < CODE_LENGTH) return
    verifying.current = true
    setBusy(true)
    setCodeError('')
    try {
      const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: candidate })
      if (verifyError) throw verifyError
      await onEnrolled()
    } catch (err) {
      setCodeError(authErrorText(err))
      setCode('')
      verifying.current = false
      setBusy(false)
      // The input was disabled while checking, which drops focus; put the
      // cursor back so the next code can be typed straight away.
      requestAnimationFrame(() => codeRef.current?.focus())
    }
  }

  // Auto-submit: the authenticator's own code checks itself the moment all
  // six digits are in, the same as the sign-in code screen (MfaGate.tsx).
  // `ready` is in the dependency list because the code field is disabled
  // (so cannot reach six digits) until the QR/secret finish loading, but the
  // effect still needs re-checking once that flips true.
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- auto-submit: a complete code starts its check, whichever way it arrived
    if (code.length === CODE_LENGTH) void verify(code)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, ready])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void verify(code)
  }

  const copyKey = async () => {
    try {
      await navigator.clipboard.writeText(secret)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // No clipboard (an insecure origin, a refused permission): the key is
      // on screen to type by hand, which is what this box is for.
    }
  }

  const cancel = async () => {
    // Drop the half-finished factor on the way out, so a canceled attempt
    // leaves the account exactly as it was found.
    if (factorId) {
      try {
        await supabase.auth.mfa.unenroll({ factorId })
      } catch {
        // Best effort. The cleanup at the top of the next attempt catches it.
      }
    }
    onCancel?.()
  }

  return (
    <>
      {intro && <p className="text-[length:var(--fs-15)] leading-[var(--ds-type-lh-body)] text-[var(--ds-color-muted)]">{intro}</p>}
      {startError && (
        <p className="error-line mt-4" role="alert">
          <Icon name="alert-triangle" className="mt-px" />
          <span>{startError}</span>
        </p>
      )}

      <form onSubmit={submit} data-enrol-form="">
        {/* A real sequence, so it is numbered. */}
        <ol className="mt-6 grid list-none p-0">
          <Step n={1} level={stepLevel} title="Get an authenticator app">
            <p className="mt-1 text-[length:var(--fs-13)] leading-[var(--ds-type-lh-body)] text-[var(--ds-color-muted)]">
              Microsoft Authenticator, Google Authenticator or 1Password. If you already have one, use it.
            </p>
          </Step>
          <Step n={2} level={stepLevel} title="Scan this code with the app">
            <div className="mt-3 flex flex-wrap items-start gap-4">
              {/* The tile stays light in both themes (the qr-tile token): a QR code
                  inverted by a dark ground will not scan on many phones. It is drawn
                  large with crisp module edges: a small, smoothed code is hard to
                  scan from a bright high-resolution monitor. */}
              <div
                className="size-52 shrink-0 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-qr-tile)] p-3 max-[30rem]:size-44"
                data-qr-tile=""
                aria-busy={!qr || undefined}
              >
                {qr ? (
                  // Supabase returns the QR as an SVG data: URI, which
                  // img-src 'self' data: already permits: no CSP change.
                  <img src={qr} alt="Setup code for your authenticator app" className="block size-full [image-rendering:pixelated]" />
                ) : (
                  !startError && (
                    <span className="grid size-full place-items-center text-[var(--ds-color-accent-strong)]">
                      <Icon name="spinner" className="icon--spin" />
                      <span className="sr-only">Preparing your setup code…</span>
                    </span>
                  )
                )}
              </div>
              <div className="grid min-w-45 flex-1 content-start gap-2">
                <p className="text-[length:var(--fs-13)] leading-[var(--ds-type-lh-body)] text-[var(--ds-color-muted)]">
                  The app adds {APP_NAME} and starts showing a new code every 30 seconds.
                </p>
                {secret && (
                  <details className="group" data-keybox="">
                    {/* Inline, not inline-flex: in the narrow QR column the line
                        wraps, and the chevron has to trail the last word rather
                        than sit stranded at the column's far edge. The last word
                        and the chevron never part (nowrap). On a phone it is a
                        block line the touch size tall (44), its words centered
                        in it: the chevron still trails the last word. */}
                    <summary className="inline cursor-pointer list-none text-[length:var(--fs-14)] font-semibold text-[var(--ds-color-accent)] [&::-webkit-details-marker]:hidden max-[30rem]:block max-[30rem]:min-h-[var(--ds-size-touch)] max-[30rem]:content-center">
                      Can't scan? Type a key{' '}
                      <span className="whitespace-nowrap">
                        instead
                        <Icon
                          name="chevron-down"
                          className="ml-1.5 inline-block! size-[0.9375rem]! align-[-0.1875em] transition-transform duration-[var(--ds-motion-fast)] ease-[var(--ds-ease-out)] group-open:rotate-180"
                        />
                      </span>
                    </summary>
                    <div className="mt-2 flex items-center gap-1.5 rounded-[var(--ds-radius-m)] border-[length:var(--ds-line-strong)] border-[var(--ds-color-form)] bg-[var(--ds-color-surface)] py-1.5 pr-1.5 pl-3">
                      <code className="num flex-1 font-[inherit] text-[length:var(--fs-14)] leading-[var(--ds-type-lh-ui)] font-bold tracking-[.08em] break-all">
                        {groupKey(secret)}
                      </code>
                      <Button
                        type="button"
                        iconOnly
                        size="sm"
                        icon={copied ? 'check' : 'copy'}
                        aria-label={copied ? 'Key copied' : 'Copy key'}
                        onClick={() => void copyKey()}
                      />
                    </div>
                  </details>
                )}
              </div>
            </div>
          </Step>
          <Step n={3} level={stepLevel} title="Enter the code it shows" last>
            <CodeCells
              code={code}
              setCode={(v) => { setCode(v); if (codeError) setCodeError('') }}
              disabled={busy || !ready}
              error={codeError}
              inSteps
              // Not focused on arrival: on a phone the keyboard would cover
              // the code the person is about to scan.
              autoFocus={false}
              inputRef={codeRef}
            />
          </Step>
        </ol>
        <div className={onCancel ? 'flex flex-wrap gap-2' : ''} data-enrol-actions="">
          <Button
            type="submit"
            variant="primary"
            className={onCancel ? 'btn-block flex-1' : 'btn-block'}
            loading={busy}
            disabled={!ready || code.length < CODE_LENGTH}
          >
            Turn on two-step sign-in
          </Button>
          {onCancel && (
            <Button type="button" variant="secondary" className="min-h-12" disabled={busy} onClick={() => void cancel()}>
              Cancel
            </Button>
          )}
        </div>
      </form>
    </>
  )
}

/**
 * One numbered step: a 32 square box (radius 4, the 1.5 px green edge) holding
 * the number, joined to the next by a plain hairline, 28 on a phone. No pill
 * and no fade: the design standard keeps the pill for tags and count badges.
 * The number is drawn, not announced: the list itself is ordered.
 */
function Step({ n, level, title, last = false, children }: { n: number; level: 2 | 3; title: string; last?: boolean; children: ReactNode }) {
  const Heading = level === 2 ? 'h2' : 'h3'
  return (
    <li className="relative grid grid-cols-[2rem_minmax(0,1fr)] gap-3.5 pb-5.5 max-[30rem]:grid-cols-[1.75rem_minmax(0,1fr)] max-[30rem]:gap-3">
      <span
        aria-hidden="true"
        className="relative z-1 grid size-8 place-items-center rounded-[var(--ds-radius-s)] border-[length:var(--ds-line-strong)] border-[var(--ds-color-accent)] bg-[var(--ds-color-surface)] text-[length:var(--fs-14)] font-bold tabular-nums text-[var(--ds-color-accent)] max-[30rem]:size-7 max-[30rem]:text-[length:var(--fs-13)]"
      >
        {n}
      </span>
      {!last && (
        <span
          aria-hidden="true"
          className="absolute top-[2.125rem] bottom-0.5 left-[0.96875rem] w-px bg-[var(--ds-color-line-2)] max-[30rem]:top-[1.875rem] max-[30rem]:left-[0.84375rem]"
        />
      )}
      <div className="min-w-0">
        <Heading className="mt-1 text-[length:var(--fs-15)] leading-[var(--ds-type-lh-ui)]">{title}</Heading>
        {children}
      </div>
    </li>
  )
}
