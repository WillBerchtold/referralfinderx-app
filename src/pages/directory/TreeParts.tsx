import { useContext, useState } from 'react'
import { TAG_KIND_CLASS, TAG_TYPE_LABEL, phoneText, type Fact, type TagChip, type TagType } from '../../lib/directory'
import { showsTagTypes } from '../../lib/searchTags'
import { AuthContext } from '../../auth/authContext'
import { ToastContext } from '../../ui/toastContext'
import DirGlyph from './DirGlyph'

const TONE_CLASS: Record<Fact['tone'], string> = {
  ok: 'status ok',
  no: 'status no',
  warn: 'status warn',
  unknown: 'status',
  plain: 'status plain',
}

/** A status: dot, word and colour (spec `.status`), never the colour alone. */
export function StatusFact({ fact, className = '' }: { fact: Fact; className?: string }) {
  return <span className={`${TONE_CLASS[fact.tone]} ${className}`}>{fact.text}</span>
}

/** "tel:+18555550179" from "1-855-555-0179"; "" when there are no digits. */
function telHref(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  if (!digits) return ''
  return digits.length === 10 ? `tel:+1${digits}` : `tel:+${digits}`
}

function CopyButton({ value, what }: { value: string; what: string }) {
  const toastApi = useContext(ToastContext)
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      toastApi?.toast({ intent: 'positive', title: 'Copied', body: `${what} ${value}` })
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard access can be refused (no secure context); the number is
      // on screen to read, so there is nothing else to fall back to.
    }
  }
  return (
    <button
      type="button"
      className="iconbtn sm absolute right-2 top-1/2 -translate-y-1/2"
      aria-label={`Copy ${what.toLowerCase()} ${value}`}
      onClick={copy}
    >
      <DirGlyph name={copied ? 'check' : 'copy'} />
    </button>
  )
}

/** One phone or fax tile (the standard's reach box: the 1.5 px form edge,
 *  radius 6): the kicker, the number big and tabular, a copy button at the
 *  right edge. The fax is the hero, so its number is bold ink; the phone's
 *  is a step lighter. The phone dials on a tap. Padding is the spec's
 *  `.line` (10 _ 10 14) with 52 at the right, not 44: the 32 button sits 8
 *  from the edge, and a tile shrink-wrapped to its number keeps 12 clear
 *  between the number and the button (the spec's 44 assumes a wider tile).
 *  In a card narrower than 17rem (a phone at 125 % text) the number steps
 *  down to the 17 size, so a tile with a long toll-free number still fits
 *  its card. */
function ContactLine({ kind, value, lone }: { kind: 'Phone' | 'Fax'; value: string; lone: boolean }) {
  const href = kind === 'Phone' ? telHref(value) : ''
  const shown = phoneText(value)
  const number = (
    <b className={`whitespace-nowrap text-[length:var(--fs-19)] tracking-[.01em] tabular-nums text-[var(--ds-color-ink)] @max-[17rem]:text-[length:var(--fs-17)] ${kind === 'Fax' ? 'font-bold' : 'font-semibold'}`}>
      {shown}
    </b>
  )
  return (
    <div
      className={`relative grid grid-cols-[minmax(0,1fr)] max-w-full min-w-max gap-0.5 rounded-[var(--ds-radius-m)] border-[length:var(--ds-line-strong)] border-[var(--ds-color-form)] bg-[var(--ds-color-surface)] py-2.5 pr-13 pl-3.5 ${lone ? 'flex-none basis-[calc(50%-0.25rem)] @max-[25rem]:basis-full' : 'flex-1 basis-0'}`}
    >
      <span className="kicker gap-1.5">
        <DirGlyph name={kind === 'Phone' ? 'phone' : 'fax'} className="size-[0.8125rem] text-[var(--ds-color-accent)]" />
        {kind}
      </span>
      {href ? (
        <a href={href} className="inline-flex min-w-0 items-center no-underline hover:no-underline max-[30rem]:min-h-11">
          {number}
        </a>
      ) : (
        number
      )}
      <CopyButton value={shown} what={kind} />
    </div>
  )
}

/** The fax and phone tiles, the fax first (it is what a referral goes to),
 *  two equal columns (the mock-up's `.lines`), one across in a narrow card. A tile is never narrower than its number
 *  plus the copy button's 48px lane: when the two cannot sit side by side
 *  at that width they wrap to one column at any card size, so a number never
 *  runs under its copy button. */
export function ContactLines({ phone, fax }: { phone: string; fax: string }) {
  if (!phone && !fax) return null
  const lone = !(phone && fax)
  return (
    <div className="flex flex-wrap gap-2 @max-[25rem]:flex-col">
      {fax && <ContactLine kind="Fax" value={fax} lone={lone} />}
      {phone && <ContactLine kind="Phone" value={phone} lone={lone} />}
    </div>
  )
}

/** A label in the design's tag style: the kind's own shape and color.
 *  `ghost` is the dashed "offered here" form; `count` the people it comes
 *  from, when more than one. `title` defaults
 *  to the type word, and the type word follows the name for screen readers —
 *  both only while `showsTagTypes` holds (an explicit `title` still wins). */
export function TagPill({
  tag, ghost = false, count = 0, title,
}: {
  tag: TagChip
  ghost?: boolean
  count?: number
  title?: string
}) {
  // No provider (record unit tests) reads as held: no type word, as before.
  const profile = useContext(AuthContext)?.profile
  const typeWord = (TAG_TYPE_LABEL as Partial<Record<TagType, string>>)[tag.type]
  const showType = showsTagTypes(profile) && typeWord !== undefined
  return (
    <span
      className={`tag ${TAG_KIND_CLASS[tag.type] ?? 'k-sub'} ${ghost ? 'ghost' : ''}`}
      title={title ?? (showType ? typeWord : undefined)}
    >
      <span className="shape" aria-hidden="true" />
      <span className="t">{tag.display || tag.name}</span>
      {showType && <span className="sr-only">, {typeWord}</span>}
      {count > 1 && (
        <span className="from">
          <span className="sr-only">from </span>
          {count}
          <span className="sr-only"> people</span>
        </span>
      )}
    </span>
  )
}

/** "+3 more" at the end of a cut-short tag row. */
export function MoreTags({ n, suffix = ' more' }: { n: number; suffix?: string }) {
  if (n <= 0) return null
  return (
    <span className="tag more">
      <span className="t">
        +{n}
        {suffix}
      </span>
    </span>
  )
}

/** The "Place 1 of 2" / "Group" / "Practice" eyebrow with its glyph tile. */
export function Kicker({ glyph, children }: { glyph: 'group' | 'practice' | 'office' | 'pin' | 'person'; children: React.ReactNode }) {
  return (
    <span className="kicker whitespace-nowrap">
      <span className="k-ico">
        <DirGlyph name={glyph} />
      </span>
      {children}
    </span>
  )
}
