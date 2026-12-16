import { useId, type ReactNode } from 'react'
import Icon from '../ui/Icon'
import RfxMark from '../ui/RfxMark'
import { APP_NAME } from '../lib/appName'

/**
 * The sign-in frame, on the ReferralFinderX design standard (Referral desk).
 *
 * - Wider than 480: the card alone on the page (`sheet`), the wordmark
 *   centered over it. The sign-in window shows the sign-in card only.
 * - On a phone (under 480): the phone sign-in path (`.p-top`, `.signin`): the top bar with the
 *   mark at 28 and the name at 17, and the content flat on the page, 24/16
 *   in, with no card. A screen that asks for it (`footNote`) puts the privacy
 *   line under its content, so Sign in and the line sit at the thumb.
 *
 * One viewport tall and `main` is the scroller, as in the app's frame: the
 * document itself never scrolls. The grid is at least the
 * height of `main`, so the card centers while it fits and `main` scrolls when
 * it does not.
 *
 * Shared by Login, SetPassword, ForgotPassword, the code page, the two-step
 * screens (MfaGate). `title` and
 * `lead` draw the card's heading and the sentence under it; `badge` the
 * square icon tile over a two-step heading; `wide` is the enrollment card's
 * 480 width.
 */

/** The privacy line under the content of a screen that asks for it (`footNote`). */
export const PRIVACY_LINE = `No patient information is stored in ${APP_NAME}.`

/* Glyphs the sign-in screens draw that the app's sprite does not carry
   (the key and the phone app). Drawn with the standard's `.ico` stroke. */
const GLYPHS = {
  key: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="m11 12 8.5-8.5M16.5 6.5l2 2M14.5 8.5l1.5 1.5" />
    </>
  ),
  app: (
    <>
      <rect x="6.5" y="2.5" width="11" height="19" rx="2.5" />
      <path d="M10.5 18.5h3" />
    </>
  ),
} as const

export type AuthGlyphName = keyof typeof GLYPHS

/** A sign-in glyph (key, phone app) on the standard's `.ico` stroke. Decorative. */
export function AuthGlyph({ name, className = '' }: { name: AuthGlyphName; className?: string }) {
  return (
    <svg className={`ico ${className}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {GLYPHS[name]}
    </svg>
  )
}

/**
 * The help line under a two-step card's form: a hairline above, the key
 * glyph, the 13 muted sentence.
 */
export function AuthHelp({ children }: { children: ReactNode }) {
  return (
    <p className="mt-6 flex gap-3 border-t border-[var(--ds-color-line)] pt-4 text-[length:var(--fs-13)] leading-[var(--ds-type-lh-body)] text-[var(--ds-color-muted)]">
      <AuthGlyph name="key" className="mt-0.5 size-4 text-[var(--ds-color-muted)]" />
      <span>{children}</span>
    </p>
  )
}

/** The privacy line's first word, kept with the lock, and the rest. */
const PRIVACY_FIRST = PRIVACY_LINE.slice(0, PRIVACY_LINE.indexOf(' '))
const PRIVACY_REST = PRIVACY_LINE.slice(PRIVACY_LINE.indexOf(' '))

/**
 * The privacy line with its lock (`.signin .safe`), centered under
 * the form at 14, the lock leading its first line (inline, so a
 * wrapped line keeps the lock beside the words). The lock is green on
 * `.icon--accent` (index.css): `.icon` is unlayered and its `color: inherit`
 * beats any Tailwind text color, which would leave the lock in the line's muted ink.
 */
function PrivacyLine({ className = '' }: { className?: string }) {
  return (
    // Centered and balanced; the lock is kept on the line with the first
    // word (no break between them), so at 125 % text the two lines stay
    // even and the lock leads the first, never alone.
    <p className={`text-center text-[length:var(--fs-14)] leading-[var(--ds-type-lh-body)] [text-wrap:balance] ${className}`}>
      <span className="whitespace-nowrap">
        <Icon name="lock" px={16} className="icon--accent mr-1.5 inline-block! align-[-0.1875rem]" />
        {PRIVACY_FIRST}
      </span>
      {PRIVACY_REST}
    </p>
  )
}

/** The wordmark over the card: the mark in the theme's face (decorative, the name beside it) and the name at 17/700. */
function Brand() {
  return (
    <div className="flex items-center gap-3 text-[length:var(--fs-17)] font-bold tracking-[var(--ds-type-track-title)] text-[var(--ds-color-ink)]">
      <RfxMark alt="" className="size-8 object-contain" />
      <span>{APP_NAME}</span>
    </div>
  )
}

/**
 * The phone's top bar (`.p-top`): the mark at 28 and the name at
 * 17/700, 16 in, at least 56 tall, on the page itself. Shown under 480 only
 * (`AuthShell`); the card landing draws it at every width (`always`).
 */
export function AuthTopBar({ always = false }: { always?: boolean }) {
  // A <header>: the card landing draws it outside <main>, where a <div> would
  // leave the name in no landmark.
  return (
    <header
      className={
        'flex-none items-center gap-2.5 min-h-14 pl-[max(var(--ds-size-gutterPhone),env(safe-area-inset-left,0px))] pr-[max(var(--ds-size-gutterPhone),env(safe-area-inset-right,0px))] pt-[env(safe-area-inset-top,0px)] ' +
        (always ? 'flex' : 'hidden max-[30rem]:flex')
      }
    >
      <RfxMark size={28} className="size-7 flex-none object-contain" />
      <span className="text-[length:var(--fs-17)] leading-[var(--ds-type-lh-ui)] font-bold tracking-[var(--ds-type-track-title)] whitespace-nowrap text-[var(--ds-color-ink)]">
        {APP_NAME}
      </span>
    </header>
  )
}

interface Props {
  children: ReactNode
  /** The card's heading (the page's one h1). */
  title?: ReactNode
  /** The sentence under the heading. */
  lead?: ReactNode
  /** The square icon tile over the heading (the two-step screens). */
  badge?: ReactNode
  /** The enrolment card: 480 wide instead of 440. */
  wide?: boolean
  /** Put the privacy line under the card's content (every width). */
  footNote?: boolean
}

export default function AuthShell({ children, title, lead, badge, wide = false, footNote = false }: Props) {
  const headingId = useId()
  return (
    <main className="flex h-dvh flex-col overflow-x-hidden overflow-y-auto bg-[var(--ds-color-sheet)] text-[var(--ds-color-ink)]">
      <AuthTopBar />
      <div
        className={
          'grid min-h-full flex-none grid-cols-[minmax(0,1fr)] ' +
          'max-[30rem]:min-h-0 max-[30rem]:grow'
        }
      >
        <div
          className={
            'grid grid-cols-[minmax(0,1fr)] place-items-center px-6 py-10 max-[56.25rem]:content-start max-[56.25rem]:px-4 max-[56.25rem]:pt-7 max-[56.25rem]:pb-10 ' +
            'max-[30rem]:flex max-[30rem]:flex-col max-[30rem]:items-stretch max-[30rem]:p-0'
          }
        >
          <div className="grid w-full grid-cols-[minmax(0,1fr)] justify-items-center max-[30rem]:flex max-[30rem]:grow max-[30rem]:flex-col max-[30rem]:items-stretch">
            <div className="mb-6 flex justify-center max-[30rem]:hidden">
              <Brand />
            </div>

            <section
              aria-labelledby={title ? headingId : undefined}
              className={
                'panel rise p-8 ' +
                // The phone (`.signin`): no card, the content 24/16 in on
                // the page itself, as tall as the screen so the last action can sit
                // at the thumb.
                'max-[30rem]:flex max-[30rem]:grow max-[30rem]:flex-col max-[30rem]:rounded-none max-[30rem]:border-0 max-[30rem]:bg-transparent ' +
                'max-[30rem]:px-[var(--ds-size-gutterPhone)] max-[30rem]:pt-6 max-[30rem]:pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] ' +
                (wide ? 'w-[min(30rem,100%)]' : 'w-[min(27.5rem,100%)]')
              }
            >
              {badge && (
                <span
                  aria-hidden="true"
                  className={
                    'mb-4 grid size-10 place-items-center rounded-[var(--ds-radius-s)] bg-[var(--ds-color-accent-soft)] text-[var(--ds-color-accent)] ' +
                    '[&_.ico]:size-5 [&_.icon]:size-5'
                  }
                >
                  {badge}
                </span>
              )}
              {/* 26, snug (`.p-h1`). */}
              {title && (
                <h1
                  id={headingId}
                  className="text-[length:var(--fs-26)] leading-[var(--ds-type-lh-snug)] tracking-[var(--ds-type-track-title)]"
                >
                  {title}
                </h1>
              )}
              {/* pretty: no single word alone on the last line. */}
              {lead && (
                <p className="mt-2 text-[length:var(--fs-15)] leading-[var(--ds-type-lh-body)] text-[var(--ds-color-muted)] [text-wrap:pretty] max-[30rem]:text-[length:var(--fs-16)]">
                  {lead}
                </p>
              )}
              {children}
              {footNote && <PrivacyLine className="mt-4 text-[var(--ds-color-muted)]" />}
            </section>
          </div>
        </div>
      </div>
    </main>
  )
}
