import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { SampleKind } from '../../lib/tutorial'
import Button from '../../ui/Button'
import Icon from '../../ui/Icon'
import StatusPill from '../../ui/StatusPill'

/**
 * The tour's sample panel.
 *
 * A step that would write -- add an office, approve a request, undo a list
 * change -- runs here instead of on the real screen: the person presses the
 * sample's own button and the sample shows the result (the Submitted line,
 * the Approved stamp, the restored row). Everything lives in this component's state. It imports no
 * API and sends no request, so a signed-in clinic's tour writes nothing; the
 * test spies on `fetch` for every kind to prove it.
 *
 * It says what it is twice: "Sample" at its head, and "Nothing here is
 * saved" under it. The words of each result are the real screen's own
 * (OfficeWizard's "Submitted for review", HistoryUndoTab's "Restored. A
 * point was saved first…").
 *
 * Placed by the host while its step is on, under the tour's dimming (z 54:
 * over a drawer's 50, under the dimming's 55), so the tour's cut-out shows
 * it and the hands-on step lets the press through. At a desk it stands at
 * the right, where a record would open, with the note beside it; on a phone
 * it sits under the top bar, clear of the tour's sheet at the foot.
 *
 * Tight (`data-sample-tight`): on a phone at a large text size the panel and
 * the tour's note do not both fit above the foot (390x844 at 125 %: 349 +
 * 431 tall in 681), and the sample's own button would go under the note. The panel measures the room above the note and, when its full
 * height does not fit, says the same thing in a line or two (its title, what
 * would be saved, its button, and the result once pressed). The full panel
 * comes back as soon as the room is there.
 *
 * Done (`data-state="done"`, what the step waits for) a stamp's hold after
 * the result shows (--ds-motion-stampHold): the result shows at once, and
 * the tour moves on once it has been read.
 */
export const SAMPLE_HOLD_MS = 1500

type Phase = 'ready' | 'confirm' | 'shown'

/** Room kept between the panel's foot and the note's top, and the margin a tight panel needs before it opens out again. */
const NOTE_ROOM_GAP = 8
const OPEN_OUT_MARGIN = 24

const FACT_LABEL = 'text-[length:var(--fs-12)] font-semibold text-[var(--ds-color-muted)]'
const FACT_VALUE = 'min-w-0 text-[length:var(--fs-15)] text-[var(--ds-color-ink)] [overflow-wrap:anywhere]'
/** The main press: 48 tall on a phone (the phone tap size). */
const ACT = 'max-[47.5rem]:min-h-[var(--ds-size-phoneTap)]'

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className={FACT_LABEL}>{label}</dt>
      <dd className={`m-0 ${FACT_VALUE}`}>{children}</dd>
    </div>
  )
}

/**
 * One line of result: the state word with its dot, then who and when. With
 * no word, the line alone (Undo's restored row already carries its tag).
 */
function Result({ word, intent = 'accepted', children }: { word?: string; intent?: 'accepted' | 'pending'; children?: ReactNode }) {
  return (
    <p className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1 border-t border-[var(--ds-color-line)] pt-3" data-sample-result="">
      {word && <StatusPill intent={intent} size="record">{word}</StatusPill>}
      {children && <span className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">{children}</span>}
    </p>
  )
}

function AddSample({ phase, act, tight }: { phase: Phase; act: () => void; tight: boolean }) {
  return (
    <>
      <h2 className="text-[length:var(--fs-17)] font-bold text-[var(--ds-color-ink)]">New office</h2>
      {tight ? (
        phase !== 'shown' && (
          <p className={`mt-1 ${FACT_VALUE}`}>
            Sample Dermatology, Dermatology, Caledonia · <span className="numeric">262-555-0142</span>
          </p>
        )
      ) : (
        <>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2">
            <Fact label="Name">Sample Dermatology</Fact>
            <Fact label="Specialty">Dermatology</Fact>
            <Fact label="Town">Caledonia</Fact>
            <Fact label="Fax"><span className="numeric">262-555-0142</span></Fact>
          </dl>
          <p className="mt-2 flex items-center gap-1.5 text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">
            <Icon name="check" size="sm" className="icon--accent flex-none" />
            No office with this name yet.
          </p>
        </>
      )}
      {phase === 'shown' ? (
        <Result word="Submitted for review" intent="pending">A reviewer checks it before it appears in search.</Result>
      ) : (
        <div className="mt-3 flex justify-end">
          <Button variant="primary" className={ACT} onClick={act} data-sample-act="">Submit for review</Button>
        </div>
      )}
    </>
  )
}

function ApproveSample({ phase, act, tight }: { phase: Phase; act: () => void; tight: boolean }) {
  const approved = phase === 'shown'
  return (
    <>
      <h2 className="text-[length:var(--fs-17)] font-bold text-[var(--ds-color-ink)]">Sample Cardiology, Caledonia</h2>
      {!(tight && approved) && (
        <p className="mt-0.5 text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">Fax changed · suggested by a Basic user today</p>
      )}
      {tight ? (
        !approved && (
          <p className={`mt-1 ${FACT_VALUE}`}>
            <span className="numeric">262-555-0110</span>
            {' to '}
            <span className="numeric font-semibold">262-555-0118</span>
          </p>
        )
      ) : (
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2">
          <Fact label="Before"><span className={`numeric ${approved ? 'text-[var(--ds-color-muted)] line-through' : ''}`}>262-555-0110</span></Fact>
          <Fact label="After"><span className="numeric font-semibold">262-555-0118</span></Fact>
        </dl>
      )}
      {approved ? (
        <Result word="Approved">by you, today. The record now reads 262-555-0118 for everyone.</Result>
      ) : (
        <div className="mt-3 flex justify-end">
          <Button variant="primary" className={ACT} onClick={act} data-sample-act="">Approve</Button>
        </div>
      )}
    </>
  )
}

function UndoSample({ phase, act, cancel, tight }: { phase: Phase; act: () => void; cancel: () => void; tight: boolean }) {
  const restored = phase === 'shown'
  const specialties = restored ? ['Pulmonology', 'Rheumatology', 'Sleep medicine'] : ['Pulmonology', 'Rheumatology']
  return (
    <>
      <h2 className="text-[length:var(--fs-17)] font-bold text-[var(--ds-color-ink)]">Undo history</h2>
      {tight ? (
        restored ? (
          <p className={`mt-1 ${FACT_VALUE}`} data-sample-row="restored">
            <span className="font-semibold">Sleep medicine</span>
            <StatusPill intent="accepted" className="ml-2">Restored</StatusPill>
          </p>
        ) : phase === 'ready' && (
          <p className={`mt-1 ${FACT_VALUE}`}>Removed “Sleep medicine” from Specialties · today, 9:40</p>
        )
      ) : (
        <>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p className="min-w-0 text-[length:var(--fs-15)] text-[var(--ds-color-ink)]">
              Removed in Specialties
              <span className="block text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">Removed “Sleep medicine” · today, 9:40</span>
            </p>
          </div>
          <p className={`mt-3 ${FACT_LABEL}`}>Specialties</p>
          <ul className="m-0 mt-1 list-none p-0" aria-label="Specialties in the sample">
            {specialties.map((s) => (
              <li
                key={s}
                className="flex items-center justify-between gap-2 border-t border-[var(--ds-color-line)] py-1.5 text-[length:var(--fs-14)] text-[var(--ds-color-ink)]"
                data-sample-row={s === 'Sleep medicine' ? 'restored' : undefined}
              >
                <span className={s === 'Sleep medicine' ? 'font-semibold' : ''}>{s}</span>
                {s === 'Sleep medicine' && <StatusPill intent="accepted">Restored</StatusPill>}
              </li>
            ))}
          </ul>
        </>
      )}
      {restored ? (
        // The row's own Restored tag says what happened; the line says the rest
        // ("Restored" twice would read as two events).
        <Result>A point was saved first, in case you need to undo this too.</Result>
      ) : phase === 'confirm' ? (
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-[length:var(--fs-14)] font-semibold text-[var(--ds-color-ink)]">Undo back to this point?</span>
          <Button onClick={cancel}>Cancel</Button>
          <Button variant="primary" className={ACT} onClick={act} data-sample-act="">Restore</Button>
        </div>
      ) : (
        <div className="mt-3 flex justify-end">
          <Button className={ACT} onClick={act} data-sample-act="">Restore</Button>
        </div>
      )}
    </>
  )
}

export default function SamplePanel({ kind }: { kind: SampleKind }) {
  const [phase, setPhase] = useState<Phase>('ready')
  const [done, setDone] = useState(false)
  const box = useRef<HTMLElement | null>(null)
  const [tight, setTight] = useState(false)
  // The panel's height drawn in full, measured whenever it is drawn in full.
  const fullH = useRef(0)
  // On a phone, the room above the tour's note against the panel's full height. React drops a
  // setState to the value it already has, so this can run every frame.
  const look = useCallback(() => {
    const el = box.current
    const note = document.querySelector<HTMLElement>('[data-tour-note]')
    if (!el || !note || typeof window.matchMedia !== 'function' || !window.matchMedia('(max-width: 47.5rem)').matches) {
      setTight(false)
      return
    }
    const n = note.getBoundingClientRect()
    if (n.height === 0 || fullH.current === 0) return
    const room = n.top - el.getBoundingClientRect().top - NOTE_ROOM_GAP
    setTight((was) => (was ? room < fullH.current + OPEN_OUT_MARGIN : fullH.current > room))
  }, [])
  // A new phase has a new full height: draw it in full once to measure it (before paint).
  useLayoutEffect(() => {
    fullH.current = 0
    // oxlint-disable-next-line react/set-state-in-effect -- measure the new phase in full before paint
    setTight(false)
  }, [phase])
  useLayoutEffect(() => {
    if (!tight && box.current) fullH.current = box.current.offsetHeight
    look()
  })
  // The note moves between frames: look again each frame while the panel is up.
  useEffect(() => {
    let raf = 0
    const loop = () => {
      look()
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [look])

  // The result is on screen at once; the step counts as done a stamp's hold later.
  useEffect(() => {
    if (phase !== 'shown') return
    const timer = window.setTimeout(() => setDone(true), SAMPLE_HOLD_MS)
    return () => window.clearTimeout(timer)
  }, [phase])

  // Undo asks once more, as the real Restore does; the others act at once.
  const act = () => setPhase((p) => (kind === 'undo' && p === 'ready' ? 'confirm' : 'shown'))
  const cancel = () => setPhase('ready')

  return createPortal(
    <section
      ref={box}
      aria-label="Sample for the tour"
      data-tour-sample={kind}
      data-sample-tight={tight ? '' : undefined}
      data-state={done ? 'done' : undefined}
      className={
        'pop-surface fixed z-[54] !px-5 !py-4 ' +
        // At a desk, under the page's head row (Search's Recent, Saved and
        // Save this search end at about 7 rem; at 6 rem the panel's edge would
        // run through them).
        'right-6 top-[8.5rem] w-[min(25rem,calc(100vw-2rem))] ' +
        'max-[47.5rem]:left-4 max-[47.5rem]:right-4 max-[47.5rem]:top-[4.5rem] max-[47.5rem]:w-auto max-[47.5rem]:!p-4'
      }
    >
      <p className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <span className="text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-accent)]">Sample</span>
        <span className="text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">Nothing here is saved</span>
      </p>
      {kind === 'add' && <AddSample phase={phase} act={act} tight={tight} />}
      {kind === 'approve' && <ApproveSample phase={phase} act={act} tight={tight} />}
      {kind === 'undo' && <UndoSample phase={phase} act={act} cancel={cancel} tight={tight} />}
    </section>,
    document.body,
  )
}
