import { useEffect, useMemo, useRef, useState } from 'react'
import { api, ApiError } from '../lib/api'
import { spellCount } from '../lib/history'
import type { ChangeRequestPayload, InsuranceStatus, InsurancePlan, NewValue, Office, PlaceOption, SimilarOffice, ValueCount } from '../lib/types'
import { ageRangesPayload } from '../lib/types'
import { formatRanges } from '../lib/ages'
import { answerWord } from '../lib/columns'
import { namesLine, specialtyList } from '../lib/specialtyNames'
import { useAuth } from '../auth/AuthProvider'
import AgeRangeEditor, { type AgeRangeRow } from '../ui/AgeRangeEditor'
import Button from '../ui/Button'
import Input from '../ui/Input'
import Select from '../ui/Select'
import Textarea from '../ui/Textarea'
import Field from '../ui/Field'
import Icon from '../ui/Icon'
import Chip from '../ui/Chip'
import Alert from '../ui/Alert'
import Drawer from '../ui/Drawer'
import StatusPill from '../ui/StatusPill'
import { statusIntentFor } from '../ui/statusIntent'
import SearchSelect from '../ui/SearchSelect'
import SpecialtyPicker, { NO_NEW_NAMES, useSpecialtyAsk } from '../ui/SpecialtyPicker'
import { flashNotesWords } from '../lib/notesFlash'
import SensitiveWarning from '../ui/SensitiveWarning'
import { refuse, refusalFromError, type Refusal } from '../lib/phiGuard'
import { BAD_WEB_ADDRESS, isUnprocessable, isWebAddress, normaliseWebAddress, refusedLeadKeys } from '../lib/webAddress'
import { useToast } from '../ui/Toast'
import { NEW_KIND_LABEL } from '../ui/newValueKinds'
import { NotRecorded, PickField } from './formParts'
import TownField from '../components/TownField'
import { townRefusal, townRefusalSite, townWire, type TownPick } from '../lib/townPick'
import { useMediaQuery } from '../lib/useMediaQuery'

/** Each duplicate row's right-hand words, as drawn. */
const REASON_WORDS: Record<SimilarOffice['reason'], string> = {
  same_name: 'Same name',
  same_name_different_suite: 'Same name, different suite',
  same_address: 'Same address',
  name_contains: 'Name contains yours',
  similar_name: 'Similar name',
}

/** Reasons that read as strong (the `.why.strong` look, as drawn). */
const STRONG_REASONS: ReadonlySet<SimilarOffice['reason']> = new Set([
  'same_name', 'same_name_different_suite', 'same_address',
])

const YNU: InsuranceStatus[] = ['accepted', 'declined', 'unknown']

const STEPS = ['Name', 'Specialty', 'Locations', 'Contact', 'Insurance', 'Review'] as const
type StepIndex = 0 | 1 | 2 | 3 | 4 | 5

/** The two yes/no answers, named the one way the record and bulk edit name
 *  them ("Spanish spoken" both places). */
const ANSWERS = [['new_patients', 'New patients'], ['spanish', 'Spanish spoken']] as const

/* The step row: one box per step at radius 6 (a control's corner), 32 tall,
   the 14 size at 600, each with its number in a 20 square badge at radius 4.
   Now: filed forward like the selected tab -- the page's ground, the ink, a
   3 px green cap, and the number on the green. Done: the ink with a green
   tick in the badge, and it can be pressed to go back. Later: muted, not
   pressable. The step says which it is in words too (aria-current, and the
   tick or the number). The row wraps; it never scrolls sideways. */
const STEP_PILL =
  'inline-flex min-h-8 items-center gap-2 rounded-[var(--ds-radius-m)] border py-1 pr-3 pl-1.5 ' +
  'text-[length:var(--fs-14)] font-semibold transition-colors duration-[var(--ds-motion-fast)]'
const STEP_ON =
  'border-[var(--ds-color-line-2)] bg-[var(--ds-color-sheet)] text-[var(--ds-color-ink)] shadow-[inset_0_var(--ds-line-cap)_0_var(--ds-color-accent)]'
const STEP_DONE = 'border-[var(--ds-color-line-2)] text-[var(--ds-color-ink)] hover:border-[var(--ds-color-accent)]'
const STEP_LATER = 'cursor-default border-[var(--ds-color-line)] text-[var(--ds-color-muted)]'
const STEP_DOT = 'grid size-5 flex-none place-items-center rounded-[var(--ds-radius-s)] text-[length:var(--fs-12)] font-bold tabular-nums'
const STEP_DOT_ON = 'bg-[var(--ds-color-accent)] text-[var(--ds-color-accent-ink)]'
const STEP_DOT_DONE = 'bg-[var(--ds-color-accent-soft)] text-[var(--ds-color-accent)]'
const STEP_DOT_LATER = 'border border-[var(--ds-color-line-2)]'

/* One location: the second surface inside a hairline at radius 6 (the
   standard's inset box), so each site reads as its own set of questions. */
const SITE_CARD =
  'min-w-0 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface-2)] p-4 max-[47.5rem]:p-3'
/* The review's summary: the record's fact grid -- a
   hairline box at radius 6, each fact a cell split from its neighbours by
   hairlines (the gap shows the line colour behind), two to a row from 640. */
const REVIEW_CARD =
  'overflow-hidden rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-line-2)]'
const REVIEW_CELL = 'min-w-0 bg-[var(--ds-color-surface)] px-3 py-2 sm:last:odd:col-span-2'
/* The name over each part of the review below the grid: the label voice,
   13 at 600 in the muted ink, as each cell's own label. */
const REVIEW_HEAD = 'text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-muted)]'
/* One answered plan: a line on the surface inside a hairline at radius 6,
   the name wrapping beside its answer rather than being cut off. */
const PLAN_ROW =
  'flex min-w-0 items-center gap-3 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] ' +
  'bg-[var(--ds-color-surface)] py-1.5 pr-1.5 pl-3'

/**
 * Matches MAX_BULK_OFFICES server-side. The largest real group in the directory
 * is 20 sites, so this is a mis-click guard rather than a limit anyone meets.
 */
const MAX_SITES = 50

/* The example words in the Street and Website boxes: whole at a desk, the
   shorter form on a phone so nothing is cut at 390 or 360. */
const STREET_EXAMPLE = { desk: 'For example, 100 Example Street, Suite 240', phone: '100 Example Street, Suite 240' }
const WEBSITE_EXAMPLE = { desk: 'For example, harborlanecardiology.example', phone: 'harborlanecardiology.example' }

/** One town pick as one key: the town and the other name it goes by. */
const siteKey = (pick: TownPick) => `${pick.town}|${pick.place ?? ''}`

/**
 * One duplicate alert: the plain reason words in place of the percentage,
 * for every clinic. Intent and title stay on `similarity >= 0.9`.
 */
function DupAlert({ rows }: { rows: SimilarOffice[] }) {
  const strong = rows.filter((s) => s.similarity >= 0.9)
  return (
    <Alert
      intent={strong.length ? 'caution' : 'info'}
      title={strong.length ? 'This may already be in the directory' : 'Offices with a similar name'}
    >
      <p className="mb-2">
        {strong.length
          ? 'Check these first. A second copy of an office makes the directory harder to trust.'
          : 'Not necessarily a problem, but worth a look.'}
      </p>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
        {rows.map((s) => (
          // The reason sits UNDER the office name on its own line: beside it the pill would steal the row's width and cut the
          // address mid-phrase in the narrow drawer.
          <li key={s.id} className="grid grid-cols-[minmax(0,1fr)] min-w-0 gap-1 text-[length:var(--fs-14)]">
            <span className="min-w-0 break-words">
              <span className="font-semibold text-[var(--ds-color-ink)]">{s.provider_name}</span>
              {s.location && <span className="text-[var(--ds-color-muted)]"> · {s.location}</span>}
              {s.is_closed && <span className="text-[var(--ds-color-no)]"> · Closed</span>}
            </span>
            <span className={`why${STRONG_REASONS.has(s.reason) ? ' strong' : ''} justify-self-start`}>{REASON_WORDS[s.reason] ?? 'Similar name'}</span>
          </li>
        ))}
      </ul>
    </Alert>
  )
}

/**
 * One site's own alert: only the rows the
 * street check is for (`same_address`, `same_name_different_suite`), always
 * under the caution title and body, each reading "· {address_line},
 * {location}". The name-step alert above stays as is.
 */
function siteAlertRows(rows: SimilarOffice[] | undefined): SimilarOffice[] {
  return (rows ?? []).filter((s) => s.reason === 'same_address' || s.reason === 'same_name_different_suite')
}

function SiteAlert({ rows }: { rows: SimilarOffice[] }) {
  const listed = siteAlertRows(rows)
  if (listed.length === 0) return null
  return (
    <Alert
      intent="caution"
      title="This may already be in the directory"
    >
      <p className="mb-2">
        Check these first. A second copy of an office makes the directory harder to trust.
      </p>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
        {listed.map((s) => {
          const street = [s.address_line, s.location].filter(Boolean).join(', ')
          return (
            // As above: the reason under the name, and the street wraps
            // between words, never mid-phrase.
            <li key={s.id} className="grid grid-cols-[minmax(0,1fr)] min-w-0 gap-1 text-[length:var(--fs-14)]">
              <span className="min-w-0 break-words">
                <span className="font-semibold text-[var(--ds-color-ink)]">{s.provider_name}</span>
                {street && <span className="text-[var(--ds-color-muted)]"> · {street}</span>}
                {s.is_closed && <span className="text-[var(--ds-color-no)]"> · Closed</span>}
              </span>
              <span className={`why${STRONG_REASONS.has(s.reason) ? ' strong' : ''} justify-self-start`}>{REASON_WORDS[s.reason] ?? 'Similar name'}</span>
            </li>
          )
        })}
      </ul>
    </Alert>
  )
}

export interface WizardSeed {
  /** Present when copying: everything is prefilled except name and location. */
  from?: Office
}

/**
 * One site. A practice with several sites is several office records sharing an
 * identical provider name and differing only by town -- which is how every
 * multi-location practice already in the directory is represented, so nothing
 * here invents a naming convention.
 */
interface Site {
  /** The town picked from the list (the county comes with it); null until one is. */
  pick: TownPick | null
  /** The pick's town text, '' until one is picked (what the duplicate check and the review read). */
  location: string
  /** Building number and street, and the suite if
   *  there is one. Typed for the duplicate check; saved on the new office. */
  address_line: string
  /** This location's own website, if it has one. Optional, sent
   *  only when typed; it says where to look and is never copied into the directory. */
  website: string
}

interface Draft {
  provider_name: string
  /** Several specialties, the main one first. */
  specialties: string[]
  subspecialty: string[]
  /** Always at least one. One entry is the ordinary single-office case. */
  sites: Site[]
  phone: string
  fax: string
  booking_delay: string
  notes: string
  new_patients: InsuranceStatus
  /**
   * Ages seen: the editor replaces the Pediatric select, and the wizard
   * sends no `pedi`. Only
   * whole-office ranges here: a new office holds no labels yet, so there is
   * no program to name (programs are added from the office's record).
   */
  ages: AgeRangeRow[]
  spanish: InsuranceStatus
  /** Only the plans the user chose to answer. Anything absent stays unknown. */
  insurance: Record<string, InsuranceStatus>
}

const emptySite = (): Site => ({ pick: null, location: '', address_line: '', website: '' })

const emptyDraft = (): Draft => ({
  provider_name: '', specialties: [], subspecialty: [], sites: [emptySite()],
  phone: '', fax: '', booking_delay: '', notes: '',
  new_patients: 'unknown', ages: [], spanish: 'unknown', insurance: {},
})

const draftFrom = (o: Office): Draft => ({
  // Name and location are deliberately blank: copying an office means adding
  // another site, and carrying the old name over is how duplicates get made.
  provider_name: '',
  sites: [emptySite()],
  // An office stored before Release 1 carries only `specialty` text, which
  // loads as the single main name.
  specialties: specialtyList(o).map((s) => s.name),
  subspecialty: o.subspecialty ? o.subspecialty.split(',').map((s) => s.trim()).filter(Boolean) : [],
  phone: '', fax: '',
  booking_delay: o.booking_delay,
  notes: o.notes,
  new_patients: o.new_patients,
  // The office-wide ranges of the office being copied, never its Pedi mark.
  // A program row names a label the new location does not hold, so it is
  // left behind rather than sent as a whole-office range.
  ages: (o.age_ranges ?? [])
    .filter((r) => !r.program)
    .map((r) => ({ minAgeMonths: r.min_age_months, underAgeMonths: r.under_age_months })),
  spanish: o.spanish,
  insurance: { ...o.insurance },
})

export default function OfficeWizard({
  open, onClose, seed, onSubmitted,
}: {
  open: boolean
  onClose: () => void
  seed?: WizardSeed
  onSubmitted?: () => void
}) {
  const [step, setStep] = useState<StepIndex>(0)
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  /** The sites whose website box was left (its error may now draw), and the sites
   *  the server refused (a 422 naming the box), each until that box is edited. */
  const [touchedSites, setTouchedSites] = useState<ReadonlySet<number>>(new Set())
  const [refusedSites, setRefusedSites] = useState<ReadonlySet<number>>(new Set())
  const [notesRefusal, setNotesRefusal] = useState<Refusal | null>(null)

  const [specialties, setSpecialties] = useState<ValueCount[]>([])
  const [subspecialties, setSubspecialties] = useState<ValueCount[]>([])
  const [plans, setPlans] = useState<InsurancePlan[]>([])
  const [placeRows, setPlaceRows] = useState<PlaceOption[]>([])
  /** The API's town refusal, shown as written under each picked town until it is picked again. */
  const [townErrors, setTownErrors] = useState<Record<number, string>>({})

  const [similar, setSimilar] = useState<SimilarOffice[]>([])
  const [checkingName, setCheckingName] = useState(false)
  // True when the last duplicate check was refused or failed (429, network,
  // server error). A refused check must never read as "no similar offices".
  const [checkFailed, setCheckFailed] = useState(false)
  // Bumped by "Check again" to re-run the check for the same name.
  const [checkNonce, setCheckNonce] = useState(0)
  // Each site's own duplicate rows, re-checked with
  // its street. Every clinic sees these, held or not.
  const [siteSimilar, setSiteSimilar] = useState<Record<number, SimilarOffice[]>>({})
  const { toast } = useToast()
  const { profile } = useAuth()
  /** The new pickers show for Release 1 only. */
  const release1 = profile?.release1 === true
  const specAsk = useSpecialtyAsk()
  const subAsk = useSpecialtyAsk({ subspecialty: true })
  const phoneWidth = useMediaQuery('(max-width: 47.5rem)')


  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }))

  const setSite = (index: number, patch: Partial<Site>) =>
    setDraft((d) => ({
      ...d,
      sites: d.sites.map((s, i) => (i === index ? { ...s, ...patch } : s)),
    }))

  // The prompt's "Go to notes": the notes box lives on the Contact step
  // (`step === 3`), which is not mounted from the Specialty step, so the
  // focus waits for the step change rather than landing nowhere. It lands on
  // the first step whose check fails, never past one, and only focuses the
  // notes when it really lands on step 3.
  const notesFocusPending = useRef(false)
  const focusWizardNotes = () => {
    const target: StepIndex = !canAdvance[1] ? 1 : !canAdvance[2] ? 2 : 3
    notesFocusPending.current = target === 3
    setStep(target)
  }
  const notesFlashPending = useRef<string | null>(null)
  // The words are held until the Notes box is on screen with its text
  // (Contact step); the mark never moves focus.
  const flashWizardNotes = (words: string) => {
    notesFlashPending.current = words
  }
  useEffect(() => {
    if (step === 3 && notesFocusPending.current) {
      notesFocusPending.current = false
      document.getElementById('wizard-notes')?.focus()
    }
    // Words appended from the Specialty step flash in the Notes box
    // when Contact opens (same deferred trip: the box is not mounted at add
    // time). Consumed once, so later visits do not re-flash old words.
    if (step === 3 && notesFlashPending.current) {
      const words = notesFlashPending.current
      notesFlashPending.current = null
      flashNotesWords('wizard-notes', words)
    }
  }, [step])

  const addSite = () => setDraft((d) => ({ ...d, sites: [...d.sites, emptySite()] }))

  const removeSite = (index: number) => {
    // The rows belong to positions: dropping one shifts the rest, so the
    // per-site matches go rather than read under the wrong street.
    setSiteSimilar({})
    setTouchedSites(new Set())
    setRefusedSites(new Set())
    setTownErrors({})
    setDraft((d) => ({
      ...d,
      // Never below one -- an office with no location is not a thing that can
      // be submitted, and an empty list would read as a broken screen.
      sites: d.sites.length <= 1 ? d.sites : d.sites.filter((_, i) => i !== index),
    }))
  }

  useEffect(() => {
    if (!open) return
    // oxlint-disable-next-line react/set-state-in-effect -- reset the wizard to step 0 with fresh state each time it opens
    setStep(0)
    setError('')
    setTouchedSites(new Set())
    setRefusedSites(new Set())
    setSiteSimilar({})
    setDraft(seed?.from ? draftFrom(seed.from) : emptyDraft())
    api.listSpecialties().then(setSpecialties).catch(() => {})
    api.listSubspecialties().then(setSubspecialties).catch(() => {})
    api.listInsurancePlans().then(setPlans).catch(() => {})
    // The official towns of the clinic's states, so a new office can be filed anywhere in them.
    Promise.resolve().then(() => api.listPlaces({ scope: 'reference' })).then((r) => setPlaceRows(r.options)).catch(() => {})
    setTownErrors({})
  }, [open, seed])

  // Duplicate check runs while typing, debounced -- the whole point is to warn
  // before the office is created, not to report it afterwards.
  useEffect(() => {
    const name = draft.provider_name.trim()
    // oxlint-disable-next-line react/set-state-in-effect -- clear stale duplicate matches when the typed name is too short to check
    if (name.length < 3) { setSimilar([]); setCheckFailed(false); return }
    setCheckingName(true)
    let current = true
    const t = setTimeout(() => {
      api.similarOffices(name)
        .then((rows) => { if (current) { setSimilar(rows); setCheckFailed(false) } })
        .catch(() => { if (current) { setSimilar([]); setCheckFailed(true) } })
        .finally(() => { if (current) setCheckingName(false) })
    }, 350)
    return () => { current = false; clearTimeout(t); setCheckingName(false) }
  }, [draft.provider_name, checkNonce])

  // Each site's street re-asks the check with the street along (debounced,
  // 350 ms, at 3 street characters). The street travels only when non-blank.
  const streetKey = draft.sites.map((s) => `${s.address_line.trim()}|${s.location.trim()}`).join('~')
  useEffect(() => {
    const name = draft.provider_name.trim()
    // Nothing to check against: clear any rows a previous street showed.
    // oxlint-disable-next-line react/set-state-in-effect -- clear stale site matches when there is nothing to check them against
    if (name.length < 3) { setSiteSimilar({}); return }
    const streets = draft.sites.map((s) => s.address_line.trim())
    if (!streets.some((s) => s.length >= 3)) { setSiteSimilar({}); return }
    let current = true
    const t = setTimeout(() => {
      void Promise.all(streets.map((street) =>
        street.length >= 3
          ? api.similarOffices(name, street).catch((): SimilarOffice[] => [])
          : Promise.resolve(null),
      )).then((rows) => {
        if (!current) return
        setSiteSimilar((prev) => {
          const next = { ...prev }
          rows.forEach((r, i) => {
            if (r === null) delete next[i]
            else next[i] = r
          })
          return next
        })
      })
    }, 350)
    return () => { current = false; clearTimeout(t) }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- re-runs on the streets' text, not the site objects
  }, [draft.provider_name, streetKey])

  const knownSubs = useMemo(() => new Set(subspecialties.map((s) => s.value.toLowerCase())), [subspecialties])

  /** The filled-in sites, trimmed. What actually gets submitted. */
  const sites = useMemo(
    () => draft.sites
      .filter((s): s is Site & { pick: TownPick } => s.pick !== null)
      .map((s) => ({ pick: s.pick, location: s.pick.location, address_line: s.address_line.trim(), website: s.website.trim() })),
    [draft.sites],
  )

  /**
   * Towns entered twice. The server refuses these, but catching it here means
   * the user sees it beside the field rather than as a failed submission six
   * steps later. One town is one pick from the list (town and other name):
   * two towns may share a name.
   */
  const duplicateTowns = useMemo(() => {
    const seen = new Set<string>()
    const dupes = new Set<string>()
    for (const s of sites) {
      const key = siteKey(s.pick)
      if (seen.has(key)) dupes.add(key)
      seen.add(key)
    }
    return dupes
  }, [sites])

  /** Values this draft would introduce that don't exist in the directory yet,
   *  each said as "New specialty: X", "New town: Y". */
  const newValues = useMemo(() => {
    const out: { kind: NewValue['kind']; value: string }[] = []
    // No specialty is new here: the picker offers the standard list only,
    // and a missing one is asked for, not typed in.
    for (const s of draft.subspecialty) {
      if (!knownSubs.has(s.toLowerCase())) out.push({ kind: 'subspecialty', value: s })
    }
    // A town is always picked from the list, so it is never a new name.
    return out
  }, [draft.subspecialty, knownSubs])

  const answeredPlans = Object.keys(draft.insurance)

  /** A site's website is fine when blank, or when the server would take it once `https://` is added. */
  const siteWebsiteBad = (i: number) => {
    const typed = draft.sites[i]?.website.trim() ?? ''
    return typed !== '' && (!isWebAddress(typed) || refusedSites.has(i))
  }
  const anyWebsiteBad = draft.sites.some((_, i) => draft.sites[i].location.trim() !== '' && siteWebsiteBad(i))

  /* A bad site website must not leave Next grayed with no reason while the
     clinic is still in the box (its line draws only on blur, and a disabled
     Next takes no focus). When a website is all that stops step 2,
     Next stays pressable: it draws every such box's line and lands on the
     first, like Review changes does for the group website, and never moves on. */
  const badWebsiteSites = draft.sites
    .map((s, i) => (s.location.trim() !== '' && siteWebsiteBad(i) ? i : -1))
    .filter((i) => i >= 0)
  const next = () => {
    if (step === 2 && badWebsiteSites.length > 0) {
      setTouchedSites((t) => new Set([...t, ...badWebsiteSites]))
      document.getElementById(`wizard-site-website-${badWebsiteSites[0]}`)?.focus()
      return
    }
    setStep((s) => Math.min(5, s + 1) as StepIndex)
  }

  const canAdvance: Record<StepIndex, boolean> = {
    0: draft.provider_name.trim().length >= 2,
    1: draft.specialties.length > 0,
    2: sites.length > 0 && duplicateTowns.size === 0 && !anyWebsiteBad,
    3: true,
    4: true,
    5: true,
  }
  /** Step 2 is held back only by a website box: Next stays pressable and says why (see `next`). */
  const websiteOnlyBlocks = step === 2 && anyWebsiteBad && sites.length > 0 && duplicateTowns.size === 0

  const submit = async () => {
    const refusal = refuse({ notes: draft.notes.trim() })
    // Submit is only reachable from the review step (5); the notes field that
    // refused is on step 3, so this jumps back there -- otherwise the error
    // would name a field the person cannot currently see.
    if (refusal) { setNotesRefusal(refusal); setStep(3); return }
    setSubmitting(true)
    setError('')
    try {
      const providerName = draft.provider_name.trim()
      const specNames = draft.specialties.map((s) => s.trim()).filter(Boolean)
      /** Everything that is the same at every site. */
      const shared = {
        provider_name: providerName,
        // Release 1 sends the whole list with the main first; a held clinic
        // sends the single specialty.
        ...(release1
          ? { specialties: specNames, specialty: specNames[0] ?? '' }
          : { specialty: specNames[0] ?? '' }),
        subspecialty: draft.subspecialty.join(', '),
        phone: draft.phone.trim(),
        fax: draft.fax.trim(),
        booking_delay: draft.booking_delay.trim(),
        notes: draft.notes.trim(),
        new_patients: draft.new_patients,
        spanish: draft.spanish,
        // Sent only when there is something to say: a new office starts with
        // no ranges, so an empty list is no change. Never the
        // "Clear all ages" flag -- a new office has nothing to clear.
        ...(draft.ages.length > 0 ? { age_ranges: ageRangesPayload(draft.ages) } : {}),
        // Only answered plans go in the payload; the rest stay unknown, which
        // is what "we haven't checked" should mean.
        ...draft.insurance,
      }

      /**
       * One site stays an ordinary add_office, so the common case keeps the
       * request shape, the queue label and the review screen it always had.
       * Several sites become a single add_offices the steward approves once --
       * moving the repetition off the submitter only to hand it to the reviewer
       * would not have fixed much.
       */
      // `specialties` travels as a list of names and each site carries its
      // own `address_line` (the API's `validate_specialties` and
      // `normalized_sites`); `ChangeRequestPayload` predates the list, so the
      // one cast sits here, where it is sent.
      if (sites.length === 1) {
        await api.submitChangeRequest({
          change_type: 'add_office',
          payload: {
            ...shared,
            // The town by id (and the other name it goes by); the
            // text rides along for the reviewer, and approval stores the list's own.
            ...townWire(sites[0].pick),
            location: sites[0].location,
            // The street travels only when one was typed: an empty
            // `address_line` would surface as an empty Address row at review.
            ...(sites[0].address_line ? { address_line: sites[0].address_line } : {}),
            // The location's own website, only when typed.
            ...(sites[0].website ? { website: normaliseWebAddress(sites[0].website) ?? sites[0].website } : {}),
          } as unknown as ChangeRequestPayload,
          changes_summary: `New office: ${providerName}`,
        })
      } else {
        await api.submitChangeRequest({
          change_type: 'add_offices',
          payload: {
            ...shared,
            locations: sites.map((s) => ({
              ...townWire(s.pick),
              location: s.location,
              ...(s.address_line ? { address_line: s.address_line } : {}),
              ...(s.website ? { website: normaliseWebAddress(s.website) ?? s.website } : {}),
            })),
          } as unknown as ChangeRequestPayload,
          changes_summary: `New practice: ${providerName} — ${sites.length} locations`,
        })
      }

      toast({
        intent: 'positive',
        title: 'Submitted for review',
        body: sites.length === 1
          ? 'A reviewer checks it before it appears in search.'
          : `All ${sites.length} locations went as one suggestion. A reviewer checks them before they appear in search.`,
      })
      onSubmitted?.()
      onClose()
    } catch (e) {
      const serverRefusal = refusalFromError(e)
      if (serverRefusal) { setNotesRefusal(serverRefusal); setStep(3); return }
      // A town the API refuses is said as written, under the town field(s) it came from.
      const message = e instanceof Error ? e.message : ''
      const townWords = townRefusal(message)
      if (townWords) {
        const picked = draft.sites.map((s, i) => (s.pick ? i : -1)).filter((i) => i >= 0)
        // The API names the location (`locations.<i>.town`, i counting the sent ones): that one only. With no
        // location named, every picked town carries it.
        const named = townRefusalSite(message)
        const at = named !== null && picked[named] !== undefined ? [picked[named]] : picked
        setTownErrors(Object.fromEntries(at.map((i) => [i, townWords])))
        setStep(2)
        return
      }
      // A 422 that names a website box: that site's own error line, never the server's sentence.
      if (isUnprocessable(e)) {
        const named = refusedLeadKeys(e)
        const filled = draft.sites.map((s, i) => ({ i, filled: s.location.trim() !== '' })).filter((x) => x.filled).map((x) => x.i)
        const hit = new Set<number>(named.sites.map((n) => filled[n]).filter((i): i is number => i !== undefined))
        if (named.website && filled.length === 1) hit.add(filled[0])
        if (hit.size > 0) {
          setRefusedSites(hit)
          setTouchedSites((t) => new Set([...t, ...hit]))
          setStep(2)
          return
        }
      }
      setError(e instanceof ApiError ? e.message : 'Could not submit this request')
    } finally {
      setSubmitting(false)
    }
  }

  const title = seed?.from ? `New location for ${seed.from.provider_name}` : 'Add an office'

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={title}
      subtitle="A reviewer checks it before it appears in search."
      footer={
        <div className="flex flex-wrap w-full items-center justify-between gap-2">
          <Button
            variant="ghost"
            icon="chevron-left"
            onClick={() => setStep((s) => Math.max(0, s - 1) as StepIndex)}
            disabled={step === 0}
          >
            Back
          </Button>
          {step < 5 ? (
            <Button
              variant="primary"
              iconEnd="chevron-right"
              onClick={next}
              disabled={!canAdvance[step] && !websiteOnlyBlocks}
            >
              Next
            </Button>
          ) : (
            <Button variant="primary" icon="check" loading={submitting} onClick={() => void submit()}>
              Submit for review
            </Button>
          )}
        </div>
      }
    >
      {/* Progress is a row of named steps rather than a bar: with six steps
          the name is more useful than the proportion. The row wraps; it never
          scrolls sideways. */}
      <ol className="mb-5 flex flex-wrap gap-1.5" aria-label="Progress" data-wizard-steps>
        {STEPS.map((label, i) => {
          const current = i === step
          const done = i < step
          return (
            <li key={label}>
              <button
                type="button"
                // Backwards only -- jumping ahead would skip the validation each
                // step performs on the one before it.
                onClick={() => done && setStep(i as StepIndex)}
                disabled={i > step}
                aria-current={current ? 'step' : undefined}
                data-wizard-step={i}
                className={`${STEP_PILL} ${current ? STEP_ON : done ? STEP_DONE : STEP_LATER}`}
              >
                <span className={`${STEP_DOT} ${current ? STEP_DOT_ON : done ? STEP_DOT_DONE : STEP_DOT_LATER}`} aria-hidden="true">
                  {done ? <Icon name="check" size="sm" className="size-3 ![stroke-width:2.6]" /> : i + 1}
                </span>
                {label}
              </button>
            </li>
          )
        })}
      </ol>

      {error && <Alert intent="negative" className="mb-4" onDismiss={() => setError('')}>{error}</Alert>}

      {step === 0 && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <Field
            label="Office name"
            // Was "include the site if this is one of several", which now
            // contradicts the Locations step: sites of one practice share a
            // name and are told apart by their town, which is how every
            // multi-site practice in the directory is already recorded.
            hint="How staff will search for it. Every location you add shares this name."
          >
            {(f) => (
              <Input
                autoFocus
                value={draft.provider_name}
                onChange={(e) => set('provider_name', e.target.value)}
                placeholder="e.g. Rivenmoor Cardiology"
                {...f}
              />
            )}
          </Field>

          <div aria-live="polite">
            {checkingName && <p className="hint">Checking for offices with this name…</p>}
            {!checkingName && checkFailed && (
              <Alert
                intent="caution"
                actions={
                  <Button size="sm" icon="refresh" onClick={() => setCheckNonce((n) => n + 1)}>Check again</Button>
                }
              >
                {"Couldn't check for duplicates right now — try again in a moment."}
              </Alert>
            )}
            {!checkingName && !checkFailed && similar.length > 0 && (
              <DupAlert rows={similar} />
            )}
          </div>
        </div>
      )}

      {step === 1 && (
        release1 ? (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
            <PickField
              label={<span className="label" id="w-specialty">Specialties</span>}
              hint="The main one first. Add another if the office does more than one."
            >
              <SpecialtyPicker
                mode="specialties"
                value={draft.specialties}
                onChange={(v) => set('specialties', v)}
                options={specialties.map((s) => ({ value: s.value, count: s.count }))}
                notes={draft.notes}
                onNotesChange={(v) => set('notes', v)}
                onGoToNotes={focusWizardNotes}
                onNotesAdded={flashWizardNotes}
                ariaLabelledBy="w-specialty"
                placeholder="Search the list…"
                standardList
              />
            </PickField>
            <PickField
              label={<span className="label" id="w-subspecialty">Tags <span className="hint font-normal">(optional)</span></span>}
              hint="Add or remove as many as they have."
            >
              <SpecialtyPicker
                mode="tags"
                value={draft.subspecialty}
                onChange={(v) => set('subspecialty', v)}
                options={subspecialties.map((s) => ({ value: s.value, count: s.count }))}
                notes={draft.notes}
                onNotesChange={(v) => set('notes', v)}
                onGoToNotes={focusWizardNotes}
                onNotesAdded={flashWizardNotes}
                ariaLabelledBy="w-subspecialty"
                placeholder="Search the list…"
                standardList
              />
            </PickField>
          </div>
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
            <PickField label={<span className="label" id="w-specialty">Specialty</span>} hint="Choose from the list.">
              <SearchSelect
                placeholder="Search the list…"
                options={specialties.map((s) => ({ value: s.value, count: s.count }))}
                value={draft.specialties.slice(0, 1)}
                onChange={(v) => set('specialties', v)}
                multiple={false}
                ariaLabelledBy="w-specialty"
                allowCreate
                canCreate={NO_NEW_NAMES}
                emptyAction={specAsk.emptyAction}
              />
              {specAsk.line}
            </PickField>
            <PickField
              label={<span className="label" id="w-subspecialty">Tags <span className="hint font-normal">(optional)</span></span>}
            >
              <SearchSelect
                placeholder="Search the list…"
                options={subspecialties.map((s) => ({ value: s.value, count: s.count }))}
                value={draft.subspecialty}
                onChange={(v) => set('subspecialty', v)}
                ariaLabelledBy="w-subspecialty"
                allowCreate
                canCreate={NO_NEW_NAMES}
                emptyAction={subAsk.emptyAction}
              />
              {subAsk.line}
            </PickField>
          </div>
        )
      )}

      {step === 2 && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
            One town per location. Every location shares the name above, and they all go to a
            reviewer as one suggestion.
          </p>

          <ul className="grid grid-cols-[minmax(0,1fr)] gap-3">
            {draft.sites.map((site, i) => {
              const town = site.pick?.label ?? ''
              const isDuplicate = site.pick !== null && duplicateTowns.has(siteKey(site.pick))
              return (
                <li key={i} className={SITE_CARD} data-wizard-site={i}>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="kicker">
                      {draft.sites.length === 1 ? 'Location' : `Location ${i + 1}`}
                    </span>
                    {draft.sites.length > 1 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        iconOnly
                        icon="x"
                        onClick={() => removeSite(i)}
                        aria-label={`Remove location ${i + 1}${town ? ` (${town})` : ''}`}
                      />
                    )}
                  </div>

                  <div className="site-loc-grid">
                    <div className="grid grid-cols-[minmax(0,1fr)] min-w-0 content-start gap-1.5 site-span">
                      <Field
                        label="Street"
                        hint="Building number and street, and the suite if there is one."
                      >
                        {(f) => (
                          <Input
                            value={site.address_line}
                            onChange={(e) => setSite(i, { address_line: e.target.value })}
                            placeholder={phoneWidth ? STREET_EXAMPLE.phone : STREET_EXAMPLE.desk}
                            maxLength={200}
                            {...f}
                          />
                        )}
                      </Field>
                    </div>
                    <div className="grid grid-cols-[minmax(0,1fr)] min-w-0 content-start gap-1.5 site-span">
                      {/* The town from the list; its county comes with it, read only. */}
                      <TownField
                        options={placeRows}
                        value={site.pick}
                        onChange={(pick) => {
                          setSite(i, { pick, location: pick?.location ?? '' })
                          setTownErrors((t) => { if (!(i in t)) return t; const n = { ...t }; delete n[i]; return n })
                        }}
                        error={townErrors[i]}
                      />
                      {isDuplicate && (
                        <p className="error-line">
                          Already listed above. Two locations in the same town under one
                          name can&rsquo;t be told apart.
                        </p>
                      )}
                    </div>
                    <div className="grid grid-cols-[minmax(0,1fr)] min-w-0 content-start gap-1.5 site-span">
                      <Field
                        label="Website"
                        htmlFor={`wizard-site-website-${i}`}
                        hint="Optional. This location’s own website, if it has one."
                        error={touchedSites.has(i) && siteWebsiteBad(i) ? BAD_WEB_ADDRESS : undefined}
                      >
                        {(f) => (
                          <Input
                            value={site.website}
                            onChange={(e) => {
                              setSite(i, { website: e.target.value })
                              setRefusedSites((r) => { if (!r.has(i)) return r; const n = new Set(r); n.delete(i); return n })
                            }}
                            onBlur={() => setTouchedSites((t) => (t.has(i) ? t : new Set(t).add(i)))}
                            placeholder={phoneWidth ? WEBSITE_EXAMPLE.phone : WEBSITE_EXAMPLE.desk}
                            inputMode="url"
                            maxLength={300}
                            aria-invalid={touchedSites.has(i) && siteWebsiteBad(i) ? true : undefined}
                            {...f}
                          />
                        )}
                      </Field>
                    </div>
                  </div>
                  {siteAlertRows(siteSimilar[i]).length > 0 && (
                    <div className="mt-3" aria-live="polite">
                      <SiteAlert rows={siteSimilar[i]} />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Button
              icon="plus"
              onClick={addSite}
              disabled={draft.sites.length >= MAX_SITES}
            >
              Add another location
            </Button>
            {sites.length > 1 && (
              <span className="hint numeric">
                {spellCount(sites.length)} offices will be added.
              </span>
            )}
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Phone">{(f) => <Input value={draft.phone} onChange={(e) => set('phone', e.target.value)} inputMode="tel" {...f} />}</Field>
            <Field label="Fax">{(f) => <Input value={draft.fax} onChange={(e) => set('fax', e.target.value)} inputMode="tel" {...f} />}</Field>
            <Field label="Booking delay" hint="For example: 4 months">
              {(f) => <Input value={draft.booking_delay} onChange={(e) => set('booking_delay', e.target.value)} {...f} />}
            </Field>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {ANSWERS.map(([k, label]) => (
              <Field key={k} label={label}>
                {(f) => (
                  <Select value={draft[k]} onChange={(e) => set(k, e.target.value as InsuranceStatus)} {...f}>
                    {YNU.map((v) => <option key={v} value={v}>{answerWord(k, v)}</option>)}
                  </Select>
                )}
              </Field>
            ))}
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
            <p className="label">Ages seen</p>
            <AgeRangeEditor
              ranges={draft.ages}
              onChange={(next) => set('ages', next)}
              /* A new office has nothing to clear: the action only empties
                 the list, and no flag is sent. */
              onClearAll={() => set('ages', [])}
              specialties={draft.specialties}
            />
          </div>
          <div>
            <Field label="Notes" hint="About the office: hours, quirks, who to ask for." htmlFor="wizard-notes">
              {(f) => (
                <Textarea
                  value={draft.notes}
                  onChange={(e) => { set('notes', e.target.value); setNotesRefusal(null) }}
                  rows={3}
                  {...f}
                />
              )}
            </Field>
            <SensitiveWarning text={draft.notes} refusal={notesRefusal} />
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
            Add only the plans you know about. Any plan you leave out shows
            <StatusPill intent="unknown" size="compact" className="mx-1.5">Not sure</StatusPill>
            rather than a guess.
          </p>

          {answeredPlans.length > 0 && (
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
              {answeredPlans.map((plan) => (
                <li key={plan} className={PLAN_ROW} data-wizard-plan={plan}>
                  <span className="min-w-0 flex-1 text-[length:var(--fs-15)] font-semibold text-[var(--ds-color-ink)] [overflow-wrap:anywhere]">{plan}</span>
                  <span className="flex flex-wrap shrink-0 items-center gap-1.5">
                    <Select
                      value={draft.insurance[plan]}
                      onChange={(e) => set('insurance', { ...draft.insurance, [plan]: e.target.value as InsuranceStatus })}
                      size="sm"
                      className="w-[9.5rem]"
                      aria-label={`${plan} answer`}
                    >
                      {YNU.map((v) => <option key={v} value={v}>{answerWord('insurance', v)}</option>)}
                    </Select>
                    <Button
                      variant="ghost"
                      size="sm"
                      iconOnly
                      icon="x"
                      onClick={() => {
                        const { [plan]: _drop, ...rest } = draft.insurance
                        set('insurance', rest)
                      }}
                      aria-label={`Remove ${plan}`}
                    />
                  </span>
                </li>
              ))}
            </ul>
          )}

          <PickField
            label={<span className="label" id="w-addplan">Add a plan</span>}
            hint={<span className="numeric">{answeredPlans.length} of {plans.length} plans answered.</span>}
          >
            <SearchSelect
              placeholder="Search plans…"
              options={plans.map((p) => p.name).filter((n) => !(n in draft.insurance))}
              value={[]}
              onChange={(v) => {
                const plan = v[0]
                if (plan) set('insurance', { ...draft.insurance, [plan]: 'accepted' })
              }}
              multiple={false}
              ariaLabelledBy="w-addplan"
            />
          </PickField>
        </div>
      )}

      {step === 5 && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
          {newValues.length > 0 && (
            <Alert intent="caution" title={newValues.length === 1 ? 'This adds a new name to the lists' : 'This adds new names to the lists'}>
              <p className="mb-2">
                A reviewer checks {newValues.length === 1 ? 'it' : 'them'} before the office is added, so a
                typo can be fixed rather than becoming a choice everyone sees.
              </p>
              <ul className="flex flex-wrap gap-1.5">
                {newValues.map((v) => (
                  <li key={`${v.kind}-${v.value}`} className="min-w-0 max-w-full">
                    <Chip>{NEW_KIND_LABEL[v.kind]}: {v.value}</Chip>
                  </li>
                ))}
              </ul>
            </Alert>
          )}

          {sites.length > 1 && (
            <Alert intent="info" title={`This adds ${sites.length} offices`}>
              One office per location, all named “{draft.provider_name.trim()}” and sharing
              everything below. A reviewer approves them together.
            </Alert>
          )}

          <dl className={`${REVIEW_CARD} m-0 grid grid-cols-1 gap-px sm:grid-cols-2`}>
            {([
              ['Office name', draft.provider_name],
              release1
                ? ['Specialties', namesLine(draft.specialties.map((name, i) => ({ name, main: i === 0 })))]
                : ['Specialty', draft.specialties[0] ?? ''],
              ['Tags', draft.subspecialty.join(', ')],
              ['Phone', draft.phone],
              ['Fax', draft.fax],
              ['Booking delay', draft.booking_delay],
            ] as const).map(([k, v]) => (
              <div key={k} className={REVIEW_CELL}>
                <dt className="text-[length:var(--fs-13)] font-semibold text-[var(--ds-color-muted)]">{k}</dt>
                {/* Blank reads in muted words, never a bare dash. */}
                <dd className="m-0 mt-0.5 text-[length:var(--fs-15)] font-semibold text-[var(--ds-color-ink)] [overflow-wrap:anywhere]">
                  {v || <NotRecorded words="Not given" />}
                </dd>
              </div>
            ))}
          </dl>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
            <p className={REVIEW_HEAD}>
              {sites.length === 1 ? 'Location' : `Locations (${sites.length})`}
            </p>
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-1 text-[length:var(--fs-15)]">
              {sites.map((s, i) => (
                <li key={`${siteKey(s.pick)}-${i}`} className="text-[var(--ds-color-ink)] [overflow-wrap:anywhere]">
                  {s.pick.label}
                  {s.pick.county && <span className="text-[var(--ds-color-muted)]">{` · ${s.pick.county}`}</span>}
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {ANSWERS.map(([k, label]) => (
              <StatusPill key={k} intent={statusIntentFor(draft[k])} size="compact">
                {label}: {answerWord(k, draft[k])}
              </StatusPill>
            ))}
          </div>

          {/* "Ages seen" in place of the Pediatric pill. */}
          <div className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
            <p className={REVIEW_HEAD}>Ages seen</p>
            <p className={`text-[length:var(--fs-15)] ${draft.ages.length ? 'text-[var(--ds-color-ink)]' : 'text-[var(--ds-color-muted)]'}`}>
              {draft.ages.length
                ? formatRanges(draft.ages.map((r) => [r.minAgeMonths, r.underAgeMonths] as const))
                : 'Ages not recorded'}
            </p>
          </div>

          {draft.notes && (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
              <p className={REVIEW_HEAD}>Notes</p>
              <p className="text-[length:var(--fs-15)] whitespace-break-spaces text-[var(--ds-color-ink)] [overflow-wrap:anywhere]">{draft.notes}</p>
            </div>
          )}

          <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
            <p className={`${REVIEW_HEAD} numeric`}>Insurance ({answeredPlans.length} answered)</p>
            {answeredPlans.length === 0 ? (
              <p className="hint">None answered. Every plan will show Not sure.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {answeredPlans.map((p) => (
                  <StatusPill key={p} intent={statusIntentFor(draft.insurance[p])} size="compact">
                    {p}: {answerWord('insurance', draft.insurance[p])}
                  </StatusPill>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </Drawer>
  )
}
