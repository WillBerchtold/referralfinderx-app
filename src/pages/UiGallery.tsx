import { Children, Fragment, isValidElement, startTransition, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { MemoryRouter, useInRouterContext } from 'react-router-dom'
import Panel from '../ui/Panel'
import Button from '../ui/Button'
import Input from '../ui/Input'
import Select from '../ui/Select'
import SearchSelect from '../ui/SearchSelect'
import Textarea from '../ui/Textarea'
import Field from '../ui/Field'
import Checkbox from '../ui/Checkbox'
import Switch from '../ui/Switch'
import ChoiceRow from '../ui/ChoiceRow'
import DayFields from '../ui/DayFields'
import AgeRangeEditor, { type AgeRangeRow } from '../ui/AgeRangeEditor'
import Dialog from '../ui/Dialog'
import Icon, { type IconName } from '../ui/Icon'
import Chip from '../ui/Chip'
import StatusPill from '../ui/StatusPill'
import { statusIntentFor } from '../ui/statusIntent'
import ListRows from '../ui/ListRows'
import VerificationStamp, { Seal, SealStamp } from '../ui/VerificationStamp'
import PersonName from '../ui/PersonName'
import Alert from '../ui/Alert'
import Skeleton from '../ui/Skeleton'
import EmptyState from '../ui/EmptyState'
import Tabs from '../ui/Tabs'
import Pagination from '../ui/Pagination'
import SegmentedControl from '../ui/SegmentedControl'
import Popover, { MenuItem, MenuRule } from '../ui/Popover'
import Drawer from '../ui/Drawer'
import Tooltip from '../ui/Tooltip'
import SensitiveWarning from '../ui/SensitiveWarning'
import { useToast } from '../ui/Toast'
import FaxLine from '../ui/FaxLine'
import { useMediaQuery } from '../lib/useMediaQuery'
import { Table, THead, TBody, TR, TH, TD, SortableTH } from '../ui/Table'
import RfxMark from '../ui/RfxMark'
import { HowDoILinks, type HowDoIAid } from '../components/HowDoI'
import FiltersSection from '../components/FiltersSection'
import { type FilterClause, type SentenceField } from '../components/FilterChips'
import AgePicker from './search/AgePicker'
import Glyph from './search/glyphs'
import { BAND_RANGE, parsePatientAge, type AgeQuery, type AgeUnit } from './search/age'
import { AGE_BAND_LABEL } from '../lib/savedFilters'
import { ENGINE_VERIFIER } from '../lib/history'
import CommandPalette from '../components/CommandPalette'
import { NAV, NAV_GROUPS, NAV_GROUP_LABEL, TICKETS_ROUTE } from '../components/navEntries'
import type { AgeBand, Office } from '../lib/types'
import { APP_NAME } from '../lib/appName'

/**
 * Dev-only component gallery, mounted at /ui-check (no session) and at /ui
 * inside the shell, behind import.meta.env.DEV. Every part of the app in its
 * states, and the seals, in the page's theme, either theme, or both side by side -- so a part can be checked
 * without hunting for a page that happens to use it. It shows the real
 * components and nothing else: no second visual language lives here. Fixture
 * data only.
 *
 * Hover, press and the focus light are live: use the pointer and Tab. They are
 * the components' own behaviors, so they are not painted as fixed states.
 */

const ROWS = [
  { id: 1, name: 'Alvarez, R.', specialty: 'Cardiology', town: 'Madison', children: 'accepted' },
  { id: 2, name: 'Chen, M.', specialty: 'Cardiology', town: 'Eau Claire', children: 'accepted' },
  { id: 3, name: 'Duffy, K.', specialty: 'Endocrinology', town: 'Madison', children: 'unknown' },
  { id: 4, name: 'Okonkwo, A.', specialty: 'Neurology', town: 'La Crosse', children: 'declined' },
  // The worst case: a name that fills a line, a specialty list and a town that do too.
  {
    id: 5,
    name: 'Southwyn Valley Cardiovascular and Thoracic Surgery Associates',
    specialty: 'Cardiology, Interventional Cardiology, Cardiac Electrophysiology',
    town: 'Twin Lakes',
    children: 'pending',
  },
]

/** What an office says about children, in the words a person reads (never the internal status). */
const CHILDREN_WORD: Record<string, string> = {
  accepted: 'Yes',
  declined: 'No',
  unknown: 'Not sure',
  pending: 'Not confirmed',
}

type ThemeChoice = 'page' | 'dark' | 'light' | 'both'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2">
      <span className="lbl w-full shrink-0 sm:w-40">{label}</span>
      {/* The controls wrap inside their own column, so a second line starts
          under the first control, never back under the label. */}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}

/**
 * Mounts a section's panels one frame at a time: a
 * tab switch paints the first panel in the click's wake and adds the rest on
 * the frames after, so no single frame has to lay out the whole section. Each
 * step is a transition, so React renders it in slices too.
 */
function Staged({ children }: { children: ReactNode }) {
  const only = Children.count(children) === 1 && isValidElement(children) && children.type === Fragment
  const items = Children.toArray(only ? (children.props as { children?: ReactNode }).children : children)
  const [shown, setShown] = useState(1)
  useEffect(() => {
    if (shown >= items.length) return
    const id = requestAnimationFrame(() => startTransition(() => setShown((n) => n + 1)))
    return () => cancelAnimationFrame(id)
  }, [shown, items.length])
  return <>{items.slice(0, shown)}</>
}

/**
 * Draws its children in the chosen theme: the page's own, one of the two in a
 * `data-theme-scope` subtree, or both side by side (stacked on a phone).
 * Overlays that portal to <body> -- a picker's list, the drawer, a notice --
 * wear the page's theme whatever this is set to.
 */
function Themed({ choice, children }: { choice: ThemeChoice; children: () => ReactNode }) {
  /* A scoped preview paints its own theme's page ground (the
     `sheet` token) behind the panels. 'This page' is the page itself: no box of its
     own, so there is no card-in-card edge. */
  const frame = 'min-w-0 rounded-[var(--ds-radius-l)] bg-[var(--ds-color-sheet)] p-4 text-[var(--ds-color-ink)] space-y-4'
  const body = () => <Staged>{children()}</Staged>
  if (choice === 'both') {
    return (
      <div className="grid gap-4 xl:grid-cols-2">
        <div data-theme-scope="dark" className={frame} data-gallery-theme="dark">{body()}</div>
        <div data-theme-scope="light" className={frame} data-gallery-theme="light">{body()}</div>
      </div>
    )
  }
  if (choice === 'page') return <div className="min-w-0 space-y-4">{body()}</div>
  return <div data-theme-scope={choice} className={frame} data-gallery-theme={choice}>{body()}</div>
}

const GALLERY_IS = { value: 'is', label: 'is', multiple: false }
const GALLERY_ANY_OF = { value: 'any of', label: 'any of', multiple: true }

/**
 * The Filters tab: the same FiltersSection the Search page wires up, driven by
 * local state so it can be clicked through with no backend and no router.
 */
function FiltersSectionTab() {
  const [specialty, setSpecialty] = useState<string[]>([])
  const [subspecialty, setSubspecialty] = useState<string[]>([])
  const [insurance, setInsurance] = useState<string[]>([])
  const [location, setLocation] = useState<string[]>([])
  const [ageText, setAgeText] = useState('')
  const [ageUnit, setAgeUnit] = useState<AgeUnit>('years')
  const [ageBand, setAgeBand] = useState<AgeBand | null>(null)
  const [children, setChildren] = useState(false)

  // The same five segments as Search, so the bar's three layouts and each
  // segment's corners show here as they do there.
  const fields: SentenceField[] = [
    { key: 'specialty', label: 'Specialty', icon: <Glyph name="practice" />, operators: [GALLERY_IS], options: ['Cardiology', 'Endocrinology', 'Neurology'], placeholder: 'Type a specialty', hint: 'Pick one', values: specialty, onChange: setSpecialty },
    { key: 'subspecialty', label: 'Subspecialty', icon: <Glyph name="tag" />, operators: [GALLERY_ANY_OF], options: ['Echocardiogram', 'Heart failure', 'Sleep study'], placeholder: 'Type a subspecialty, test or condition', any: 'Any', values: subspecialty, onChange: setSubspecialty },
    { key: 'insurance', label: 'Insurance', icon: <Glyph name="id" />, operators: [GALLERY_ANY_OF], options: ['Ashcombe Health', 'Tarnwell Health', 'Medicare'], placeholder: 'Type a plan', hint: 'Pick one or more', values: insurance, onChange: setInsurance },
    { key: 'location', label: 'Town or county', icon: <Glyph name="pin" />, operators: [GALLERY_ANY_OF], options: ['Madison', 'Eau Claire', 'La Crosse'], placeholder: 'Type a town or county', any: 'Anywhere', values: location, onChange: setLocation },
  ]

  const typed = parsePatientAge(ageText, ageUnit)
  const ageQuery: AgeQuery | null = ageBand
    ? { ...BAND_RANGE[ageBand], label: AGE_BAND_LABEL[ageBand] }
    : typed && !('refusal' in typed) ? typed : null
  const clearAge = () => { setAgeText(''); setAgeBand(null) }

  const clauses: FilterClause[] = []
  if (specialty.length) {
    clauses.push({ key: 'specialty', field: 'Specialty', operator: 'is', values: specialty, builderField: 'specialty', onRemove: () => setSpecialty([]) })
  }
  if (subspecialty.length) {
    clauses.push({ key: 'subspecialty', field: 'Subspecialty', operator: 'all of', values: subspecialty, onRemove: () => setSubspecialty([]) })
  }
  if (insurance.length) {
    clauses.push({ key: 'insurance', field: 'Insurance', operator: insurance.length > 1 ? 'any of' : 'is', values: insurance, builderField: 'insurance', onRemove: () => setInsurance([]) })
  }
  if (location.length) {
    clauses.push({ key: 'location', field: 'Town', operator: location.length > 1 ? 'any of' : 'is', values: location, builderField: 'location', onRemove: () => setLocation([]) })
  }
  if (ageQuery || ageText.trim()) clauses.push({ key: 'age', field: 'Patient’s age', onRemove: clearAge })
  if (children) clauses.push({ key: 'children', field: 'Sees children', onRemove: () => setChildren(false) })

  return (
    <FiltersSection
      fields={fields}
      extra={
        <AgePicker
          ageText={ageText}
          ageUnit={ageUnit}
          ageBand={ageBand}
          ageQuery={ageQuery}
          refusal={typed && 'refusal' in typed ? typed.refusal : ''}
          onType={(v) => { setAgeText(v); if (v.trim()) setAgeBand(null) }}
          onUnit={setAgeUnit}
          onBand={(b) => { setAgeBand((cur) => (cur === b ? null : b)); setAgeText('') }}
          onClear={clearAge}
        />
      }
      clauses={clauses}
      onClearAll={() => { setSpecialty([]); setSubspecialty([]); setInsurance([]); setLocation([]); clearAge(); setChildren(false) }}
      toggles={
        <Chip selected={children} onClick={() => setChildren((c) => !c)}>
          Sees children
        </Chip>
      }
    />
  )
}

/** Four offices built from ROWS' own shape -- only the fields CommandPalette
 *  reads are real; the rest are cast away, since nothing here looks at them. */
const GALLERY_OFFICES: Office[] = ROWS.map((r) => ({
  id: r.id,
  provider_name: r.name,
  specialty: r.specialty,
  location: r.town,
}) as unknown as Office)

function gallerySearch(query: string): Promise<Office[]> {
  const q = query.trim().toLowerCase()
  return Promise.resolve(q ? GALLERY_OFFICES.filter((o) => o.provider_name.toLowerCase().includes(q)) : [])
}

/**
 * The "Command palette" tab: the real CommandPalette, with a MemoryRouter and
 * an injected lookup standing in for real destinations and a real search.
 */
function PaletteTab() {
  const [open, setOpen] = useState(false)
  return (
    <div className="space-y-3">
      <p className="hint">⌘K / Ctrl K opens it anywhere in the app.</p>
      <Button onClick={() => setOpen(true)}>Open palette</Button>
      <MemoryRouter>
        <CommandPalette
          open={open}
          onClose={() => setOpen(false)}
          destinations={NAV}
          searchProviders={gallerySearch}
        />
      </MemoryRouter>
    </div>
  )
}

/**
 * The "How do I…?" link in both its forms. Fixture aids
 * (ids the bundle does not carry), one of them at a worst-case title length,
 * so the list's wrapping is checked here at every width. Drawn through
 * `HowDoILinks`, the form the screens use after the account, level and tour
 * checks, because the gallery has no signed-in account. Its own router when
 * the gallery is mounted outside one (/ui-check).
 */
const HOW_DO_I_ONE: HowDoIAid[] = [
  { id: 'fixture-one', title: 'Fixture aid: finding an office', to: '/docs/fixture-one' },
]
const HOW_DO_I_SEVERAL: HowDoIAid[] = [
  { id: 'fixture-a', title: 'Fixture aid: finding an office', to: '/docs/fixture-a' },
  {
    id: 'fixture-b',
    title: 'Fixture aid: choosing which columns show beside every office in the results, and saving the choice',
    to: '/docs/fixture-b',
  },
  { id: 'fixture-c', title: 'Fixture aid: exporting results', to: '/docs/fixture-c' },
]

function HowDoIGallery() {
  const rows = (
    <>
      <Row label="One aid">
        <span data-gallery="how-do-i-one"><HowDoILinks aids={HOW_DO_I_ONE} /></span>
      </Row>
      <Row label="Several aids">
        <span data-gallery="how-do-i-several"><HowDoILinks aids={HOW_DO_I_SEVERAL} /></span>
      </Row>
      <Row label="Several, near the right edge">
        <span className="ml-auto" data-gallery="how-do-i-end"><HowDoILinks aids={HOW_DO_I_SEVERAL} align="end" /></span>
      </Row>
    </>
  )
  return useInRouterContext() ? rows : <MemoryRouter>{rows}</MemoryRouter>
}

/**
 * One state of a part, named above it. States sit side by side in a grid that
 * wraps, so a phone gets one column and a desk gets as many as fit.
 */
function State({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <p className="lbl">{label}</p>
      {children}
    </div>
  )
}

function States({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] gap-x-4 gap-y-5">{children}</div>
}

/** What the part is for, in one line under it (the rule line). */
function Rule({ children }: { children: ReactNode }) {
  return <p className="hint mt-4 max-w-[62ch]">{children}</p>
}

/** The five tag kinds, each with its own shape, colour and shade. */
const TAG_KINDS = [
  ['k-sub', 'Electrophysiology'],
  ['k-proc', 'Cardiac catheterization'],
  ['k-cond', 'Heart failure'],
  ['k-test', 'Echocardiogram'],
  ['k-serv', 'Telehealth visits'],
] as const

const SPECIALTIES = ['Cardiology', 'Endocrinology', 'Neurology']

const PLAN_OPTIONS = [
  { value: 'Ashcombe Health', count: 41, aliases: ['aet'] },
  { value: 'BlueCross BlueShield', count: 58, aliases: ['BHP'] },
  { value: 'Corvale Health', count: 33 },
  { value: 'Halvern Health', count: 27 },
  { value: 'Medicare', count: 61 },
  { value: 'Northfield', count: 37, aliases: ['NFHP'] },
  { value: 'Tarnwell Health', count: 44, aliases: ['THP'] },
  { value: 'Upland Crest Health', count: 49, aliases: ['UHC'] },
]

// ---------------------------------------------------------------- Controls

/**
 * Every state of one kind of button side by side (Default, Hover, Focus,
 * Pressed, Disabled, Busy). Hover, focus and pressed are drawn with the
 * `.is-hover`, `.is-focus` and `.is-pressed`
 * classes (src/styles/controls.css), so a still picture shows what the
 * pointer, Tab and a press do; the live behavior is the same rule.
 */
const BUTTON_STATES = [
  ['Default', ''],
  ['Hover', 'is-hover'],
  ['Focus', 'is-focus'],
  ['Pressed', 'is-pressed'],
] as const

function ButtonStates({ label, variant, text, icon }: { label: string; variant: 'primary' | 'secondary' | 'text' | 'quiet' | 'danger'; text: string; icon?: IconName }) {
  return (
    <Row label={label}>
      <div className="grid min-w-0 flex-1 grid-cols-[repeat(auto-fill,minmax(min(100%,8rem),1fr))] gap-x-4 gap-y-3" data-gallery={`button-states-${variant}`}>
        {BUTTON_STATES.map(([name, cls]) => (
          <State key={name} label={name}>
            <Button variant={variant} icon={icon} className={cls} tabIndex={-1}>{text}</Button>
          </State>
        ))}
        <State label="Disabled">
          <Button variant={variant} icon={icon} disabled>{text}</Button>
        </State>
        <State label="Busy">
          <Button variant={variant} icon={icon} loading busyLabel="Saving…">{text}</Button>
        </State>
      </div>
    </Row>
  )
}

function ButtonsPanel() {
  return (
    <Panel title="Buttons" meta="five kinds, three sizes" icon="plus">
      <Row label="Primary">
        <Button variant="primary" size="sm">Small</Button>
        <Button variant="primary">Copy fax</Button>
        <Button variant="primary" size="lg">Large</Button>
        <Button variant="primary" icon="check">Mark verified</Button>
        <Button variant="primary" loading busyLabel="Saving…">Save changes</Button>
        <Button variant="primary" disabled>Review changes</Button>
        <span className="hint">Choose an answer first.</span>
      </Row>
      <Row label="Secondary">
        <Button size="sm">Small</Button>
        <Button>Export</Button>
        <Button size="lg">Large</Button>
        <Button icon="download">Download</Button>
        <Button loading busyLabel="Sending…">Send</Button>
        <Button disabled>Disabled</Button>
      </Row>
      <Row label="Text">
        <Button variant="text">Undo</Button>
        <Button variant="text">Clear all</Button>
        <Button variant="text" iconEnd="chevron-right">Group details</Button>
        <Button variant="text" disabled>Disabled</Button>
      </Row>
      <Row label="Quiet">
        <Button variant="quiet">Cancel</Button>
        <Button variant="quiet" icon="refresh">Try again</Button>
        <Button variant="quiet" icon="flag">Report a problem</Button>
        <Button variant="quiet" disabled>Disabled</Button>
      </Row>
      <Row label="Danger">
        <Button variant="danger" icon="trash">Remove</Button>
        <Button variant="danger-solid">Remove for good</Button>
        <Button variant="danger" disabled>Disabled</Button>
      </Row>
      <ButtonStates label="Primary states" variant="primary" text="Copy fax" icon="copy" />
      <ButtonStates label="Secondary states" variant="secondary" text="Export" />
      <ButtonStates label="Text states" variant="text" text="Undo" />
      <ButtonStates label="Quiet states" variant="quiet" text="Cancel" />
      <ButtonStates label="Danger states" variant="danger" text="Remove" icon="trash" />
      <Row label="Icon states">
        <div className="grid min-w-0 flex-1 grid-cols-[repeat(auto-fill,minmax(min(100%,8rem),1fr))] gap-x-4 gap-y-3" data-gallery="button-states-icon">
          {BUTTON_STATES.map(([name, cls]) => (
            <State key={name} label={name}>
              <Button iconOnly variant="quiet" icon="x" className={cls} aria-label={`Close, ${name.toLowerCase()}`} tabIndex={-1} />
            </State>
          ))}
          <State label="Boxed">
            <Button iconOnly icon="x" aria-label="Close, boxed" />
          </State>
          <State label="Disabled">
            <Button iconOnly icon="x" disabled aria-label="Close, disabled" />
          </State>
        </div>
      </Row>
      <Row label="Icon">
        <Button iconOnly icon="more-horizontal" aria-label="More actions" />
        <Button iconOnly size="sm" icon="copy" aria-label="Copy" />
        <Button iconOnly variant="quiet" icon="x" aria-label="Close" />
        <Button iconOnly variant="primary" icon="plus" aria-label="Add" />
        <Button iconOnly disabled icon="x" aria-label="Close, not available" />
        <span className="relative inline-block size-10">
          <Button iconOnly variant="quiet" icon="bell" aria-label="Notifications, 4 new" />
          <span className="badge" aria-hidden="true">4</span>
        </span>
      </Row>
      <Row label="On a phone">
        <div className="grid w-full max-w-xs gap-2">
          <Button variant="primary" size="lg" className="btn-block" icon="copy">Copy fax</Button>
          <Button size="lg" className="btn-block" icon="phone">Call</Button>
        </div>
      </Row>
      <Rule>
        One primary per view, for the one obvious action. Secondary for the rest, text for “Undo” and “Clear all”.
        Danger is an outline in the declined ink, never a red block. Busy says what it is doing and keeps its width.
        A disabled button has its reason beside it. The state rows draw hover, focus and pressed; the buttons above them take the live ones: point at one, or press Tab.
      </Rule>
    </Panel>
  )
}

function FieldsPanel() {
  const [note, setNote] = useState('')
  const [fax, setFax] = useState('920-555-0134')
  return (
    <Panel title="Text fields" meta="a box per question" icon="pencil">
      <States>
        <State label="Empty">
          <Field label="Office or doctor">
            {(f) => <Input placeholder="Type a name" icon="search" {...f} />}
          </Field>
        </State>
        <State label="Filled">
          <Field label="Phone">
            {(f) => <Input defaultValue="262-555-0120" inputMode="tel" className="num" {...f} />}
          </Field>
        </State>
        <State label="Required, with a hint">
          <Field label="Specialty" required hint="Pick one.">
            {(f) => (
              <Select tick defaultValue="Cardiology" {...f}>
                {SPECIALTIES.map((x) => <option key={x}>{x}</option>)}
              </Select>
            )}
          </Field>
        </State>
        <State label="Changed (edit it)">
          <Field label="Fax" changed={fax !== '920-555-0133'} was="Was 920-555-0133">
            {(f) => <Input value={fax} onChange={(e) => setFax(e.target.value)} inputMode="tel" className="num" {...f} />}
          </Field>
        </State>
        <State label="Error">
          <Field label="Fax" error="A fax has 10 digits. This one has 8.">
            {(f) => <Input invalid defaultValue="262-555-02" inputMode="numeric" className="num" {...f} />}
          </Field>
        </State>
        <State label="Disabled">
          <Field label="Added by" hint="Set when the office was added.">
            {(f) => <Input disabled defaultValue="Data hygiene engine" {...f} />}
          </Field>
        </State>
        <State label="Small">
          <Field label="Ticket number">
            {(f) => <Input size="sm" placeholder="T-1042" {...f} />}
          </Field>
        </State>
        <State label="Small select">
          <Field label="Sort">
            {(f) => (
              <Select size="sm" {...f}>
                <option>Newest first</option>
                <option>Oldest first</option>
              </Select>
            )}
          </Field>
        </State>
        <State label="Disabled select">
          <Field label="Town">
            {(f) => (
              <Select disabled {...f}>
                <option>Madison</option>
              </Select>
            )}
          </Field>
        </State>
      </States>
      <div className="mt-5">
        <Field label="Note" hint="Seen by everyone who can open this office.">
          {(f) => <Textarea placeholder="Add a note…" value={note} onChange={(e) => setNote(e.target.value)} {...f} />}
        </Field>
        <SensitiveWarning text={note} />
      </div>
      <Rule>
        The label stays visible, inside the box; a placeholder is never the label. Errors say what is wrong and how to
        fix it, in plain words, under the box. Focus is live: click in, or press Tab, and the box takes the green edge
        and a soft ring.
      </Rule>
    </Panel>
  )
}

function SelectPanel() {
  const [plans, setPlans] = useState<string[]>(['Ashcombe Health', 'Tarnwell Health'])
  const [one, setOne] = useState<string[]>(['Cardiology'])
  const [bare, setBare] = useState<string[]>([])
  return (
    <Panel title="Select and multi-pick" meta="lists open below, solid" icon="layout-rows">
      <States>
        <State label="Select">
          <Field label="New patients">
            {(f) => (
              <Select tick defaultValue="Taking" {...f}>
                <option>Taking</option>
                <option>Not taking</option>
                <option>Not sure</option>
              </Select>
            )}
          </Field>
        </State>
        <State label="Select, nothing chosen">
          <Field label="Town or county">
            {(f) => (
              <Select tick defaultValue="" {...f}>
                <option value="">Anywhere</option>
                <option>Waukesha County</option>
                <option>Racine County</option>
              </Select>
            )}
          </Field>
        </State>
        <State label="Select, with a problem">
          <Field label="Insurance answer" error="Choose one.">
            {(f) => (
              <Select invalid defaultValue="" {...f}>
                <option value="">Choose</option>
                <option>Accepted</option>
                <option>Not accepted</option>
              </Select>
            )}
          </Field>
        </State>
        <State label="Search list, one pick, with counts">
          <Field label="Specialty">
            <SearchSelect
              ariaLabel="Specialty"
              multiple={false}
              options={SPECIALTIES.map((value, i) => ({ value, count: 120 - i * 31 }))}
              value={one}
              onChange={setOne}
              placeholder="Search specialties…"
            />
          </Field>
        </State>
        <State label="Several picks, short forms find them">
          <Field label="Insurance" hint="Type BHP, NFP or UHC.">
            <SearchSelect
              ariaLabel="Insurance"
              multiple
              options={PLAN_OPTIONS}
              value={plans}
              onChange={setPlans}
              placeholder="Search plans…"
            />
          </Field>
        </State>
        <State label="Counts hidden (a filter is on)">
          <Field label="Subspecialty">
            <SearchSelect
              ariaLabel="Subspecialty"
              multiple
              showCounts={false}
              options={['Echocardiogram', 'Heart failure', 'Sleep study'].map((value) => ({ value, count: 9 }))}
              value={bare}
              onChange={setBare}
              placeholder="Search…"
            />
          </Field>
        </State>
        <State label="Disabled">
          <Field label="Insurance">
            <SearchSelect ariaLabel="Insurance, not available" options={PLAN_OPTIONS} value={[]} onChange={() => {}} placeholder="Search plans…" disabled />
          </Field>
        </State>
      </States>
      <Rule>
        Lists open below the box, solid, and fit the screen. The counts are what picking returns. Typed short forms find
        the right plan and are never shown. Choosing several finds offices that take any of them.
      </Rule>
    </Panel>
  )
}

function ChoicesPanel() {
  const [checked, setChecked] = useState(true)
  const [view, setView] = useState<'group' | 'office' | null>('group')
  const [howDoI, setHowDoI] = useState(true)
  const [compact, setCompact] = useState(false)
  const [boxedPick, setBoxedPick] = useState<'team' | 'me' | null>('team')
  return (
    <Panel title="Checkbox, radio, switch" meta="ticks, dots and words" icon="check">
      <States>
        <State label="Checkbox">
          <div className="grid gap-2">
            <Checkbox checked={false} onChange={() => {}} label="Spanish spoken" />
            <Checkbox checked={checked} onChange={(e) => setChecked(e.target.checked)} label="Taking new patients" />
            <Checkbox indeterminate readOnly label="Some offices" />
            <Checkbox disabled label="Include closed offices" />
          </div>
        </State>
        <State label="Radio">
          <ChoiceRow
            legend="Show results"
            hideLegend
            value={view}
            onChange={setView}
            options={[
              { value: 'group', label: 'By group' },
              { value: 'office', label: 'Every office' },
            ]}
          />
          <ChoiceRow
            legend="Show results on a map"
            hideLegend
            disabled
            value={null}
            onChange={() => {}}
            options={[{ value: 'map', label: 'On a map (not yet)' }]}
          />
        </State>
        <State label="Radio, boxed row (only where asked)">
          <ChoiceRow
            boxed
            legend="Send it to"
            hideLegend
            value={boxedPick}
            onChange={setBoxedPick}
            options={[
              { value: 'team', label: 'The team', hint: 'Whoever is on the desk picks it up.' },
              { value: 'me', label: 'Just me' },
            ]}
          />
        </State>
        <State label="Switch">
          <div className="grid gap-2">
            <Switch label="“How do I…?” links" checked={howDoI} onChange={setHowDoI} />
            <Switch label="Compact rows" checked={compact} onChange={setCompact} />
            <Switch label="Email me each change" checked={false} onChange={() => {}} disabled />
          </div>
        </State>
      </States>
      <Rule>
        A checkbox ticks green; it never fills. A switch is square, with its word beside it (On, Off). A radio is a plain
        dot and its word; the boxed row is for a caller that asks for it. A switch acts at once; a checkbox waits for
        the form. A radio with a hint says what each answer does.
      </Rule>
    </Panel>
  )
}

function DatePanel() {
  const id = useId()
  const [day, setDay] = useState('2026-10-14')
  return (
    <Panel title="Date" meta="day, month, year" icon="calendar">
      <div className="grid gap-5 sm:grid-cols-2">
        <State label="Empty">
          <p id={`${id}-a`} className="label mb-2">Date you checked with the office</p>
          <DayFields value="" max="2026-10-14" labelledBy={`${id}-a`} onChange={() => {}} />
        </State>
        <State label="Chosen">
          <p id={`${id}-b`} className="label mb-2">Date you checked with the office</p>
          <DayFields
            value="2026-10-14"
            max="2026-10-14"
            labelledBy={`${id}-b`}
            onChange={(v) => setDay(v)}
            echo={<>Reads as <b>{day ? '14 Oct 2026' : 'no day'}</b> everywhere.</>}
          />
        </State>
      </div>
      <Rule>Day first, always: 14 Oct 2026. Never 10/14/2026, and never a month written as a number.</Rule>
    </Panel>
  )
}

function AgesPanel() {
  const [ranges, setRanges] = useState<AgeRangeRow[]>([{ minAgeMonths: 216, underAgeMonths: null }])
  return (
    <Panel title="Ages seen" meta="the age range editor" icon="users">
      <AgeRangeEditor ranges={ranges} onChange={setRanges} onClearAll={() => setRanges([])} specialty="Cardiology" />
    </Panel>
  )
}

function ChipsPanel({ chips, setChips }: { chips: string[]; setChips: (f: (p: string[]) => string[]) => void }) {
  const { toast } = useToast()
  const [seg, setSeg] = useState('group')
  const [view, setView] = useState('cards')
  return (
    <Panel title="Chips and segmented control" icon="sliders">
      <Row label="Chips">
        {chips.map((c) => (
          <Chip key={c} label={c} onRemove={() => setChips((p) => p.filter((x) => x !== c))}>{c}</Chip>
        ))}
        <Chip selected>Chosen</Chip>
        <Chip size="sm">Small</Chip>
        <Chip onClick={() => toast({ intent: 'info', title: 'Chip opened.' })}>Opens on click</Chip>
      </Row>
      <Row label="Segmented">
        <SegmentedControl
          ariaLabel="Show results as"
          value={seg}
          onChange={setSeg}
          options={[
            { value: 'group', label: 'By group' },
            { value: 'office', label: 'Every office' },
          ]}
        />
        <SegmentedControl
          ariaLabel="View"
          value={view}
          onChange={setView}
          options={[
            { value: 'list', label: 'List' },
            { value: 'cards', label: 'Cards' },
          ]}
        />
        <SegmentedControl
          ariaLabel="Period"
          size="sm"
          value="30"
          onChange={() => {}}
          options={[
            { value: '7', label: '7 days' },
            { value: '30', label: '30 days' },
            { value: '90', label: '90 days' },
          ]}
        />
      </Row>
      <Rule>Two to four choices that change the view, not the data. The chosen one is ink on the page ground, and bold.</Rule>
    </Panel>
  )
}

/**
 * The drawers: the plain one (the stacking check ui-check.mjs drives), the
 * office record (a card beside the list, not modal) and Suggest a change.
 */
function DrawersPanel() {
  const { toast } = useToast()
  const [open, setOpen] = useState<null | 'plain' | 'record' | 'suggest'>(null)
  const [drawerPopOpen, setDrawerPopOpen] = useState(false)
  const [popOpen, setPopOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [press, setPress] = useState(0)
  const [verified, setVerified] = useState(false)
  const [faxNew, setFaxNew] = useState('920-555-0134')
  const [booking, setBooking] = useState('About 2 weeks')
  const changes = (faxNew !== '920-555-0133' ? 1 : 0) + (booking !== 'About 2 weeks' ? 1 : 0)
  const close = () => setOpen(null)

  return (
    <>
      <Panel title="Menu, pop-over and drawers" icon="layout-rows">
        <Row label="Open one">
          <Popover
            open={popOpen}
            onClose={() => setPopOpen(false)}
            ariaLabel="Save these filters"
            className="w-[min(20rem,calc(100vw-2rem))]"
            trigger={<Button onClick={() => setPopOpen((o) => !o)} data-gallery="popover">Pop-over</Button>}
          >
            <div className="grid gap-2 px-4 py-1">
              <p className="label">Name these filters</p>
              <Input size="sm" placeholder="Cardiology, Ashcombe Health" aria-label="Filter name" />
              <Button variant="primary" size="sm" onClick={() => setPopOpen(false)}>Save</Button>
            </div>
          </Popover>
          <Popover
            open={menuOpen}
            onClose={() => setMenuOpen(false)}
            ariaLabel="Office actions"
            heading="This office"
            className="w-[min(var(--ds-size-popover),calc(100vw-2rem))]"
            trigger={<Button icon="more-horizontal" onClick={() => setMenuOpen((o) => !o)} data-gallery="menu">Menu</Button>}
          >
            <MenuItem icon="copy" onClick={() => setMenuOpen(false)}>Copy summary</MenuItem>
            <MenuItem icon="pencil" onClick={() => setMenuOpen(false)}>Suggest a change</MenuItem>
            <MenuItem icon="download" count={12} onClick={() => setMenuOpen(false)}>Export this office</MenuItem>
            <MenuRule />
            <MenuItem icon="flag" destructive onClick={() => setMenuOpen(false)}>Report it closed</MenuItem>
          </Popover>
          <Button onClick={() => setOpen('plain')} data-gallery="drawer">Open drawer</Button>
          <Button onClick={() => setOpen('record')} data-gallery="record">Drawer with a record</Button>
          <Button onClick={() => setOpen('suggest')} data-gallery="suggest">Suggest a change</Button>
        </Row>
        <Rule>
          A menu or pop-over is solid with the green rule on top; items glide 3 px under the pointer. A drawer is the
          page on a phone. Drawer with a record shows the drawer, its seal foot and the Mark verified press only: the
          standard’s office record panel (the 38 px fax with Copy fax, the phone, the facts form and the insurance
          ledger) has no component yet and waits for the lists stage. Suggest a change edits a copy.
        </Rule>
      </Panel>

      <Drawer
        open={open === 'plain'}
        onClose={close}
        title="Chen, M."
        subtitle="Cardiology · Eau Claire"
        badge={<StatusPill intent="accepted" size="record">Checked</StatusPill>}
        footer={
          <>
            <Button variant="ghost" onClick={close}>Cancel</Button>
            <Button variant="primary">Send an update</Button>
          </>
        }
      >
        <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
          Tab stays inside the drawer, Escape closes it, and focus goes back to the button that opened it.
        </p>
        {/* Stacking check. Both of these portal to <body>, so they have to sit
            above the drawer (z-50) or the control looks empty. Open each and confirm the card draws
            over this panel, not behind it. */}
        <div className="mt-4 space-y-3">
          <Field label="Insurance answer" hint="The list opens over the drawer, not behind it.">
            {(f) => (
              <Select {...f}>
                <option>Accepted</option>
                <option>Not accepted</option>
                <option>Not known</option>
              </Select>
            )}
          </Field>
          <Popover
            open={drawerPopOpen}
            onClose={() => setDrawerPopOpen(false)}
            portal
            ariaLabel="More actions"
            className="w-[min(20rem,calc(100vw-2rem))]"
            trigger={
              <Button size="sm" icon="more-horizontal" onClick={() => setDrawerPopOpen((o) => !o)}>
                More
              </Button>
            }
          >
            <div className="grid gap-2 px-4 py-1">
              <p className="label">A card opened inside the drawer</p>
              <Input size="sm" placeholder="Reachable, and drawn over the drawer" aria-label="Portal check" />
            </div>
          </Popover>
        </div>
      </Drawer>

      <Drawer
        open={open === 'record'}
        onClose={close}
        modal={false}
        title="Brindlecove Cardiology Associates"
        subtitle="Cardiology, Interventional Cardiology · Waukesha"
        badge={<StatusPill intent="accepted" size="record">Taking new patients</StatusPill>}
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <VerificationStamp
              key={press}
              pressed={press > 0}
              variant="long"
              verifiedAt={verified ? '2026-10-14T13:07:00Z' : '2026-10-02T09:00:00Z'}
              verifiedBy={verified ? 'Lena Hartlowe' : ENGINE_VERIFIER}
            />
            <Button
              variant="primary"
              icon="check"
              onClick={() => {
                setVerified(true)
                setPress((n) => n + 1)
                toast({ intent: 'positive', title: 'Marked verified. Thanks, Lena.' })
              }}
            >
              Mark verified
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Fax">{(f) => <Input readOnly defaultValue="920-555-0133" className="num" {...f} />}</Field>
            <Field label="Phone">{(f) => <Input readOnly defaultValue="262-555-0120" className="num" {...f} />}</Field>
          </div>
          <div className="tags">
            {TAG_KINDS.slice(0, 3).map(([k, label]) => (
              <span key={k} className={`tag ${k}`}><span className="shape" aria-hidden="true" /><span className="t">{label}</span></span>
            ))}
          </div>
          <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
            Press Mark verified: the seal presses once, the tick is the team’s, and the foot says who and when.
          </p>
        </div>
      </Drawer>

      <Drawer
        open={open === 'suggest'}
        onClose={close}
        title="Suggest a change"
        subtitle="Brindlecove Cardiology Associates · You edit a copy"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <span className="num text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
              {changes === 0 ? 'No changes yet' : `${changes} ${changes === 1 ? 'change' : 'changes'}`}
            </span>
            <span className="flex flex-wrap items-center gap-2">
              <Button variant="quiet" onClick={close}>Cancel</Button>
              <Button variant="primary" disabled={changes === 0} onClick={close}>Review changes</Button>
            </span>
          </div>
        }
      >
        <p className="mb-4 text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">Change only what is different.</p>
        <div className="grid gap-4">
          <Field label="Fax" changed={faxNew !== '920-555-0133'} was="Was 920-555-0133">
            {(f) => <Input value={faxNew} onChange={(e) => setFaxNew(e.target.value)} inputMode="tel" className="num" {...f} />}
          </Field>
          <Field label="Booking" changed={booking !== 'About 2 weeks'} was="Was About 2 weeks">
            {(f) => (
              <Select value={booking} onChange={(e) => setBooking(e.target.value)} {...f}>
                <option>About 2 weeks</option>
                <option>Within a week</option>
                <option>Over a month</option>
              </Select>
            )}
          </Field>
        </div>
      </Drawer>
    </>
  )
}

// -------------------------------------------------------------------- Data

const WRAPPING_TABS = [
  'Details', 'Insurance', 'Notes', 'History', 'People', 'Tags', 'Ages', 'Contacts', 'Files',
].map((label, i) => ({ key: label.toLowerCase(), label, count: i % 3 === 1 ? 7 + i : undefined }))

function TabsPanel() {
  const [tab, setTab] = useState('details')
  const [narrow, setNarrow] = useState('details')
  const SAY: Record<string, string> = {
    details: 'Fax, phone, who they see and the wait.',
    insurance: 'Every plan, one by one.',
    notes: 'Shared notes and yours.',
    history: 'Who changed what, and when.',
  }
  return (
    <Panel title="Tabs" meta="filed forward, and they wrap" icon="layout-rows">
      <Tabs
        idBase="gallery-record"
        ariaLabel="Record"
        active={tab}
        onChange={setTab}
        tabs={[
          { key: 'details', label: 'Details' },
          { key: 'insurance', label: 'Insurance', count: 7 },
          { key: 'notes', label: 'Notes', count: 2 },
          { key: 'history', label: 'History' },
        ]}
      />
      <p className="mt-3 text-[length:var(--fs-15)]">{SAY[tab]}</p>
      <p className="lbl mb-2 mt-5">Nine tabs in a narrow box wrap to a second row</p>
      <div className="max-w-sm" data-gallery="tabs-wrap">
        <Tabs idBase="gallery-wrap" ariaLabel="Many tabs" active={narrow} onChange={setNarrow} tabs={WRAPPING_TABS} />
      </div>
      <Rule>The selected tab is filed forward: the page ground, a green cap, joined to the rule. Tabs wrap; they never scroll sideways.</Rule>
    </Panel>
  )
}

function PagerPanel() {
  const [offset, setOffset] = useState(0)
  const [pageSize, setPageSize] = useState(25)
  const none = () => {}
  return (
    <Panel title="Pagination" meta="the range, said in words" icon="chevrons-up-down">
      <States>
        <State label="Numbered, first page (live)">
          <Pagination offset={offset} pageSize={25} total={68} noun="offices" numbered onOffsetChange={setOffset} />
        </State>
        <State label="Last page">
          <Pagination offset={50} pageSize={25} total={68} noun="offices" numbered onOffsetChange={none} />
        </State>
        <State label="Previous and Next only, rows per page">
          <Pagination
            offset={0}
            pageSize={pageSize}
            total={318}
            noun="offices"
            pageSizeOptions={[25, 50, 100]}
            onPageSizeChange={setPageSize}
            onOffsetChange={none}
          />
        </State>
        <State label="One page">
          <Pagination offset={0} pageSize={25} total={12} noun="offices" numbered onOffsetChange={none} />
        </State>
        <State label="Nothing">
          <Pagination offset={0} pageSize={25} total={0} noun="offices" onOffsetChange={none} />
        </State>
      </States>
      <Rule>Say the range in words (1–25 of 68 offices). Next has its word; Previous is an arrow with a label.</Rule>
    </Panel>
  )
}

function TagsPanel() {
  return (
    <Panel title="Tags, status and counts" meta="shape and word, never colour alone" icon="filter">
      <Row label="Tag kinds">
        <div className="tags">
          {TAG_KINDS.map(([k, label]) => (
            <span key={k} className={`tag ${k}`}><span className="shape" aria-hidden="true" /><span className="t">{label}</span></span>
          ))}
        </div>
      </Row>
      <Row label="Other tags">
        <span className="tag sm k-sub"><span className="shape" aria-hidden="true" /><span className="t">Small</span></span>
        <span className="tag k-proc"><span className="shape" aria-hidden="true" /><span className="t">With its origin</span><span className="from">· Practice</span></span>
        <span className="tag more" title="Holter monitoring (test), Cardiac rehabilitation (service)">+2</span>
        <span className="tag ghost k-cond"><span className="shape" aria-hidden="true" /><span className="t">Add a tag</span></span>
      </Row>
      <Row label="A tag that is too long">
        <div className="w-56 max-w-full">
          <span className="tag k-serv" data-gallery="tag-long" title="Interventional cardiac catheterization and electrophysiology"><span className="shape" aria-hidden="true" /><span className="t">Interventional cardiac catheterization and electrophysiology</span></span>
        </div>
      </Row>
      <Row label="Status, small">
        <StatusPill intent="accepted" size="compact">Accepted</StatusPill>
        <StatusPill intent="declined" size="compact">Declined</StatusPill>
        <StatusPill intent="pending" size="compact">Pending</StatusPill>
        <StatusPill intent="unknown" size="compact">Unknown</StatusPill>
      </Row>
      <Row label="Status">
        <StatusPill intent="accepted" size="record">Accepted</StatusPill>
        <StatusPill intent="declined" size="record">Declined</StatusPill>
        <StatusPill intent="pending" size="record">Pending</StatusPill>
        <StatusPill intent="unknown" size="record">Unknown</StatusPill>
      </Row>
      <Row label="Count badge">
        <span className="relative inline-block size-10">
          <Button iconOnly variant="quiet" icon="bell" aria-label="Notifications, 4 new" />
          <span className="badge" aria-hidden="true">4</span>
        </span>
        <span className="hint">The pill is only for tags and count badges.</span>
      </Row>
      <Rule>The five tag kinds are a circle, a rounded square, a diamond, a triangle and a ring, each with its own shade. A state is its dot and its word.</Rule>
    </Panel>
  )
}

// ---------------------------------------------------------------- Feedback

function DialogPanel() {
  const { toast } = useToast()
  const [open, setOpen] = useState<null | 'ask' | 'danger'>(null)
  const [busy, setBusy] = useState(false)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const answer = (done: string) => {
    setBusy(true)
    timer.current = window.setTimeout(() => {
      setBusy(false)
      setOpen(null)
      toast({ intent: 'positive', title: done })
    }, 1200)
  }

  return (
    <Panel title="Dialog" meta="one question" icon="help">
      <Row label="Open one">
        <Button onClick={() => setOpen('ask')} data-gallery="dialog">Ask a question</Button>
        <Button variant="danger" onClick={() => setOpen('danger')} data-gallery="dialog-danger">Ask a hard question</Button>
      </Row>
      <Rule>
        A dialog asks one question and its buttons answer it in words. A confirm that signs a check carries the team’s seal line: who checked it and when. The wash behind is flat. Escape and the first
        answer close it; focus lands on the answer (on the safe one when the question cannot be undone). The busy
        state says “working” and cannot be pressed twice.
      </Rule>
      <Dialog
        open={open === 'ask'}
        title="Mark this office verified?"
        confirmLabel="Mark verified"
        cancelLabel="Cancel"
        busy={busy}
        busyLabel="Saving…"
        onConfirm={() => answer('Marked verified. Thanks, Lena.')}
        onClose={() => { if (!busy) setOpen(null) }}
      >
        Do this only after you checked the fax, phone and new-patient answer with the office today.
        {/* The team's seal line (standard, "Dialog"): who checked it, and when. */}
        <span className="mt-2 flex items-center gap-1.5 text-[length:var(--fs-14)]" data-gallery="dialog-who">
          <Seal kind="team" size="s" />
          Checked 14 Oct 2026 by Lena Hartlowe
        </span>
      </Dialog>
      <Dialog
        open={open === 'danger'}
        title="Remove this saved search?"
        danger
        confirmLabel="Remove saved search"
        cancelLabel="Keep it"
        busy={busy}
        busyLabel="Removing…"
        onConfirm={() => answer('Saved search removed.')}
        onClose={() => { if (!busy) setOpen(null) }}
      >
        It is taken off your account. This cannot be undone.
      </Dialog>
    </Panel>
  )
}

function TooltipPanel() {
  return (
    <Panel title="Tooltip" meta="the full text of anything cut" icon="info-circle">
      <Row label="On hover and focus">
        <Tooltip content="Cardiology, Interventional Cardiology, Cardiac Electrophysiology">
          <span
            tabIndex={0}
            data-gallery="tooltip-cut"
            className="border-b border-dotted border-[var(--ds-color-muted)] text-[length:var(--fs-15)] font-semibold"
          >
            Cardiology +2
          </span>
        </Tooltip>
        <Tooltip content="Copies the name, phone and accepted plans.">
          <Button variant="quiet" icon="copy" data-gallery="tooltip">Copy summary</Button>
        </Tooltip>
        <Tooltip content="Notifications">
          <Button iconOnly variant="quiet" icon="bell" aria-label="Notifications" />
        </Tooltip>
      </Row>
      <Row label="At the screen edge">
        <span className="ml-auto" data-gallery="tooltip-edge">
          <Tooltip content="Copies the fax and says so in a toast. The bubble shifts in at the edge; its arrow stays on this button.">
            <Button variant="secondary" icon="fax">Copy fax</Button>
          </Tooltip>
        </span>
      </Row>
      <Rule>
        The full text of anything cut, on hover and on focus; screen readers get it too. Never the only place a fact is
        said. It opens below when there is no room above, and shifts in at a screen edge.
      </Rule>
    </Panel>
  )
}

// ------------------------------------------------------------ People, seals

function SealsPanel() {
  const [press, setPress] = useState(0)
  return (
    <>
      <Panel title="The seals" meta="engine, team, none" icon="shield">
        <div className="grid gap-4 md:grid-cols-3">
          <article className="min-w-0 space-y-3" data-gallery="seal-engine">
            <h3 className="text-[length:var(--fs-15)] font-bold">Verified by the data hygiene engine</h3>
            <div className="flex flex-wrap items-center gap-4">
              <Seal kind="engine" size="s" label={`Verified by the ${APP_NAME} data hygiene engine`} />
              <Seal kind="engine" size="l" label={`Verified by the ${APP_NAME} data hygiene engine`} />
              <SealStamp kind="engine" />
            </div>
            <p className="hint">The rosette: a filled green seal with a tick. The stamp size carries the words around its ring. Only the engine earns it.</p>
          </article>
          <article className="min-w-0 space-y-3" data-gallery="seal-team">
            <h3 className="text-[length:var(--fs-15)] font-bold">Checked by your team</h3>
            <div className="flex flex-wrap items-center gap-4">
              <Seal kind="team" size="s" label="Checked by your team" />
              <Seal kind="team" size="l" label="Checked by your team" />
              <SealStamp kind="team" />
            </div>
            <p className="hint">The team tick: an ink circle and tick, never green, always with the person’s name and the date.</p>
          </article>
          <article className="min-w-0 space-y-3" data-gallery="seal-off">
            <h3 className="text-[length:var(--fs-15)] font-bold">Not yet verified</h3>
            <div className="flex flex-wrap items-center gap-4">
              <Seal kind="off" size="s" label="Not yet verified" />
              <Seal kind="off" size="l" label="Not yet verified" />
            </div>
            <p className="hint">The rosette’s outline, in grey. Never green.</p>
          </article>
        </div>
      </Panel>

      <Panel title="Verification lines" meta="as a record’s foot reads them" icon="clipboard-check">
        <div className="grid gap-3">
          <VerificationStamp variant="long" verifiedAt="2026-10-02T09:00:00Z" verifiedBy={ENGINE_VERIFIER} />
          <VerificationStamp variant="long" verifiedAt="2026-09-16T13:07:00Z" verifiedBy="Dana Whitmore" />
          <VerificationStamp variant="long" verifiedAt={null} verifiedBy={null} />
          <VerificationStamp variant="short" verifiedAt="2026-10-02T09:00:00Z" verifiedBy={ENGINE_VERIFIER} />
          <VerificationStamp variant="short" verifiedAt="2026-09-16T13:07:00Z" verifiedBy="Dana Whitmore" />
          <VerificationStamp variant="short" verifiedAt={null} verifiedBy={null} />
        </div>
        <Row label="The stamp moment">
          <Button onClick={() => setPress((n) => n + 1)} data-gallery="press">Press the team seal</Button>
          <VerificationStamp
            key={press}
            pressed={press > 0}
            variant="long"
            verifiedAt="2026-10-14T13:07:00Z"
            verifiedBy="Lena Hartlowe"
          />
        </Row>
        <Rule>Mark verified always presses the team tick, once, and never the rosette. A row shows the most recent check.</Rule>
      </Panel>
    </>
  )
}

function PeoplePanel() {
  return (
    <Panel title="Avatar and name" meta="the engine signs with its seal" icon="user">
      <ul className="grid gap-3" data-gallery="people">
        {(
          [
            ['LH', 'Lena Hartlowe', 'Basic'],
            ['DW', 'Dana Whitmore', 'Advanced'],
            ['DO', 'Dana Ortiz', 'Master of her clinic'],
          ] as [string, string, string][]
        ).map(([initials, name, what]) => (
          <li key={name} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <span className={initials === 'DO' ? 'avatar on' : 'avatar'} aria-hidden="true">{initials}</span>
            <span className="min-w-0 font-semibold"><PersonName name={name} /></span>
            <span className="text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">{what}</span>
          </li>
        ))}
        <li className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <span className="avatar" aria-hidden="true"><Seal kind="engine" size="s" /></span>
          <span className="min-w-0 font-semibold">Data hygiene engine</span>
          <span className="text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">Signs every message our automated side sends</span>
        </li>
      </ul>
    </Panel>
  )
}

// -------------------------------------------------------- Surfaces and type

const SWATCHES: [string, string[]][] = [
  ['The greens', ['accent', 'accent-strong', 'accent-soft', 'accent-ink']],
  ['Neutrals', ['sheet', 'surface', 'surface-2', 'canvas', 'ink', 'muted', 'line', 'line-2', 'form']],
  ['The menu', ['rail', 'rail-ink', 'rail-mute', 'rail-on', 'rail-on-ink', 'rail-line']],
  ['States', ['ok', 'warn', 'no', 'unknown']],
  ['Tag kinds', ['k-sub', 'k-proc', 'k-cond', 'k-test', 'k-serv']],
  ['Seals', ['seal', 'seal-ink', 'seal-off', 'team']],
  ['Washes and shadows', ['scrim', 'shadow', 'lift', 'glow']],
]

/** Every glyph in the sprite (src/assets/icons.svg), by name. The type keeps this list honest. */
const ICON_NAMES: IconName[] = [
  'alert-triangle', 'arrow-down', 'arrow-up', 'bell', 'bookmark', 'building', 'calendar',
  'chart', 'chart-line', 'chat', 'check', 'check-circle', 'chevron-down', 'chevron-left',
  'chevron-right', 'chevron-up', 'chevrons-up-down', 'clipboard-check', 'clipboard-list',
  'clock', 'cog', 'copy', 'download', 'external-link', 'file-text', 'filter',
  'eye', 'fax', 'flag', 'gauge', 'hand', 'help', 'history', 'lock',
  'info-circle', 'layout-rows', 'life-buoy', 'log-out', 'mail', 'map-pin', 'menu', 'minus',
  'more-horizontal', 'note', 'panel-left', 'pencil', 'phone', 'plus', 'refresh', 'reply',
  'search', 'send', 'settings', 'shield', 'sliders', 'spinner', 'swap', 'ticket', 'trash',
  'updates', 'user', 'user-plus', 'users', 'x', 'x-circle',
]

const GROUNDS = ['sheet', 'surface', 'surface-2', 'canvas'] as const

/** The type roles: [role, size px, weight, what it is for]. Sizes are drawn in rem. */
const TYPE_ROLES: [string, number, number, string][] = [
  ['page', 32, 700, 'Find an office'],
  ['record', 26, 700, 'Brindlecove Cardiology Associates'],
  ['section', 22, 700, 'No saved searches yet.'],
  ['dialog', 19, 700, 'Mark this office verified?'],
  ['group', 17, 700, 'Brindlecove Heart Partners'],
  ['name', 16, 700, 'Orrisvale Physical Therapy'],
  ['body', 15, 400, 'A body line at 15, the size every sentence in the app is set in.'],
  ['control', 15, 600, 'Copy fax'],
  ['small', 14, 400, 'Sent by Dana Whitmore yesterday at 9:03 AM.'],
  ['label', 13, 600, 'Specialty'],
  ['micro', 12, 400, 'Last checked 14 Oct 2026'],
]

// ------------------------------------------------------------ The frame

/**
 * The fax header line as the shell draws it: the real `FaxLine` (ui/FaxLine.tsx,
 * the one AppShell mounts) in the shell's `.topbar`, so the sample is the
 * live line -- the day and the time with its ticking colon, then the search in
 * words and the count -- and never a copy that could drift. `busy` is the
 * search running: "Searching…" with the green rule running under the line.
 * On a phone the line is the shell's phone row: the day without its weekday
 * and no count. The bar carries no `data-shell-bar`, which belongs to the
 * app shell alone: the toast hangs from that, never from this sample.
 */
function FaxBar({ words, count, busy = false, problem = false }: { words?: string; count?: { n: number; noun: string }; busy?: boolean; problem?: boolean }) {
  const phone = !useMediaQuery('(min-width: 640px)')
  return (
    <div className="topbar" data-gallery="faxbar">
      <FaxLine say={{ words, count: phone ? undefined : count, busy, problem }} fromPage={Boolean(words)} phone={phone} />
    </div>
  )
}

/**
 * The menu a Basic account sees, taken from the shell's own list (navEntries):
 * the group headings, the item names and their icons are the real ones, so the
 * sample cannot drift from the shell it shows. Tickets carries a count.
 */
const FRAME_NAV_COUNT: Record<string, string> = { [TICKETS_ROUTE]: '50' }
const FRAME_GROUPS = NAV_GROUPS
  .map((group) => ({
    heading: NAV_GROUP_LABEL[group],
    entries: NAV.filter((entry) => entry.group === group && (!entry.min || entry.min === 'staff')),
  }))
  .filter((g) => g.entries.length > 0)

/**
 * The frame in one theme: the side menu with the filed tab (the selected item
 * is the page's own ground, joined to it with no line, with the green edge on
 * the rail side) and the fax header line over the page. Same classes and
 * tokens as AppShell, in its own `data-theme-scope`.
 */
function FrameSample({ theme }: { theme: 'dark' | 'light' }) {
  return (
    <figure className="m-0 min-w-0" data-gallery={`frame-${theme}`}>
      <div
        data-theme-scope={theme}
        className="flex h-[28rem] min-w-0 overflow-hidden rounded-[var(--ds-radius-l)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-sheet)] text-[var(--ds-color-ink)] [--rail-w:var(--ds-size-rail)]"
      >
        <aside className="rail max-[760px]:hidden" aria-label={`Main menu, ${theme}`}>
          <div className="brand">
            <RfxMark size={32} />
            <span>{APP_NAME}</span>
          </div>
          <nav aria-label={`Main, ${theme}`} className="nav">
            {FRAME_GROUPS.map((group) => (
              <div key={group.heading ?? 'none'} className="nav-group">
                {group.heading && <div className="nav-label">{group.heading}</div>}
                {group.entries.map((entry) => {
                  const count = FRAME_NAV_COUNT[entry.to]
                  return (
                    <a
                      key={entry.to}
                      href="#frame"
                      onClick={(e) => e.preventDefault()}
                      aria-current={entry.to === '/' ? 'page' : undefined}
                      className="focus-inset"
                    >
                      <span className="nav-ico"><Icon name={entry.icon} size="lg" /></span>
                      <span className="txt">{entry.label}</span>
                      {count && <span className="count" aria-hidden="true">{count}</span>}
                    </a>
                  )
                })}
              </div>
            ))}
          </nav>
          <div className="rail-foot">
            <span className="avatar" aria-hidden="true">LH</span>
            <span className="who"><b>Lena Hartlowe</b><span>Basic</span></span>
          </div>
        </aside>
        <div className="fcol flex min-h-0 min-w-0 flex-1 flex-col">
          <FaxBar words="Cardiology, taking new patients" count={{ n: 9, noun: 'offices' }} />
          <div className="min-w-0 p-4">
            <p className="text-[length:var(--fs-26)] font-bold leading-none">Find an office</p>
            <p className="mt-3 text-[length:var(--fs-14)] text-[var(--ds-color-muted)] min-[761px]:hidden">
              On a phone there is no side menu: the top row, the fax header line and the phone bar are on /ui-shell.
            </p>
            <p className="mt-3 text-[length:var(--fs-14)] text-[var(--ds-color-muted)] max-[760px]:hidden">
              {theme === 'dark'
                ? 'Dark: the filed tab is the page’s dark ground, inside the deep green rail.'
                : 'Light: the filed tab is the page’s white, inside the pale rail.'}
            </p>
          </div>
        </div>
      </div>
      <figcaption className="mt-1 text-[length:var(--fs-12)] text-[var(--ds-color-muted)]">{theme === 'dark' ? 'Dark' : 'Light'}</figcaption>
    </figure>
  )
}

function SurfacesPanels() {
  return (
    <>
      <Panel title="Colour" meta="every colour is a token, in both themes" icon="layout-rows">
        <div className="space-y-5">
          {SWATCHES.map(([group, names]) => (
            <div key={group}>
              <p className="lbl mb-2">{group}</p>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2">
                {names.map((name) => (
                  <div key={name} className="min-w-0">
                    <div
                      className="h-10 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)]"
                      style={{ background: `var(--ds-color-${name})` }}
                    />
                    <p className="num mt-1 truncate text-[length:var(--fs-12)] text-[var(--ds-color-muted)]">{name}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="Grounds" meta="the three inks on each" icon="layout-rows">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {GROUNDS.map((name) => (
            <div
              key={name}
              className="rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] p-3"
              style={{ background: `var(--ds-color-${name})` }}
            >
              <p className="num text-[length:var(--fs-12)] text-[var(--ds-color-muted)]">{name}</p>
              <p className="mt-2 text-[length:var(--fs-14)] text-[var(--ds-color-ink)]">Ink</p>
              <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">Muted</p>
              <a href="#surfaces" className="text-[length:var(--fs-14)]">A link</a>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="Type" meta="Familjen Grotesk, 400 to 700" icon="file-text">
        <ul className="grid gap-2" data-gallery="type-scale">
          {TYPE_ROLES.map(([role, size, weight, sample]) => (
            <li key={role} className="grid min-w-0 grid-cols-[5.5rem_minmax(0,1fr)] items-baseline gap-x-3">
              <span className="num text-[length:var(--fs-12)] text-[var(--ds-color-muted)]">{role} · {size}</span>
              <span className="min-w-0 [overflow-wrap:anywhere]" style={{ fontSize: `${size / 16}rem`, fontWeight: weight, lineHeight: 1.25 }}>
                {sample}
              </span>
            </li>
          ))}
          <li className="grid min-w-0 grid-cols-[5.5rem_minmax(0,1fr)] items-baseline gap-x-3">
            <span className="num text-[length:var(--fs-12)] text-[var(--ds-color-muted)]">fax · 16</span>
            <span className="num text-[length:var(--fs-16)] font-bold">920-555-0133 · 262-555-0120 · 1,240 · 12.4%</span>
          </li>
        </ul>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <span className="kicker">Section tag</span>
          <span className="lbl">Specialty</span>
          <span className="kbd">/</span>
        </div>
        <Rule>Tabular figures only in number fields: the fax, phones, counts, badges. Running text keeps the font’s own figures.</Rule>
      </Panel>

      <Panel title="Icons" meta={`${ICON_NAMES.length} glyphs, one stroke`} icon="eye">
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-3" data-gallery="icons">
          {ICON_NAMES.map((name) => (
            <li key={name} className="flex min-w-0 flex-col items-center gap-1.5">
              <Icon name={name} size="lg" />
              <span className="num max-w-full truncate text-[length:var(--fs-12)] text-[var(--ds-color-muted)]">{name}</span>
            </li>
          ))}
        </ul>
        <Row label="Sizes">
          <Icon name="fax" size="sm" />
          <Icon name="fax" size="md" />
          <Icon name="fax" size="lg" />
          <Icon name="fax" size="xl" />
        </Row>
      </Panel>

      <Panel title="Space, corners, lines, depth" meta="an 8 px base" icon="layout-rows">
        <div className="grid gap-5 md:grid-cols-2">
          <div className="space-y-1.5">
            <p className="lbl">Spacing</p>
            {([0.5, 1, 1.5, 2, 3, 4, 5, 6, 8] as const).map((n) => {
              const token = n === 0.5 ? '0h' : n === 1.5 ? '1h' : String(n)
              return (
                <div key={n} className="flex items-center gap-2">
                  <span className="num w-14 shrink-0 text-[length:var(--fs-12)] text-[var(--ds-color-muted)]">{n * 8} px</span>
                  <span className="block h-3 rounded-[var(--ds-radius-xs)] bg-[var(--ds-color-accent)]" style={{ width: `var(--ds-space-${token})` }} />
                </div>
              )
            })}
          </div>
          <div className="space-y-4">
            <div>
              <p className="lbl mb-1.5">Corners</p>
              <div className="flex flex-wrap items-center gap-3">
                {(['xs', 's', 'm', 'l', 'xl', 'pill'] as const).map((r) => (
                  <span key={r} className="grid min-w-14 place-items-center border border-[var(--ds-color-form)] px-3 py-2 text-[length:var(--fs-12)] text-[var(--ds-color-muted)]" style={{ borderRadius: `var(--ds-radius-${r})` }}>
                    {r}
                  </span>
                ))}
              </div>
            </div>
            <div>
              <p className="lbl mb-1.5">Rules and hairlines</p>
              <div className="grid gap-2 text-[length:var(--fs-12)] text-[var(--ds-color-muted)]">
                <span className="border-t border-[var(--ds-color-line-2)] pt-1">Hair, 1 px</span>
                <span className="pt-1" style={{ borderTop: 'var(--ds-line-strong) solid var(--ds-color-form)' }}>Strong, 1.5 px (the form edge)</span>
                <span className="pt-1" style={{ borderTop: 'var(--ds-line-rule) solid var(--ds-color-accent)' }}>Rule, 2 px, green (under a tab or head)</span>
                <span className="pt-1" style={{ borderTop: 'var(--ds-line-leader) var(--ds-color-line-2)' }}>Leader, dotted</span>
              </div>
            </div>
            <div>
              <p className="lbl mb-1.5">Elevation</p>
              <div className="flex flex-wrap gap-4">
                <span className="grid h-14 w-24 place-items-center rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)] text-[length:var(--fs-13)]">Flat</span>
                <span className="grid h-14 w-24 place-items-center rounded-[var(--ds-radius-m)] bg-[var(--ds-color-surface)] text-[length:var(--fs-13)]" style={{ boxShadow: 'var(--ds-elev-lift)' }}>Lift</span>
                <span className="pop-surface grid h-14 w-24 place-items-center text-[length:var(--fs-13)]">Float</span>
              </div>
            </div>
          </div>
        </div>
        <Rule>Three levels only. Float always has the green rule on top. The only glows are the focused element’s light and the primary button on hover.</Rule>
      </Panel>

      <Panel title="The frame" meta="both themes" icon="panel-left">
        <div className="grid gap-4">
          <FrameSample theme="dark" />
          <FrameSample theme="light" />
        </div>
        <Rule>
          The selected menu item is the page’s own ground, in light and in dark: it touches the page with no line
          between, keeps the thin green edge on the rail side, ink text and a green icon. The fax header line runs
          across the top: the day and time, the search in words, the count. It prints once when the app opens and
          retypes when the search changes; the live one is on /ui-shell.
        </Rule>
      </Panel>
    </>
  )
}

export default function UiGallery() {
  const [tab, setTab] = useState('states')
  const [theme, setTheme] = useState<ThemeChoice>('page')
  const [selected, setSelected] = useState<number | null>(2)
  const [listSelected, setListSelected] = useState<number | null>(2)
  const [sort, setSort] = useState<'asc' | 'desc' | false>('asc')
  const [chips, setChips] = useState(['Cardiology', 'Ashcombe Health', 'Madison'])
  const [loadingDemo, setLoadingDemo] = useState(true)
  const [dropped, setDropped] = useState<string[]>([])
  const { toast } = useToast()
  // Stable across re-renders so the "own draft" 403 refusal in the populated
  // instance stays reproducible rather than resetting on every render.

  // At /ui-check the gallery is the whole page, so it brings the app's one
  // scroll container with it: `main` scrolls and the document never does.
  // At /ui it sits inside the shell's own `main`.
  const standalone = typeof window !== 'undefined' && window.location.pathname === '/ui-check'
  const Root = standalone ? 'main' : 'div'

  const sortedRows = [...ROWS].sort((a, b) =>
    sort === 'desc' ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name))

  const resultsTable = (caption: string) => (
    <Table caption={caption}>
      <THead>
        <TR>
          <SortableTH sorted={sort} onSort={() => setSort(sort === 'asc' ? 'desc' : 'asc')}>
            Name
          </SortableTH>
          <TH>Specialty</TH>
          <TH>Town</TH>
          <TH>Sees children</TH>
        </TR>
      </THead>
      <TBody>
        {sortedRows.map((r) => (
          <TR key={r.id} selected={selected === r.id} onSelect={() => setSelected(r.id)}>
            <TD title={r.name}>{r.name}</TD>
            <TD list>{r.specialty}</TD>
            <TD>{r.town}</TD>
            <TD><StatusPill intent={statusIntentFor(r.children)} size="compact">{CHILDREN_WORD[r.children]}</StatusPill></TD>
          </TR>
        ))}
      </TBody>
    </Table>
  )

  // What each filter would bring back if it were dropped. Dropping one takes
  // its button away, as the page does when the search widens.
  const DROPPABLE = [
    { key: 'spanish', label: 'Spanish spoken', count: 1 },
    { key: 'twinLakes', label: 'Twin Lakes', count: 4 },
  ]
  const dropFilters = DROPPABLE.filter((f) => !dropped.includes(f.key)).map((f) => ({
    ...f,
    onDrop: () => setDropped((d) => [...d, f.key]),
  }))

  const controls = () => (
    <>
      <ButtonsPanel />
      <FieldsPanel />
      <SelectPanel />
      <ChoicesPanel />
      <DatePanel />
      <AgesPanel />
      <ChipsPanel chips={chips} setChips={setChips} />
      <DrawersPanel />

      <Panel title="How do I…?" meta="one aid, several aids" icon="file-text">
        <HowDoIGallery />
      </Panel>
    </>
  )

  const data = () => (
    <>
      <TabsPanel />

      <Panel
        title="Results"
        meta="5 shown"
        icon="search"
        actions={<Button size="sm" icon="download">Export</Button>}
      >
        {resultsTable('Offices matching the current filters')}
        <p className="hint mt-3">Press a row to select it; the selected row keeps a green edge. The last row is the worst case: a name and a specialty list that fill a line.</p>
      </Panel>

      <Panel title="The same table, narrow" meta="under 760 wide" icon="layout-rows">
        <p className="hint mb-3">Any table in a box under 760 wide becomes cards, one per row. This one is held to a phone&rsquo;s width.</p>
        <div className="max-w-sm" data-gallery="narrow-table">
          {resultsTable('Offices matching the current filters, as cards')}
        </div>
      </Panel>

      <PagerPanel />
      <TagsPanel />

      <Panel title="Lists" icon="clipboard-list">
        <ListRows
          rows={ROWS}
          keyOf={(r) => r.id}
          primary={(r) => r.name}
          secondary={(r) => `${r.specialty} · ${r.town}`}
          meta={(r) => `#${1040 + r.id}`}
          status={(r) => (
            <StatusPill intent={statusIntentFor(r.children)} size="compact">Sees children: {CHILDREN_WORD[r.children]}</StatusPill>
          )}
          onSelect={(r) => setListSelected(r.id)}
          selectedKey={listSelected ?? undefined}
          ariaLabel="Offices"
        />
      </Panel>
    </>
  )

  const feedback = () => (
    <>
      <DialogPanel />

      <Panel title="Toast" meta="from under the top bar" icon="clipboard-check">
        <p className="hint mb-2">One at a time, one line. The rest wait their turn, and the notice says how many. It holds 2.6 seconds; a problem stays until it is closed.</p>
        <Row label="Send">
          <Button onClick={() => toast({ intent: 'positive', title: 'Sent for review. Thanks, Lena.', action: { label: 'Undo', onClick: () => {} } })} data-gallery="toast">Done</Button>
          <Button onClick={() => toast({ intent: 'negative', title: 'The list did not download.', body: 'The server took too long. It stays until you close it.' })}>
            Problem
          </Button>
          <Button onClick={() => toast({ intent: 'info', title: 'Filters cleared.', action: { label: 'Put them back', onClick: () => {} } })}>With an action</Button>
          <Button
            data-gallery="toast-queue"
            onClick={() => {
              toast({ intent: 'positive', title: 'Phone number copied.' })
              toast({ intent: 'positive', title: 'Fax number copied.' })
              toast({ intent: 'info', title: 'Three offices added to the list.' })
            }}
          >
            Three at once
          </Button>
        </Row>
      </Panel>

      <Panel title="Notices in the page" meta="one line, a mark and a thin edge" icon="info-circle">
        <div className="space-y-3">
          <Alert line intent="info" title={`A new version of ${APP_NAME} is ready.`} actions={<Button size="sm" icon="refresh">Reload</Button>}>
            Your filters are kept.
          </Alert>
          <Alert intent="positive" title="Update sent.">It is waiting for an Advanced user to review.</Alert>
          <Alert intent="caution" title="Last checked 4 months ago.">Worth a call before you rely on the fax.</Alert>
          <Alert intent="negative" title="Your change didn’t send." actions={<Button size="sm" icon="refresh">Try again</Button>}>
            Nothing was lost. Try again in a minute.
          </Alert>
          <Alert intent="info" onDismiss={() => {}}>Ten saved filters is the most you can keep.</Alert>
        </div>
      </Panel>

      <TooltipPanel />

      <Panel
        title="Loading"
        meta="the fax header line and blank ledger lines"
        icon="refresh"
        actions={<Button size="sm" variant="ghost" onClick={() => setLoadingDemo((l) => !l)}>{loadingDemo ? 'Show loaded' : 'Show loading'}</Button>}
      >
        <div className="mb-3 overflow-hidden rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)]">
          {loadingDemo
            ? <FaxBar busy words="Cardiology, taking new patients" />
            : <FaxBar words="Cardiology, taking new patients" count={{ n: 9, noun: 'offices' }} />}
        </div>
        {loadingDemo ? (
          <div data-gallery="loading">
            <Skeleton rows={4} />
          </div>
        ) : (
          <p className="text-[length:var(--fs-14)]">Loaded. The ruled lines breathe slowly while they wait, each with the height of its row, and stand still when motion is reduced.</p>
        )}
        <Row label="A busy button">
          <Button variant="primary" loading busyLabel="Searching…">Search</Button>
        </Row>
      </Panel>

      <Panel title="No results" meta="say it in words, offer the way out" icon="search">
        <div data-gallery="empty-filters" className="grid gap-3">
          <EmptyState
            title="No cardiology office in Twin Lakes says it has Spanish spoken."
            filters={dropFilters}
            note={<>Can&rsquo;t find the office you need? <Button variant="text" className="!min-h-0 !px-0">Add an office</Button></>}
          >
            Take one filter off to widen the search. Each button says how many offices it brings back.
          </EmptyState>
          {dropFilters.length < DROPPABLE.length && (
            <div><Button size="sm" variant="quiet" icon="refresh" onClick={() => setDropped([])}>Put the filters back</Button></div>
          )}
        </div>
      </Panel>

      <Panel title="Something went wrong" meta="never a server code" icon="alert-triangle">
        <EmptyState
          title="We couldn’t reach the directory just now."
          action={
            <>
              <Button variant="primary" icon="refresh">Try again</Button>
              <Button variant="quiet" icon="chat">Ask or report</Button>
            </>
          }
        >
          Your filters are kept. Try again; if it keeps happening, Ask or report tells us.
        </EmptyState>
      </Panel>

      <Panel title="Nothing here yet" icon="clipboard-list">
        <div className="grid gap-4 md:grid-cols-2">
          <EmptyState title="No saved searches yet." action={<Button icon="plus">Save this search</Button>}>
            Save this search keeps up to ten searches you name, on your account. Recent and Saved, at the top, bring them back.
          </EmptyState>
          <div className="max-w-sm">
            <EmptyState compact title="No notes yet." action={<Button size="sm" icon="plus">Add a note</Button>}>
              Notes are shared with everyone who can open this office.
            </EmptyState>
          </div>
        </div>
      </Panel>
    </>
  )

  const people = () => (
    <>
      <SealsPanel />
      <PeoplePanel />
    </>
  )

  const surfaces = () => <SurfacesPanels />

  return (
    <Root className={standalone ? 'ui-gallery h-svh overflow-x-hidden overflow-y-auto' : 'ui-gallery'}>
      <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-[length:var(--fs-26)]">Component gallery</h1>
            <p className="hint">Dev only. Every part of the app in every state, as the design standard draws it. Hover and focus are live: use the pointer and Tab.</p>
          </div>
          <SegmentedControl
            ariaLabel="Preview theme"
            value={theme}
            onChange={(v) => setTheme(v as ThemeChoice)}
            options={[
              { value: 'page', label: 'This page' },
              { value: 'dark', label: 'Dark' },
              { value: 'light', label: 'Light' },
              { value: 'both', label: 'Both' },
            ]}
            size="sm"
          />
        </div>

        <Tabs
          idBase="gallery"
          ariaLabel="Gallery sections"
          active={tab}
          onChange={setTab}
          tabs={[
            { key: 'states', label: 'Controls', icon: 'sliders' },
            { key: 'data', label: 'Data', icon: 'chart-line' },
            { key: 'feedback', label: 'Feedback', icon: 'info-circle' },
            { key: 'people', label: 'People and seals', icon: 'shield' },
            { key: 'surfaces', label: 'Surfaces and type', icon: 'layout-rows' },
            { key: 'filters', label: 'Filters', icon: 'filter' },
            { key: 'palette', label: 'Command palette', icon: 'search' },
          ]}
        />

        {tab === 'states' && <Themed choice={theme}>{controls}</Themed>}
        {tab === 'data' && <Themed choice={theme}>{data}</Themed>}
        {tab === 'feedback' && <Themed choice={theme}>{feedback}</Themed>}
        {tab === 'people' && <Themed choice={theme}>{people}</Themed>}
        {tab === 'surfaces' && <Themed choice={theme}>{surfaces}</Themed>}


        {tab === 'filters' && <Themed choice={theme}>{() => <FiltersSectionTab />}</Themed>}

        {tab === 'palette' && (
          <Themed choice={theme}>
            {() => (
              <Panel title="Command palette" icon="search">
                <PaletteTab />
              </Panel>
            )}
          </Themed>
        )}
      </div>
    </Root>
  )
}
