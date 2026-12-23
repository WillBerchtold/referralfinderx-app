import { lazy, startTransition, Suspense, useCallback, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { fromListPlans, readInsurancePlans } from '../lib/fromListPlans'
import { readOfficeFacts } from '../lib/useOfficeFacts'
import { api, directoryApiLoaders, type LayerMatchPage } from '../lib/api'
import { usePaletteRegistration } from '../lib/palette'
import type {
  AgeBand, FilterCounts, InsurancePlan, Office, OfficeFilters, OfficeSearchField, PlaceOption,
  OfficeSortKey, SavedFilter, SavedFilterPayload, ValueCount,
} from '../lib/types'
import Drawer from '../ui/Drawer'
import Button from '../ui/Button'
import Alert from '../ui/Alert'
import Skeleton from '../ui/Skeleton'
import EmptyState, { type DropFilter } from '../ui/EmptyState'
import Pagination from '../ui/Pagination'
import SegmentedControl from '../ui/SegmentedControl'
import OfficeDetailPanel from './OfficeDetailPanel'
import LayerResults from './directory/LayerResults'
import DirectoryRecordPanel from './directory/DirectoryRecordPanel'
import OfficeWizard, { type WizardSeed } from './OfficeWizard'
import BulkEditDrawer from './BulkEditDrawer'
import { EveryOfficeTools } from './search/EveryOfficeList'
import CompactGroups from './search/compact/CompactGroups'
import CompactOffices from './search/compact/CompactOffices'
import { SuggestOfficeContext } from './search/compact/suggestOffice'
import NameBox from './search/NameBox'
import OfferLine from './search/OfferLine'
import { offerFor } from './search/nameOffer'
import PhraseBox from './search/PhraseBox'
import { choicesFor, meaningsIn } from '../lib/everydayWords'
import { namesAny, type PhraseFilters, type PhraseVocabulary } from '../lib/phrase'
import RecentMenu from './search/RecentMenu'
import AgePicker from './search/AgePicker'
import Glyph from './search/glyphs'
import { BAND_RANGE, parsePatientAge, type AgeQuery, type AgeUnit } from './search/age'
import { ageSectionOf, confirmedFirst, planSectionOf, sectionPlaces } from './search/sections'
import { exportCsv, listExportRows, treeExportRows, type ExportRow } from './search/exportRows'
import { BOTH_AGES_NOTE } from './search/summary'
import { useToast } from '../ui/Toast'
import { useAuth, hasRole } from '../auth/AuthProvider'
import { DEMO } from '../lib/site'
import { useSettings } from '../lib/SettingsProvider'
import type { RecentFilterCombo } from '../lib/useSettings'
import { useSearchColumnPrefs } from '../lib/columns'
import { convertLegacyLocations, legacyFor, legacyTexts, placeLabels, placeWord, rememberPlaceLabels } from '../lib/places'
import { convertRecentLocations, recentLegacyLocations } from '../lib/settingsStorage'
import PlacePicker from '../components/PlacePicker'
import {
  layerKindWord, resultCounts,
  type DirectoryEntry, type DirectoryKind, type LayerMatch, type SearchTagOption, type TagPick,
} from '../lib/directory'
import { parseTagWire, payloadTagWires, picksToWire, showsTagTypes } from '../lib/searchTags'
import TagFilterPicker, { TagSegmentValue } from './search/TagFilterPicker'
import { spellCount } from '../lib/history'
import { AGE_BAND_LABEL, savedAgeBand } from '../lib/savedFilters'
import { useSearchLayoutPref, useSearchViewPref, type SearchLayout } from '../lib/uiPrefs'
import { useMediaQuery } from '../lib/useMediaQuery'
import { groupBandCounts, pageRunCount } from '../lib/compactResults'
import { RecordPills, recordMetaLine } from '../components/RecordHeader'
import SavedFilterMenu, { SaveSearchButton } from '../components/SavedFilterMenu'
import FiltersSection, { type FoldChip } from '../components/FiltersSection'
import FilterChips, { ToggleChip, type FilterClause, type SentenceField } from '../components/FilterChips'
import { useFaxLine, type FaxLineSay } from '../components/faxLine'
import { TagKindsContext, type TagKinds } from './search/compact/tagKinds'
import { PhoneFaceContext } from './search/compact/phoneFace'
import PhoneRecordSheet from './search/PhoneRecordSheet'
import { faxWords } from './search/faxWords'
import { recordNoteLines, referralOf, specialistNoteLookup, SpecialistNotesContext, type SpecialistNoteLookup } from './search/specialistReferred'
import HowDoI from '../components/HowDoI'
import { useTutorial } from '../components/tutorialContext'
import { NEAR_MILES, formatMapHash, useMapHash } from '../map/hashState'
import { mapAllowed, mapDrawable } from '../map/access'
import { outlineIds } from '../map/outlines'
import { findPlace, isIndexId, loadPlaceIndex, loadZips, milesBetween, onPlacesLoaded, peekPlaceIndex, placeById, placeLabel, plain as plainWords, type Place } from '../map/placeIndex'
import type { OfficeHit } from './search/suggest'
import { usePlaceCenter } from '../map/usePlaceCenter'
import { useListing, type Near } from '../map/useListing'
import { taking } from '../map/directory'
import { pinsFilters, useMapPins } from '../map/useMapPins'

/* The map page and its stylesheet load only for an organization with the map
   on, when the page first draws: the ordinary directory never fetches them. */
const MapDirectory = lazy(() => import('../map/MapDirectory'))

/*
 * Search: the finder
 * panel -- the name box with Recent and Saved, the five-filter bar, the chip
 * row -- then the result line with the view switch and the Cards / List
 * switch, then the results, "By group" (a band per group over its offices;
 * CompactGroups) or "Every office" (one card or row per office;
 * CompactOffices), both drawn in the account's layout.
 * Nothing loads until a real filter applies. An office opens in place; its
 * name opens its record in the drawer beside the results.
 */

const MAX_SAVED = 10
const PAGE_SIZE = 100
/**
 * By group's page: 25 entries. Every entry of `GET /directory/search` is
 * built on the server with a dozen reads of its own, so its cost grows with
 * the page (a page of 100 takes many seconds). 25 fills a screen
 * two or three times over; Pagination brings the rest.
 */
const GROUP_PAGE_SIZE = 25
/**
 * The map's page: the office list's and the pins' own cap (1,000). The map
 * sorts, letters and filters by distance in the browser, so it needs every
 * match on one page; past the cap the rail says how many it holds.
 */
const MAP_PAGE_SIZE = 1000
const NO_OFFICES: Office[] = []
/** The two ways the results read. "By group" is
 *  the default; both live in the account's existing `ui_prefs.search_group_by`:
 *  "By group" is stored as `organization`, "Every office" as `none`, and an
 *  old `practice` reads as "By group". */
type ResultsView = 'group' | 'office'

/** Recent reapplies the last five distinct combinations, per browser. */
const MAX_RECENT_COMBOS = 5

/** Order-insensitive, so re-picking the same plans doesn't read as a change. */
function sameList(a: string[] = [], b: string[] = []) {
  return a.length === b.length && [...a].sort().join(' ') === [...b].sort().join(' ')
}

/** Order-insensitive on the value lists (tags included), exact on everything else. */
function sameCombo(a: RecentFilterCombo, b: RecentFilterCombo): boolean {
  return (
    a.name === b.name && a.searchField === b.searchField &&
    sameList(a.specialty, b.specialty) && sameList(a.subspecialties, b.subspecialties) &&
    sameList(a.tags ?? [], b.tags ?? []) &&
    sameList(a.insurances, b.insurances) && sameList(a.locations, b.locations) &&
    (a.ageBand ?? null) === (b.ageBand ?? null) && a.spanish === b.spanish &&
    a.newPatients === b.newPatients && a.showUnknown === b.showUnknown && a.includeClosed === b.includeClosed
  )
}

/** Cap matches the analytics ceiling for insurance_ids and the arrival filter. */
const INSURANCE_QS_CAP = 40

function insuranceIdsFromNames(names: string[], plans: InsurancePlan[]): number[] {
  return names
    .map((name) => plans.find((p) => p.name === name)?.id)
    .filter((id): id is number => id !== undefined)
    .slice(0, INSURANCE_QS_CAP)
}

function namesFromInsuranceParam(raw: string | null, plans: InsurancePlan[]): string[] {
  if (raw === null || raw === '') return []
  const ids = raw.split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, INSURANCE_QS_CAP)
  return ids
    .map((id) => plans.find((p) => p.id === id)?.name)
    .filter((n): n is string => n !== undefined)
}

function locationsFromParam(raw: string | null): string[] {
  if (raw === null || raw === '') return []
  return raw.split(',').map((s) => s.trim()).filter(Boolean)
}

/**
 * The URL is the search for specialty, location, and insurances.
 * Insurance stays plan ids (the existing arrival contract). Location holds
 * the picker's typed ids ("town:4103907000") comma-joined; an
 * old text value is converted on arrival (see the page's legacy read).
 * Specialty has no id in its picker -- the value the picker holds.
 */
function searchQueryString(
  specialty: string[],
  locations: string[],
  insurances: string[],
  plans: InsurancePlan[],
): string {
  const next = new URLSearchParams()
  const spec = specialty[0]?.trim()
  if (spec) next.set('specialty', spec)
  if (locations.length) next.set('locations', locations.join(','))
  const ids = insuranceIdsFromNames(insurances, plans)
  if (ids.length) next.set('insurances', ids.join(','))
  return next.toString()
}

/** The layer results' own noun, singular or plural. */
function layerNoun(results: LayerMatch[], n: number): string {
  const plural = layerKindWord(results)
  if (n !== 1) return plural
  return plural === 'other results' ? 'other result' : plural.replace(/s$/, '')
}

/** "/directory/{kind}/{id}", the one shape every directory record link on
 *  this page prints, and "/offices/{id}". */
const DIRECTORY_HREF = /^\/directory\/(group|place|person)\/(\d+)$/
const OFFICE_HREF = /^\/offices\/(\d+)$/

/** The drawer's title while it holds a directory record. One word for all
 *  three kinds: the panel's own trail names each one as it goes. */
const DIRECTORY_DRAWER_TITLE = 'Directory'

function sentenceCount(n: number): string {
  const s = spellCount(n)
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** The teaching sentence, counts branched, numbers through spellCount. */
function emptyTeachBody(matchCount: number, unknownCount: number): string {
  const matchNoun = matchCount === 1 ? 'office matches' : 'offices match'
  const noneVerb = matchCount === 1 ? 'is' : 'are'
  const unknownVerb = unknownCount === 1 ? 'is' : 'are'
  const unknownClause = unknownCount === 0
    ? ` None of those ${spellCount(matchCount)} ${noneVerb} marked unknown.`
    : ` ${sentenceCount(unknownCount)} of those ${spellCount(matchCount)} ${unknownVerb} marked unknown.`
  const noneLine = matchCount === 1
    ? 'It is not recorded as accepting this plan.'
    : 'None of them are recorded as accepting this plan.'
  return `${sentenceCount(matchCount)} ${matchNoun} this specialty and town. ${noneLine}${unknownClause}`
}

function samePayload(a: SavedFilterPayload, b: SavedFilterPayload) {
  return (
    (a.name ?? '') === (b.name ?? '') &&
    // Absent on anything saved before the field selector existed, and the
    // name is what those saves were made against. Only compared when there is
    // a term, so switching the selector over an empty box doesn't report an
    // applied search as changed.
    (!a.name?.trim() || (a.search_field ?? 'provider_name') === (b.search_field ?? 'provider_name')) &&
    sameList(a.specialty, b.specialty) &&
    // Tags compare as wires, so a filter saved before Tags existed (only
    // `subspecialties`) reads as the `any` picks it applies as.
    sameList(payloadTagWires(a), payloadTagWires(b)) &&
    sameList(a.insurances, b.insurances) &&
    sameList(a.locations, b.locations) &&
    // An old filter's flags compare as the band they translate to.
    savedAgeBand(a).band === savedAgeBand(b).band &&
    Boolean(a.spanish) === Boolean(b.spanish) &&
    // new_patients and show_unknown default to true, so an absent value must
    // compare equal to an explicit true.
    (a.new_patients !== false) === (b.new_patients !== false) &&
    (a.show_unknown !== false) === (b.show_unknown !== false) &&
    // Absent on anything saved before include_closed was part of the payload.
    Boolean(a.include_closed) === Boolean(b.include_closed)
  )
}

/**
 * The open record's id as a tiny store the office cards subscribe to, so a
 * change of selection re-renders the two cards whose state flips and nothing
 * else. The page's own `selectedId` stays the source of truth; this mirrors it.
 */
interface SelectionStore {
  get: () => number | null
  set: (id: number | null) => void
  subscribe: (onChange: () => void) => () => void
}

function createSelectionStore(): SelectionStore {
  let current: number | null = null
  const listeners = new Set<() => void>()
  return {
    get: () => current,
    set: (id) => {
      if (id === current) return
      current = id
      for (const l of listeners) l()
    },
    subscribe: (onChange) => {
      listeners.add(onChange)
      return () => { listeners.delete(onChange) }
    },
  }
}

/**
 * The finder's "How do I…?" list, in
 * that order. The link leaves out any aid above the viewer's level or not yet
 * claim-checked.
 */
const SEARCH_AIDS = [
  'searching', 'filter-reference', 'names-look-alike', 'no-results', 'column-picker',
  'exporting', 'saved-filters', 'results-by-group', 'find-a-doctor',
]
/** The same list where the map can open: the map's aid after `searching`, beside Show map. */
const SEARCH_AIDS_WITH_MAP = [SEARCH_AIDS[0], 'using-the-map', ...SEARCH_AIDS.slice(1)]

/** The two switches beside the result line. */
const VIEW_OPTIONS = [{ value: 'group', label: 'By group' }, { value: 'office', label: 'Every office' }]
/* List first: the Referral desk's own layout, the one
   an account that never chose opens on at a desk. */
const LAYOUT_OPTIONS = [{ value: 'list', label: 'List' }, { value: 'cards', label: 'Cards' }]

/** Recent and Saved, then the page's action (Save this search), then the
 *  quiet help link at a desk: one wrapping line. */
function ToolRow({ children, actions, help }: { children: ReactNode; actions?: ReactNode; help?: ReactNode }) {
  return (
    <div className="cr-tools">
      {children}
      {actions}
      {help}
    </div>
  )
}

/**
 * The drawer band's line under the name: what the office does and where,
 * then "Usually referred by a specialist (...)" directly under it, in
 * the same muted secondary style, above the band's green rule. The record body draws no copy of it here.
 */
function RecordSubtitle({ office, lookup }: { office: Office; lookup: SpecialistNoteLookup }) {
  const notes = recordNoteLines(office, lookup)
  return (
    <>
      {recordMetaLine(office)}
      {notes.map((line) => <span key={line} className="mt-0.5 block" data-specialist-note="">{line}</span>)}
    </>
  )
}

/** A number in the result line: bold, full ink, tabular (`.found b`). */
function N({ children }: { children: ReactNode }) {
  return <b className="num font-bold text-[var(--ink)]">{children}</b>
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

/**
 * A filter's count on the empty directory: " · 1 office", the
 * figure bold in full ink, the rest muted. Drawn only before any criterion
 * is on; a count the API did not send (-1) draws nothing, never "0".
 * `noun` replaces "office(s)" for a count said in its own words
 * (" · 3 not recorded").
 */
function ChipCount({ n, noun }: { n: number; noun?: string }) {
  if (n < 0) return null
  // The plain space is its own text beside the chip's words, so the chip's
  // name reads "Spanish spoken · 1 office"; the chip's gap draws it. The
  // count is one unit that never breaks; where it has to take a line of its
  // own its dot is left behind, so no line ever starts with "·". The "·" is read, never drawn (sr-only), and the space
  // after it starts the count's own line, where CSS drops it: the dot on
  // screen is the count's `::before` in the gap before it (compact.css
  // `.cr-chip-n`), so the count's box starts at its digits and stays inside
  // the chip's clip when a second count wraps ("· 233 not recorded" on a
  // phone). The count never breaks
  // (`white-space: nowrap`).
  return (
    <>
      {' '}
      <span className="cr-chip-n">
        <span className="cr-chip-sep sr-only">·</span>{' '}<b className="num">{n.toLocaleString()}</b> {noun ?? plural(n, 'office', 'offices')}
      </span>
    </>
  )
}

/** A picker option's count from the empty-directory read, or none. */
function countFor(rows: readonly { value: string; count: number; id?: number | null }[] | undefined, value: string, id?: number): number | undefined {
  if (!rows) return undefined
  const v = value.toLowerCase()
  const row = rows.find((r) => (id !== undefined && r.id === id) || r.value.toLowerCase() === v)
  return row?.count
}

/** The Taking-new-patients chip's two ways ("Show unknown" folds into this
 *  chip's menu). */
const TAKING_OPTIONS = [
  { value: 'taking', label: 'Taking', hint: 'Only offices recorded as taking new patients' },
  { value: 'or-unrecorded', label: 'Taking or not recorded', hint: 'Also offices nobody has asked yet' },
]

/**
 * The open record's host: the record
 * card beside the results at a desk (the drawer, no scrim), and on a phone
 * its own page from the top to the phone bar, with Back to search
 * (PhoneRecordSheet). The same record, the same close.
 */
function RecordHost({ phone, open, onClose, title, badge, subtitle, label, position, children }: {
  phone: boolean
  open: boolean
  onClose: () => void
  title: string
  badge?: ReactNode
  subtitle?: ReactNode
  /** The phone page's name for a screen reader ("Office name, Town"). */
  label: string
  position: { n: number; total: number } | null
  children: ReactNode
}) {
  if (phone) {
    return <PhoneRecordSheet open={open} onClose={onClose} label={label} position={position}>{children}</PhoneRecordSheet>
  }
  return (
    <Drawer open={open} onClose={onClose} title={title} badge={badge} subtitle={subtitle} width="min(35rem, 92vw)" modal={false}>
      {children}
    </Drawer>
  )
}

function DirectorySummary({ say }: { say: FaxLineSay | null }) {
  useFaxLine(say)
  return null
}

/**
 * `full`: the map page alone, filling the window, with the one phrase box
 * ("Search by specialty, place or plan") in place of the name box and the
 * map's own All offices / Taking new patients switch (the public demo).
 */
export default function Search({ full = false }: { full?: boolean } = {}) {
  const { profile } = useAuth()
  // Map page or ordinary directory: in the address's fragment (`#view=list`),
  // so Back returns to the other one and a reload keeps it (map/hashState.ts).
  const [mapHash, setMapHash] = useMapHash()
  const directory = mapHash.list
  // The map page only where a map can be drawn: the organization has it, a
  // basemap file is set and the browser has WebGL. Otherwise the ordinary
  // directory opens, never a page built around a missing map.
  const mapReady = mapAllowed(profile) && mapDrawable()
  // The tour walks the ordinary directory: its steps point at the filters and
  // the results there, and the map page has neither.
  const { running: touring = false } = useTutorial()
  const mapOn = mapReady && !directory && (full || !touring)
  const [browseAll, setBrowseAll] = useState(false)
  const [specialties, setSpecialties] = useState<ValueCount[]>([])
  const [insurancePlans, setInsurancePlans] = useState<InsurancePlan[]>([])
  /** The "Town or county" options (`GET /catalog/places`). */
  const [placeRows, setPlaceRows] = useState<PlaceOption[]>([])
  /** How each old text location seen so far maps to typed ids; a text
   *  with no ids stays as it is. Filled by the legacy reads below. */
  const [legacyMap, setLegacyMap] = useState<Record<string, string[]>>({})
  const [legacyFailed, setLegacyFailed] = useState(false)
  const [subspecialties, setSubspecialties] = useState<ValueCount[]>([])
  const [optionsError, setOptionsError] = useState('')

  const [name, setName] = useState('')
  const [searchField, setSearchField] = useState<OfficeSearchField>('provider_name')
  const [specialty, setSpecialty] = useState<string[]>([])
  const [insurances, setInsurances] = useState<string[]>([])
  const [locations, setLocations] = useState<string[]>([])
  const [subspecialtyFilter, setSubspecialtyFilter] = useState<string[]>([])
  /**
   * The Tags picks beside `subspecialtyFilter`. Release 1 searches from
   * these; a held clinic keeps `subspecialtyFilter` exactly.
   */
  const [tagPicks, setTagPicks] = useState<TagPick[]>([])
  const [searchTagOptions, setSearchTagOptions] = useState<SearchTagOption[]>([])
  /**
   * The patient's age: a number
   * box with a years or months switch, and two quick choices, Child and
   * Adult. The box and a choice exclude each other.
   */
  const [ageText, setAgeText] = useState('')
  const [ageUnit, setAgeUnit] = useState<AgeUnit>('years')
  const [ageBand, setAgeBand] = useState<AgeBand | null>(null)
  const [spanish, setSpanish] = useState(false)
  const [newPatients, setNewPatients] = useState(!full)
  const [showUnknown, setShowUnknown] = useState(true)
  const [includeClosed, setIncludeClosed] = useState(false)

  const [allResults, setAllResults] = useState<Office[]>([])
  // By group's page: one entry per group, or per
  // office with none.
  const [entries, setEntries] = useState<DirectoryEntry[]>([])
  // The query that page answered (null when none did).
  const [entriesQuery, setEntriesQuery] = useState<OfficeFilters | null>(null)
  // A group, place or person opened in the drawer the office record uses.
  // While set, it takes the place of the office record.
  const [directoryRecord, setDirectoryRecord] = useState<{ kind: DirectoryKind; id: number } | null>(null)
  const [serverTotal, setServerTotal] = useState(0)
  const [siteTotal, setSiteTotal] = useState(0)
  // A name search that found no office or practice by that name and fell
  // back to the people linked to offices (the name box's promise: "office,
  // practice or doctor"). The term it fell back for, or ''.
  const [viaPerson, setViaPerson] = useState('')
  const [requestOut, setLoading] = useState(false)
  const [error, setError] = useState('')
  // The view the rows on screen answered: By group (true) or Every office
  // (false), null before the first answer. A switch empties the other
  // view's rows at once, before the search for the new view is out, so
  // until this matches the view the page reads as loading (below).
  const [answeredOrgView, setAnsweredOrgView] = useState<boolean | null>(null)
  // The query the results on screen answered (the drop-a-filter counts wait
  // for it, so a search not yet run never reads as an empty one).
  const [answeredFor, setAnsweredFor] = useState<OfficeFilters | null>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  /* Selection and disclosure are two different facts: closing the drawer
     only shuts it -- the office stays selected, so the list never forgets
     where you were. */
  const [drawerOpen, setDrawerOpen] = useState(false)
  // A record the command palette opened that is not on the current page.
  const [paletteOffice, setPaletteOffice] = useState<Office | null>(null)
  // The office id whose editor the palette's "Suggest a change..." wants
  // opened once it lands. Cleared the moment the panel leaves edit mode.
  const [editOnLoad, setEditOnLoad] = useState<number | null>(null)
  // Stable identity on purpose: OfficeDetailPanel's load effect depends on
  // this, and an inline arrow would refetch the record on every render.
  const editOnLoadRef = useRef<number | null>(null)
  useLayoutEffect(() => { editOnLoadRef.current = editOnLoad }, [editOnLoad])
  const onRecordEditingChange = useCallback((editing: boolean) => {
    if (!editing && editOnLoadRef.current !== null) {
      editOnLoadRef.current = null
      setEditOnLoad(null)
    }
  }, [])
  const [sortKey, setSortKey] = useState<OfficeSortKey>('provider_name')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [offset, setOffset] = useState(0)
  /** After a switch between map and directory, the name box of the page that opens takes focus: any box but the one
   *  held here, the box of the page being left, which can be drawn again before the other page opens. */
  const leaving = useRef<{ box: HTMLInputElement | null } | null>(null)
  const nameRef = useRef<HTMLInputElement | null>(null)
  const switchTo = (list: boolean) => {
    leaving.current = { box: nameRef.current }
    setMapHash({ list, within: null, card: [] }, 'push')
    setOffset(0)
  }
  const [wizard, setWizard] = useState<WizardSeed | null>(null)
  const [bulkAnchor, setBulkAnchor] = useState<Office | null>(null)

  const [savedFilters, setSavedFilters] = useState<SavedFilter[]>([])
  const [appliedId, setAppliedId] = useState<number | null>(null)

  // The name box, as each page mounts it; after a switch it takes focus.
  const nameBox = (el: HTMLInputElement | null) => {
    nameRef.current = el
    if (el && leaving.current && el !== leaving.current.box) {
      leaving.current = null
      el.focus()
    }
  }
  const { toast } = useToast()
  const { recentFilterCombos, update, theme } = useSettings()
  /** The Tags filter whenever `/me` says release1 or held-with-tags
   * (`tag_types`); every Tags branch below reads `tagsOn`; nothing else in
   * this file reads the switch. */
  const tagsOn = showsTagTypes(profile)
  // Search's side reads are kept per account (lib/searchReadCache.ts).
  const cacheScope = profile?.id ?? ''
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const routeHash = useLocation().hash
  const [appliedQuery, setAppliedQuery] = useState<string | null>(null)
  const [teachCounts, setTeachCounts] = useState<{ match: number; unknown: number } | null>(null)

  // The account's column picks for Every office (ui_prefs.search_columns).
  const { selected: selectedColumns, toggle: toggleColumn } = useSearchColumnPrefs()

  /* The view. An account that never chose opens on "By group" (the default);
     one that chose keeps its choice, and an old Organizations or Practices
     choice reads as "By group", an old Offices as "Every office". `picked`
     answers at once while the account write is in flight. */
  const { view: storedView, setView } = useSearchViewPref()
  const [picked, setPicked] = useState<ResultsView | null>(null)
  const storedRaw = profile?.ui_prefs?.search_group_by
  const preferred: ResultsView = picked
    ?? (full ? 'office' : storedRaw === undefined || storedRaw === null ? 'group' : storedView === 'office' ? 'office' : 'group')
  const view: ResultsView = preferred
  const orgView = !mapOn && view === 'group'
  const chooseView = (next: ResultsView) => {
    if (next === view) return
    setPicked(next)
    setView(next === 'group' ? 'organization' : 'office')
  }

  /* The layout: the account's
     own choice (`ui_prefs.search_layout`); one that never chose opens on
     List at a desk -- the Referral desk, one line per office -- and on
     Cards on a phone. Read here once and handed down, so a switch only
     changes the lists' `layout` prop: the same list element stays mounted
     and keeps which offices and groups are open. */
  const atDesk = useMediaQuery('(min-width: 47.5625rem)')
  /* A phone: the results are always phone cards, so the List | Cards
     switch leaves and the account's saved layout waits for a desk (nothing
     is written); every filter opens as the bottom sheet. Asked as its own
     query, the one the tour and the shell ask, so it is false where
     matchMedia is missing (a test) rather than the narrow branch. */
  const phone = useMediaQuery('(max-width: 47.5rem)')
  const defaultLayout: SearchLayout = atDesk ? 'list' : 'cards'
  const { layout: storedLayout, setLayout } = useSearchLayoutPref(defaultLayout)
  const layout: SearchLayout = phone ? 'cards' : storedLayout
  /* The lists draw the layout a beat behind the switch: the switch
     flips at once, and the 100-face redraw renders in the background
     (time-sliced), so no frame blocks on it. */
  const listLayout = useDeferredValue(layout)
  const chooseLayout = (next: SearchLayout) => setLayout(next)

  /**
   * Lite accounts can search, filter, export and copy -- everything that
   * helps someone at a desk with a patient in front of them -- but nothing
   * that feeds the review queue. A courtesy on top of the server's 403s.
   */
  const canSubmitChanges = hasRole(profile, 'staff')

  // The cards' view of `selectedId`. Mirrored before paint.
  const [selection] = useState(createSelectionStore)
  useLayoutEffect(() => { selection.set(selectedId) }, [selection, selectedId])

  // Stable, so the memoised cards keep their memo. The clicked card lights up
  // at once; opening the drawer is a transition, so it renders in slices.
  const selectOffice = useCallback((id: number) => {
    selection.set(id)
    startTransition(() => { setDirectoryRecord(null); setSelectedId(id); setDrawerOpen(true) })
  }, [selection])

  /** The opened office's foot: its own record in the drawer, with the Suggest a change form open. */
  const canSuggestOffice = canSubmitChanges
  const suggestOffice = useCallback((id: number) => {
    // With the drawer, in the background: set on its own in the click it
    // would redraw the whole page in one piece first (a 30 ms frame).
    startTransition(() => setEditOnLoad(id))
    selectOffice(id)
  }, [selectOffice])

  /** A group, place or person, in the same drawer. */
  const openDirectoryRecord = (kind: DirectoryKind, id: number) => {
    if (!Number.isSafeInteger(id) || id <= 0) return
    setDirectoryRecord({ kind, id })
    setDrawerOpen(true)
  }

  /**
   * The directory cards print plain links: `/directory/{kind}/{id}` for a
   * record and `/offices/{id}` for an office, so each also works as a full
   * page. Here a plain click opens the record in the drawer instead of
   * leaving the results. A modified click (a new tab) still navigates. Links
   * inside the open record panel are the panel's own, for its trail.
   */
  const onDirectoryLinkCapture = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const anchor = (e.target as HTMLElement).closest('a')
    if (!anchor) return
    const href = anchor.getAttribute('href') ?? ''
    const office = OFFICE_HREF.exec(href)
    if (office) {
      e.preventDefault()
      selectOffice(Number(office[1]))
      return
    }
    const record = DIRECTORY_HREF.exec(href)
    if (record && !anchor.closest('[data-directory-panel]')) {
      e.preventDefault()
      openDirectoryRecord(record[1] as DirectoryKind, Number(record[2]))
    }
  }

  const loadOptions = () => {
    // oxlint-disable-next-line react/set-state-in-effect -- clear stale error before the on-mount fetch of filter option lists
    setOptionsError('')
    // An API outage must not look like an empty list.
    const fail = () => setOptionsError('Some filter choices couldn’t be loaded.')
    api.listSpecialties().then(setSpecialties).catch(fail)
    readInsurancePlans<InsurancePlan[]>().then(setInsurancePlans).catch(fail)
    api.listPlaces().then((r) => setPlaceRows(r.options)).catch(fail)
    // Tags on reads the tag options; held reads the subspecialties.
    if (tagsOn) api.listSearchTags().then(setSearchTagOptions).catch(fail)
    else api.listSubspecialties().then(setSubspecialties).catch(fail)
    api.listSavedFilters().then(setSavedFilters).catch(() => {})
  }

  // Keyed on the tags switch, so the option lists
  // follow the switch when `/me` arrives after the mount fetch ran held. This
  // one fetch covers both mount and "Try again" — no second effect.
  useEffect(loadOptions, [tagsOn])

  /**
   * An old text location in the URL (a pasted link, an
   * open tab, a Recent entry applied) is asked of `/catalog/places?legacy=`
   * once and becomes the typed ids it maps to; the URL is then rewritten by
   * the write effect below. A failed read keeps the text, which the API still
   * answers.
   */
  const locationParam = searchParams.get('locations')
  const pendingLegacy = useMemo(
    () => (legacyFailed ? [] : legacyTexts(locationsFromParam(locationParam)).filter((t) => !(t in legacyMap))),
    [locationParam, legacyMap, legacyFailed],
  )
  const pendingKey = pendingLegacy.join('\u0000')
  useEffect(() => {
    if (!pendingKey) return undefined
    const asked = pendingKey.split('\u0000')
    let live = true
    api.listPlaces({ legacy: asked })
      .then((r) => {
        if (!live) return
        setLegacyMap((m) => ({ ...m, ...Object.fromEntries(asked.map((t) => [t, [...(legacyFor(r.legacy, t) ?? [])]])) }))
      })
      .catch(() => { if (live) setLegacyFailed(true) })
    return () => { live = false }
  }, [pendingKey])

  /* Browser Recents stored before this release hold text locations: they are
     converted once on load through the same legacy answer (settingsStorage
     never throws; a text with no answer stays). */
  const recentsRef = useRef(recentFilterCombos)
  useEffect(() => { recentsRef.current = recentFilterCombos }, [recentFilterCombos])
  const recentsConverted = useRef(false)
  useEffect(() => {
    if (recentsConverted.current) return
    recentsConverted.current = true
    const texts = recentLegacyLocations(recentsRef.current)
    if (texts.length === 0) return
    api.listPlaces({ legacy: texts })
      .then((r) => {
        const current = recentsRef.current
        const next = convertRecentLocations(current, r.legacy)
        if (next.some((c, i) => c !== current[i])) update({ recentFilterCombos: next })
      })
      .catch(() => {})
  }, [update])

  /**
   * The URL is the search. `insurances` stays plan ids (existing contract);
   * specialty and location use the picker values in the same comma-separated
   * shape. Garbage insurance ids are dropped. page_view still records the
   * route pattern only -- it never reads this string.
   */
  useEffect(() => {
    const insRaw = searchParams.get('insurances')
    if (insRaw && insurancePlans.length === 0 && !optionsError) return
    // An old text location waits for its legacy answer, so the text is
    // never searched and then searched again as ids.
    if (pendingLegacy.length > 0) return
    const spec = searchParams.get('specialty')?.trim()
    const nextSpec = spec ? [spec] : []
    const nextLocs = convertLegacyLocations(locationsFromParam(searchParams.get('locations')), legacyMap)
    const nextIns = namesFromInsuranceParam(insRaw, insurancePlans)
    // oxlint-disable-next-line react/set-state-in-effect -- URL is the search; state follows it, including back/forward
    setSpecialty((prev) => sameList(prev, nextSpec) ? prev : nextSpec)
    setLocations((prev) => sameList(prev, nextLocs) ? prev : nextLocs)
    setInsurances((prev) => sameList(prev, nextIns) ? prev : nextIns)
    setAppliedQuery(searchParams.toString())
  }, [searchParams, insurancePlans, optionsError, pendingLegacy, legacyMap])

  useEffect(() => {
    // Back and Forward can change both the view and the filters. Let the
    // incoming query reach the form before writing any edits back to it.
    if (appliedQuery !== searchParams.toString()) return
    if (searchParams.get('insurances') && insurancePlans.length === 0 && !optionsError) return
    const qs = searchQueryString(specialty, locations, insurances, insurancePlans)
    if (qs === searchParams.toString()) return
    // The fragment (the map page's view, ring and card) is kept.
    navigate({ search: qs, hash: routeHash }, { replace: true })
  }, [appliedQuery, specialty, locations, insurances, insurancePlans, optionsError, searchParams, navigate, routeHash])

  // "/" puts the cursor in the name box from anywhere that isn't a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return
      const t = e.target
      if (t instanceof HTMLElement) {
        const tag = t.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable) return
      }
      e.preventDefault()
      nameRef.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /** "Town or county": each option's label as the
   *  picker shows it (state or county added where a name repeats), kept for
   *  the Recent and Saved lines too. A value the list does not hold (old
   *  text, an id from another clinic's link) reads by `placeWord`. */
  const placeLabelMap = useMemo(() => placeLabels(placeRows), [placeRows])
  useEffect(() => { rememberPlaceLabels(placeLabelMap) }, [placeLabelMap])
  // The full page reads any U.S. place (map/placeIndex.ts): its names load
  // when the box is first used, or now when the address already holds one.
  const [placesVersion, setPlacesVersion] = useState(0)
  useEffect(() => (full ? onPlacesLoaded(() => setPlacesVersion((n) => n + 1)) : undefined), [full])
  useEffect(() => {
    if (!full) return
    for (const id of locations) {
      if (id.startsWith('zip:')) void loadZips(id[4])
      else if (isIndexId(id)) void loadPlaceIndex()
    }
  }, [full, locations])
  const placeName = useCallback((v: string) => {
    const census = full && isIndexId(v) && !placeLabelMap.has(v) ? placeById(v) : null
    return census ? placeLabel(census) : placeWord(v, placeLabelMap)
    // placesVersion: the names arrive after the page does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeLabelMap, full, placesVersion])
  /** The sample's own towns, each with its point from the place index, for "the nearest sample city". */
  const sampleTown = useMemo(() => {
    const byCity = new Map<string, string>()
    for (const p of placeRows) {
      if (p.kind !== 'town' || !/^town:\d{10}$/.test(p.id)) continue
      byCity.set('city:' + p.id.slice(5, 7) + p.id.slice(10), p.id)
      byCity.set(plainWords(p.label.replace(/,\s*[A-Z]{2}$/, '')) + '|' + p.state, p.id)
    }
    return byCity
  }, [placeRows])
  /** A place from the index as the search's location: the sample's own town where it is one. */
  const locationOf = useCallback((place: Place) =>
    place.kind === 'town' ? sampleTown.get(place.id) ?? sampleTown.get(place.key + '|' + place.state) ?? place.id : place.id, [sampleTown])
  // The phrase box's lists: the directory's own specialties, towns and counties, and plans.
  const phraseVocabulary = useMemo<PhraseVocabulary>(() => ({
    specialties: specialties.map((v) => v.value),
    places: placeRows.filter((p) => p.kind !== 'area').map((p) => ({ id: p.id, label: placeLabelMap.get(p.id) ?? p.label, state: p.state || undefined })),
    plans: insurancePlans.map((p) => p.name),
    ...(full ? {
      findPlace: (words: readonly string[], filler: ReadonlySet<string>) => {
        const found = findPlace(peekPlaceIndex(), words, filler)
        return found && { id: locationOf(found.place), from: found.from, to: found.to }
      },
      placeLabel: (id: string) => {
        const p = placeById(id)
        return p ? placeLabel(p) : undefined
      },
    } : {}),
    // placesVersion: read again once the place names arrive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [specialties, placeRows, placeLabelMap, insurancePlans, full, locationOf, placesVersion])

  /**
   * The age query in force. The box is read after the same 250ms pause the
   * name box takes, so typing "17" never searches for 1 on the way; a choice
   * applies at once. A refusal searches for no age and says why in words.
   */
  const [debouncedAge, setDebouncedAge] = useState({ text: '', unit: 'years' as AgeUnit })
  useEffect(() => {
    const t = setTimeout(() => setDebouncedAge({ text: ageText, unit: ageUnit }), 250)
    return () => clearTimeout(t)
  }, [ageText, ageUnit])
  const typedAge = parsePatientAge(ageText, ageUnit)
  const ageRefusal = typedAge && 'refusal' in typedAge ? typedAge.refusal : ''
  const ageQuery: AgeQuery | null = useMemo(() => {
    if (ageBand) return { ...BAND_RANGE[ageBand], label: AGE_BAND_LABEL[ageBand] }
    const parsed = parsePatientAge(debouncedAge.text, debouncedAge.unit)
    return parsed && !('refusal' in parsed) ? parsed : null
  }, [ageBand, debouncedAge])
  const ageFrom = ageQuery?.from
  const ageUnder = ageQuery?.under

  const hasFilters = Boolean(
    specialty.length || subspecialtyFilter.length || tagPicks.length || insurances.length ||
    locations.length || spanish || ageQuery || (mapOn && browseAll),
  )
  const hasActiveCriteria = Boolean(name.trim()) || hasFilters

  /**
   * The filter counts, on the empty directory
   * only. Every picker and chip shows how many offices it finds before any
   * criterion is on; once one is, every count goes (specialty and tags
   * included), so no count can disagree with the list -- the result line
   * and the fax header line carry the live count. Read under the page's own
   * standing toggles (Taking, its "or not recorded", Include closed), so
   * each count is exactly the list its option opens. A
   * read that fails draws no counts; the pickers work without them.
   *
   * Unknown is never counted as taking.
   * Under "Taking or not recorded" the route's Taking figure also holds the
   * offices nobody has asked, so the accepted-only figure is read beside it
   * (the same route with "or not recorded" off): the chip then says the
   * taking offices and the not-recorded ones under their own words ("Taking
   * new patients · 3 offices · 3 not recorded"), the two adding up to what
   * picking it shows, and the fax header line says the taking figure -- the
   * results line's own rule ("6 offices, 3 taking new patients").
   */
  const showCounts = !hasActiveCriteria
  const countsKey = `${newPatients ? 1 : 0}${showUnknown ? 1 : 0}${includeClosed ? 1 : 0}`
  const [filterCounts, setFilterCounts] = useState<{ key: string; counts: FilterCounts } | null>(null)
  const haveCountsFor = filterCounts?.key ?? ''
  useEffect(() => {
    if (!showCounts || haveCountsFor === countsKey) return undefined
    const controller = new AbortController()
    Promise.resolve()
      .then(() => api.directoryFilterCounts(
        { new_patients: newPatients, show_unknown: showUnknown, include_closed: includeClosed },
        { signal: controller.signal },
      ))
      .then((counts) => {
        if (controller.signal.aborted) return
        setFilterCounts({ key: countsKey, counts })
      })
      .catch(() => {})
    return () => controller.abort()
  }, [showCounts, haveCountsFor, countsKey, newPatients, showUnknown, includeClosed])
  const counts = showCounts && filterCounts?.key === countsKey ? filterCounts.counts : null
  /** The offices recorded as taking new patients, never the unknown ones: the
   *  answer's own `new_patients_taking`, one read (-1 when an older API leaves it out). */
  const takingCount = counts ? counts.new_patients_taking : null
  /** The offices "Taking or not recorded" adds that nobody has asked yet. */
  const notRecordedCount = counts && takingCount !== null && takingCount >= 0 && counts.new_patients >= 0 && showUnknown
    ? Math.max(0, counts.new_patients - takingCount)
    : 0

  /** Typing an age lets go of a choice; a choice empties the box. */
  const typeAge = (value: string) => { setAgeText(value); if (value.trim()) setAgeBand(null) }
  const chooseBand = (band: AgeBand) => {
    setAgeBand((current) => (current === band ? null : band))
    setAgeText('')
    setDebouncedAge({ text: '', unit: ageUnit })
  }
  const clearAge = useCallback(() => {
    setAgeText(''); setDebouncedAge({ text: '', unit: ageUnit }); setAgeBand(null)
  }, [ageUnit])

  /** The Taking chip: off, "Taking" or "Taking or not recorded". Turning it
   *  off puts the unrecorded choice back to its default, since that choice
   *  lives in this chip's menu now. */
  const toggleTaking = () => {
    if (newPatients) { setNewPatients(false); setShowUnknown(true) } else setNewPatients(true)
  }
  const chooseTaking = (value: string) => { setNewPatients(true); setShowUnknown(value === 'or-unrecorded') }

  /**
   * Name is a server filter, so it can't fire on every keystroke: it is read
   * after a 250ms pause.
   */
  const [debouncedName, setDebouncedName] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setDebouncedName(name.trim()), 250)
    return () => clearTimeout(t)
  }, [name])

  /* A ten-digit number in the Name box is an NPI: it goes to the people
     linked to offices at once (search_field=person reads an exact NPI). */
  const effectiveField: OfficeSearchField =
    searchField === 'provider_name' && /^\d{10}$/.test(debouncedName) ? 'person' : searchField

  // What the words in the name box say besides a name (search/nameOffer.ts). A phone or fax number and the notes are searched for themselves.
  const nameOffer = useMemo(
    () => (!full && (searchField === 'provider_name' || searchField === 'person') ? offerFor(debouncedName, phraseVocabulary, mapOn || hasFilters) : null),
    [full, searchField, debouncedName, phraseVocabulary, mapOn, hasFilters],
  )
  const offer = name.trim() ? nameOffer : null
  /** Sets the filters the words name, leaves the others as they are, and empties the name box. */
  const applyOffer = (f: PhraseFilters) => {
    setName(''); setDebouncedName('')
    if (f.specialty) setSpecialty([f.specialty])
    if (f.location) setLocations([f.location])
    if (f.plan) setInsurances([f.plan])
    if (f.spanish) setSpanish(true)
    if (f.children && ageBand !== 'child') chooseBand('child')
    if (f.taking) chooseTaking('taking')
    // The map lists every office taking new patients; the directory needs another filter first.
    if (mapOn && !namesAny({ ...f, taking: false })) setBrowseAll(true)
    // On a phone the keyboard goes away, so the offices show.
    if (phone) nameRef.current?.blur()
    else nameRef.current?.focus()
  }

  const pageSize = orgView ? GROUP_PAGE_SIZE : mapOn ? MAP_PAGE_SIZE : PAGE_SIZE
  /* Every office with a plan picked puts the confirmed offices first (`results`, below). Only the whole list can be put
     in that order, so it is asked for as the map asks, and its pages are cut here. */
  const wholeList = !orgView && !mapOn && insurances.length > 0
  const readSize = wholeList ? MAP_PAGE_SIZE : pageSize
  const readFrom = wholeList ? Math.floor(offset / MAP_PAGE_SIZE) * MAP_PAGE_SIZE : offset
  // Tags on sends `tags` (`type:name`); held sends `subspecialties`. Never both. Memoized: a fresh array each
  // render would re-fire the search effect below on every render.
  const tagWires = useMemo(
    () => (tagsOn && tagPicks.length ? picksToWire(tagPicks) : undefined),
    [tagsOn, tagPicks],
  )
  const everyTown: OfficeFilters = useMemo(
    () => ({
      name: debouncedName || undefined,
      // Only sent when there is something to search, so an idle selector never
      // shows up in the analytics record of which filters were used.
      search_field: debouncedName ? effectiveField : undefined,
      specialty: specialty[0] || undefined,
      insurances: insurances.length ? insurances : undefined,
      subspecialties: !tagsOn && subspecialtyFilter.length ? subspecialtyFilter : undefined,
      tags: tagWires,
      // The patient's age as a range in months.
      age_from_months: ageFrom,
      age_under_months: ageUnder,
      spanish: spanish || undefined,
      new_patients: newPatients || undefined,
      show_unknown: showUnknown,
      include_closed: includeClosed || undefined,
      sort: sortKey,
      direction: sortDir,
      limit: readSize,
      offset: readFrom,
    }),
    [debouncedName, effectiveField, specialty, insurances, tagsOn, subspecialtyFilter, tagWires, ageFrom, ageUnder, spanish, newPatients, showUnknown, includeClosed, sortKey, sortDir, readSize, readFrom],
  )
  /*
   * On the map, with a distance set, the one picked place is where the
   * distance is measured from, not a filter: an office just over the town's
   * line counts too. The search then goes out without the place and the page
   * keeps what lies within the distance. The server sends at most
   * MAP_PAGE_SIZE offices, so a search it had to cut short (`cut`) cannot
   * say what is near: the place filters it again, and the page says that
   * only that place is listed. The same where nothing says where the place
   * is, and where the offices' points could not be loaded.
   */
  const nearId = mapOn && mapHash.within !== null && locations.length === 1 && !locations[0].startsWith('state:') ? locations[0] : ''
  const placeCenter = usePlaceCenter(nearId)
  const [onlyPlace, setOnlyPlace] = useState<{ search: OfficeFilters; cut: boolean } | null>(null)
  const near = nearId !== '' && placeCenter !== null && onlyPlace?.search !== everyTown
  const filters: OfficeFilters = useMemo(
    () => (near || !locations.length ? everyTown : { ...everyTown, locations }),
    [near, locations, everyTown],
  )

  // Coordinates also drive the rail when the browser cannot draw a basemap.
  const listViaPerson = viaPerson !== '' && answeredFor === filters
  const pinsQuery = useMemo(
    () => (!mapOn || !hasActiveCriteria ? null : listViaPerson ? { ...filters, search_field: 'person' as const } : filters),
    [mapOn, hasActiveCriteria, listViaPerson, filters],
  )
  const mapPins = useMapPins(pinsQuery)
  if (near && answeredFor === everyTown && serverTotal > allResults.length) setOnlyPlace({ search: everyTown, cut: true })
  else if (near && (mapPins.status === 'error' || mapPins.status === 'nomap')) setOnlyPlace({ search: everyTown, cut: false })

  /**
   * The layer block's query: the same filters
   * as the office cards, less sort and paging -- the block is page 1 of its
   * own list. Fetched with /offices whenever a specialty is set, in Every
   * office only; By group shows these as nodes of its own tree.
   */
  const layerFilters: OfficeFilters = useMemo(
    () => ({
      name: debouncedName || undefined,
      search_field: debouncedName ? effectiveField : undefined,
      specialty: specialty[0] || undefined,
      insurances: insurances.length ? insurances : undefined,
      locations: locations.length ? locations : undefined,
      subspecialties: !tagsOn && subspecialtyFilter.length ? subspecialtyFilter : undefined,
      tags: tagWires,
      // No age: the layer route does not read one.
      spanish: spanish || undefined,
      new_patients: newPatients || undefined,
      show_unknown: showUnknown,
      include_closed: includeClosed || undefined,
    }),
    [debouncedName, effectiveField, specialty, insurances, locations, tagsOn, subspecialtyFilter, tagWires, spanish, newPatients, showUnknown, includeClosed],
  )
  const layerWanted = !mapOn && !orgView && hasActiveCriteria && Boolean(specialty[0])
  const layerKey = layerWanted ? JSON.stringify(layerFilters) : ''
  const [layerState, setLayerState] = useState<{ key: string; page: LayerMatchPage } | null>(null)
  useEffect(() => {
    if (!layerKey) return undefined
    const controller = new AbortController()
    // Wrapped, so a missing method is a rejection this catch owns: a failed
    // layer call never costs the office cards. A search moved on from is
    // cancelled, not left to hold a connection.
    Promise.resolve()
      .then(() => api.directoryLayerMatches(layerFilters, { signal: controller.signal }))
      .then((page) => { if (!controller.signal.aborted) setLayerState({ key: layerKey, page }) })
      .catch(() => { if (!controller.signal.aborted) setLayerState({ key: layerKey, page: { rows: [], total: 0 } }) })
    return () => controller.abort()
  }, [layerKey, layerFilters])
  const layerRows: LayerMatch[] = layerKey && layerState?.key === layerKey ? layerState.page.rows : []
  const layerTotal = layerKey && layerState?.key === layerKey ? layerState.page.total : 0
  const searchedSpecialty = specialty[0] ?? ''

  /** The search as Recent stores it: the band only, never the box's exact
   *  age -- this list lives in browser storage,
   *  often on a shared desk computer. */
  const currentCombo: RecentFilterCombo = useMemo(() => ({
    name: name.trim(),
    searchField,
    specialty,
    subspecialties: subspecialtyFilter,
    // Tags on records the tag picks as wires, so a
    // tags-only search is stored with its tags; held records none.
    ...(tagsOn && tagPicks.length ? { tags: picksToWire(tagPicks) } : {}),
    insurances,
    locations,
    ageBand,
    spanish,
    newPatients,
    showUnknown,
    includeClosed,
  }), [name, searchField, specialty, subspecialtyFilter, tagsOn, tagPicks, insurances, locations, ageBand, spanish, newPatients, showUnknown, includeClosed])

  /**
   * Records a Recent entry from the committed search, per browser.
   * Guarded on `debouncedName === name.trim()` as well: the moment a Recent
   * entry is applied, every setter fires at once and the name lags for 250ms;
   * recording then would store a hybrid nobody searched.
   */
  useEffect(() => {
    if (!hasActiveCriteria || debouncedName !== name.trim()) return
    const combo = currentCombo
    const comboHasCriteria = Boolean(
      combo.name || combo.specialty.length || combo.subspecialties.length || (combo.tags?.length ?? 0) > 0 ||
      combo.insurances.length || combo.locations.length || combo.ageBand || combo.spanish,
    )
    if (!comboHasCriteria) return
    const rest = recentFilterCombos.filter((c) => !sameCombo(c, combo))
    const next = [combo, ...rest].slice(0, MAX_RECENT_COMBOS)
    const unchanged = next.length === recentFilterCombos.length &&
      next.every((c, i) => sameCombo(c, recentFilterCombos[i]))
    if (!unchanged) update({ recentFilterCombos: next })
  }, [hasActiveCriteria, debouncedName, name, currentCombo, recentFilterCombos, update])

  const applyRecentCombo = (c: RecentFilterCombo) => {
    setName(c.name)
    setSearchField(c.searchField as OfficeSearchField)
    setSpecialty(c.specialty)
    // With tags on, an old entry's subspecialties
    // apply as `any` picks — tags on never sends `subspecialties`, so
    // filling that filter would show a set clause the search silently drops.
    // A tags entry applies its wires. Held is unchanged.
    if (tagsOn) {
      setSubspecialtyFilter([])
      const wires = c.tags ?? c.subspecialties.map((n) => `any:${n}`)
      setTagPicks(
        wires
          .map(parseTagWire)
          .filter((pick): pick is TagPick => pick !== null),
      )
    } else {
      setSubspecialtyFilter(c.subspecialties)
    }
    setInsurances(c.insurances)
    setLocations(c.locations)
    setAgeText('')
    setAgeBand(c.ageBand ?? null)
    setSpanish(c.spanish)
    setNewPatients(c.newPatients)
    setShowUnknown(c.showUnknown)
    setIncludeClosed(c.includeClosed)
  }

  /**
   * The criteria a record was reached under, handed to the record and the
   * bulk editor so "Edit all N" counts and edits only the sites this search
   * returned. Sort, paging and the name are left out.
   */
  const siblingFilters: OfficeFilters = useMemo(
    () => ({
      specialty: specialty[0] || undefined,
      insurances: insurances.length ? insurances : undefined,
      locations: locations.length ? locations : undefined,
      subspecialties: !tagsOn && subspecialtyFilter.length ? subspecialtyFilter : undefined,
      tags: tagWires,
      age_from_months: ageFrom,
      age_under_months: ageUnder,
      spanish: spanish || undefined,
      new_patients: newPatients || undefined,
      show_unknown: showUnknown,
    }),
    [specialty, insurances, locations, tagsOn, subspecialtyFilter, tagWires, ageFrom, ageUnder, spanish, newPatients, showUnknown],
  )

  const currentPayload: SavedFilterPayload = useMemo(
    () => {
      // With tags on, the saved payload gains `tags` (`type:name`). The
      // `SavedFilterPayload` type predates it, so the extra key rides a
      // narrow local shape. Held saves `subspecialties`.
      const withTags: SavedFilterPayload & { tags?: string[] } = {
        name, search_field: searchField,
        specialty, subspecialties: tagsOn ? [] : subspecialtyFilter, insurances, locations,
        // Saved searches keep the band only, never an exact age.
        age_band: ageBand,
        spanish, new_patients: newPatients, show_unknown: showUnknown,
        include_closed: includeClosed,
      }
      if (tagsOn && tagPicks.length) withTags.tags = picksToWire(tagPicks)
      return withTags
    },
    [name, searchField, specialty, tagsOn, subspecialtyFilter, tagPicks, insurances, locations, ageBand, spanish, newPatients, showUnknown, includeClosed],
  )

  /* Loading while a search is out, and while the rows on screen belong to
     the other view: a switch commits the new view with no rows for it a
     frame or two before its search starts, which would read as "No offices
     match" before the results arrive. */
  const loading = requestOut || (hasActiveCriteria && answeredOrgView !== orgView)

  const runSearch = () => {
    if (!hasActiveCriteria) {
      // oxlint-disable-next-line react/set-state-in-effect -- clear results when there are no active criteria to search with
      setAllResults([])
      setEntries([])
      setEntriesQuery(null)
      setServerTotal(0)
      setSiteTotal(0)
      setViaPerson('')
      setError('')
      setSelectedId(null)
      setDirectoryRecord(null)
      setDrawerOpen(false)
      setLoading(false)
      return undefined
    }
    // Cancelled when the search changes (another specialty, a page) or the
    // page closes: the stale request is dropped, not left to finish.
    const controller = new AbortController()
    let cancelled = false
    // In the background, as the answer is (below): set here, in the effect
    // that follows a pick's commit, these would redraw the whole page in one
    // piece -- a long frame after a pick.
    startTransition(() => {
      setLoading(true)
      setError('')
    })
    // Both routes take the same filter object and answer about the same
    // office match set; only the shape differs.
    type Page = { offices: Office[]; entries: DirectoryEntry[]; total: number; siteTotal: number }
    const read = { signal: controller.signal }
    const fetchPage = (f: OfficeFilters): Promise<Page> => orgView
      ? api.directorySearch(f, read).then((p) => ({ offices: [], entries: p.rows, total: p.total, siteTotal: p.siteTotal }))
      : api.listOffices(f, read).then((p) => ({ offices: p.rows, entries: [], total: p.total, siteTotal: p.total }))
    // "Find an office, practice or doctor by name": when no office, practice
    // or group has the name, the same term is tried on the people linked to
    // offices -- one more call, only on an empty answer.
    const canFallBack = filters.search_field === 'provider_name' && /\p{L}/u.test(filters.name ?? '')
    const query = fetchPage(filters).then((page) =>
      page.total === 0 && canFallBack
        ? fetchPage({ ...filters, search_field: 'person' }).then((p) => ({ ...p, person: p.total > 0 }))
        : { ...page, person: false },
    )
    query
      .then((page) => {
        if (cancelled) return
        // A transition, so a page of 100 cards renders in slices rather than
        // as one long frame; `loading` flips in the same commit, so the
        // empty state never shows for a frame before the cards.
        startTransition(() => {
          setAllResults(page.offices)
          setEntries(page.entries)
          setEntriesQuery(orgView ? (page.person ? { ...filters, search_field: 'person' } : filters) : null)
          setServerTotal(page.total)
          setSiteTotal(page.siteTotal)
          setViaPerson(page.person ? filters.name ?? '' : '')
          setAnsweredFor(filters)
          setAnsweredOrgView(orgView)
          setLoading(false)
        })
      })
      .catch((e) => {
        if (cancelled) return
        setError(e instanceof Error ? e.message : 'The search didn’t finish.')
        // The totals belong to the search that failed, not the one before it.
        setAllResults([])
        setEntries([])
        setEntriesQuery(null)
        setServerTotal(0)
        setSiteTotal(0)
        setViaPerson('')
        setAnsweredOrgView(orgView)
        setLoading(false)
      })
    return () => {
      cancelled = true
      controller.abort()
    }
  }

  // Only what changes the answer: the filters (which carry the plans, the age
  // range and the page) and the view.
  useEffect(runSearch, [filters, hasActiveCriteria, orgView])

  // Changing what you're filtering by puts you back on the first page;
  // changing the sort or the page does not. `view` too: a page holds 100
  // groups or 100 offices.
  // oxlint-disable-next-line react/set-state-in-effect -- changing filters (but not sort/page) should return to the first page
  useEffect(() => setOffset(0), [
    debouncedName, searchField, specialty, subspecialtyFilter, tagPicks, insurances, locations,
    ageFrom, ageUnder, spanish, newPatients, showUnknown, includeClosed, view,
  ])

  /* The offices this page shows. The search that brought them says which plans they were matched on, not the picks of
     this moment. A list the server cut short keeps the server's order: "confirmed first" would not be true of it. */
  const cutHere = !mapOn && answeredFor !== null && (answeredFor.limit ?? 0) > PAGE_SIZE
  const partOnly = cutHere && serverTotal > allResults.length
  const ordered = useMemo(() => cutHere && !partOnly
    ? confirmedFirst(allResults, answeredFor?.insurances ?? [], (answeredFor?.age_from_months ?? 0) >= BAND_RANGE.adult.from) : allResults,
  [cutHere, partOnly, answeredFor, allResults])
  // Past the offices at hand, the page that was there stays until the next ones arrive.
  const [lastFrom, setLastFrom] = useState(0)
  const pageFrom = offset - (answeredFor?.offset ?? 0), atHand = pageFrom >= 0 && pageFrom < ordered.length
  if (cutHere && atHand && pageFrom !== lastFrom) setLastFrom(pageFrom)
  const from = atHand ? pageFrom : lastFrom
  const results = useMemo(() => (cutHere ? ordered.slice(from, from + PAGE_SIZE) : ordered), [cutHere, ordered, from])
  const plansFirst = cutHere && !partOnly ? answeredFor?.insurances : undefined

  // What the map page lists (map/useListing.ts), for everything on this page that speaks of it.
  const mapPending = loading || (hasActiveCriteria && !error && answeredFor !== filters) || (near && placeCenter === undefined)
  // Every town's offices are shown only around a known center, and never a list the server cut short.
  const partial = answeredFor === everyTown && (near ? placeCenter === undefined : onlyPlace?.search === everyTown && filters !== everyTown)
  const mapOffices = mapOn && !partial ? results : NO_OFFICES
  const mapTotal = partial ? 0 : serverTotal
  const mapTown = locations.length === 1 && locations[0].startsWith('town:') ? placeName(locations[0]) : ''
  const nearPlace = useMemo<Near | undefined>(() => near && placeCenter ? {
    id: nearId,
    point: placeCenter.point,
    label: placeCenter.middle ? 'Middle of offices in ' + placeName(nearId) : placeName(nearId) + ' center',
    town: /^(town|own|city):/.test(nearId) ? { name: placeName(nearId), state: placeRows.find((p) => p.id === nearId)?.state ?? '' } : undefined,
  } : undefined, [near, nearId, placeCenter, placeName, placeRows])
  // Intake, page and sort changes preserve identifiers for offices already seen.
  const mapSession = JSON.stringify(pinsQuery && { ...pinsFilters(pinsQuery), new_patients: undefined, show_unknown: undefined, near: near ? [nearId, mapHash.within] : undefined })
  const mapOutlines = useMemo(() => outlineIds(locations), [locations])
  const listing = useListing({
    on: mapOn, offices: mapOffices, pins: mapPins, total: mapTotal, active: hasActiveCriteria, pending: mapPending,
    plans: insurances, town: mapTown, near: nearPlace, outlines: mapOutlines, session: mapSession, full,
  })

  // The layer block shows on page 1 only; later pages keep one line.
  const layerBlockShown = layerRows.length > 0 && offset === 0

  /** What Export writes: every view exports what the page shows, in its order,
   *  with Why listed and each picked plan's answer. By group reads those
   *  answers beside its own list, so the file waits for them. */
  const exportRows = async (): Promise<ExportRow[]> => {
    const plans = { names: insurances, fromList: fromListPlans() }
    if (orgView) {
      const facts = insurances.length && entriesQuery ? await readOfficeFacts(entriesQuery, cacheScope) : null
      return treeExportRows(entries, searchedSpecialty, plans, facts)
    }
    return listExportRows(mapOn ? listing.rows.map((r) => r.office) : results, layerBlockShown ? layerRows : [], searchedSpecialty, plans)
  }
  const exportable = orgView ? entries.length > 0
    : mapOn ? listing.ready && listing.rows.length > 0
    : results.length > 0 || layerBlockShown

  /** The Export button's steps, shared with the command palette's action. */
  const exportCurrent = async () => {
    try {
      const rows = await exportRows()
      exportCsv(rows, insurances)
      toast({ intent: 'positive', title: `Exported ${rows.length} ${plural(rows.length, 'office', 'offices')}` })
    } catch {
      toast({ intent: 'negative', title: 'Couldn’t export', body: 'The insurance answers didn’t load. Try again.' })
    }
  }

  /**
   * The command palette's per-page contract: open a record it found (in edit
   * mode when it came from "Suggest a change..."), and offer this page's own
   * actions.
   */
  usePaletteRegistration({
    openRecord: (o) => { setPaletteOffice(o); setEditOnLoad(null); selectOffice(o.id) },
    requestUpdate: canSubmitChanges
      ? (o) => { setPaletteOffice(o); setEditOnLoad(o.id); selectOffice(o.id) }
      : undefined,
    actions: exportable
      ? [{ id: 'export-csv', label: 'Export these results', icon: 'download', run: () => void exportCurrent() }]
      : [],
  })

  const clearAll = () => {
    // The name box's "Search by" is left alone: it is how the person is
    // searching, not one of the criteria being cleared.
    setName(''); setSpecialty([]); setInsurances([]); setLocations([]); setSubspecialtyFilter([]); setTagPicks([])
    clearAge(); setSpanish(false); setNewPatients(true); setShowUnknown(true); setBrowseAll(false)
    setIncludeClosed(false)
    setAppliedId(null)
  }

  const copySearch = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      toast({ intent: 'positive', title: 'Link to this search copied' })
    } catch {
      toast({ intent: 'negative', title: 'Couldn’t copy', body: 'Copying needs a secure connection.' })
    }
  }

  const applyPreset = (f: SavedFilter) => {
    const p = f.filters
    setName(p.name || '')
    setSearchField(p.search_field ?? 'provider_name')
    setSpecialty(p.specialty || [])
    // Tags on applies `tags` — an old filter with only `subspecialties`
    // loads as `any` picks under All. Held is unchanged.
    if (tagsOn) {
      setSubspecialtyFilter([])
      setTagPicks(
        payloadTagWires(p)
          .map(parseTagWire)
          .filter((pick): pick is TagPick => pick !== null),
      )
    } else {
      setSubspecialtyFilter(p.subspecialties || [])
    }
    setInsurances(p.insurances || [])
    setLocations(p.locations || [])
    // The band, from `age_band` or an old search's flags; both old flags together matched nothing, and are dropped
    // with one note.
    const { band, removedBoth } = savedAgeBand(p)
    setAgeText('')
    setAgeBand(band)
    if (removedBoth) toast({ intent: 'info', title: BOTH_AGES_NOTE })
    setSpanish(Boolean(p.spanish))
    // Absent on searches saved before Taking was on by default; on is what
    // those ran under. An explicit false was a deliberate choice.
    setNewPatients(p.new_patients !== false)
    setShowUnknown(p.show_unknown !== false)
    setIncludeClosed(Boolean(p.include_closed))
    setAppliedId(f.id)
  }

  const applied = savedFilters.find((f) => f.id === appliedId) ?? null
  // A typed age is never part of a saved search, so it always reads as a
  // change on top of one.
  const appliedModified = applied
    ? !samePayload(applied.filters, currentPayload) || Boolean(ageQuery && !ageBand)
    : false

  /** Deleting the applied search leaves the criteria but drops the name. */
  const handleFiltersChanged = (next: SavedFilter[]) => {
    setSavedFilters(next)
    if (appliedId !== null && !next.some((f) => f.id === appliedId)) setAppliedId(null)
  }

  /* The options with their empty-directory counts: plans by id,
     then name; a town or a county by its value. No count while a search is
     on, nor where the read sent none for that option. */
  const insuranceOptions = useMemo(
    () => insurancePlans.map((p) => (counts ? { value: p.name, count: countFor(counts.insurances, p.name, p.id) } : p.name)),
    [insurancePlans, counts],
  )
  /* Specialty's options with their counts: from the filter-counts read, never from `GET /specialties`, which
     counts every office whatever the page's toggles. Same rule as the rest:
     none while a search is on, none where the read sent none. */
  const specialtyOptions = useMemo(
    () => specialties.map((s) => {
      // "Usually referred by a specialist (...)" rides on the option as its
      // quiet second line (`hint`: always shown, muted, not only on the
      // highlighted row), in the
      // API's own words.
      const hint = referralOf(s)?.note
      if (counts) return { value: s.value, count: countFor(counts.specialties, s.value), ...(hint ? { hint } : {}) }
      return hint ? { value: s.value, hint } : s.value
    }),
    [specialties, counts],
  )
  /* What a word typed in the Specialty or Insurance picker means under another name: "counselor", "diabetes", "BCBS". */
  const meanings = useMemo(() => meaningsIn(specialties.map((v) => v.value), insurancePlans.map((p) => p.name)), [specialties, insurancePlans])
  const meantSpecialty = useCallback((typed: string) => choicesFor(typed, meanings.filter((m) => m.of === 'specialty')), [meanings])
  const meantPlan = useCallback((typed: string) => choicesFor(typed, meanings.filter((m) => m.of === 'plan')), [meanings])
  /* The referral note again, for the rows: the same catalog rows, looked up by id or name
     wherever a result row draws a specialty (SpecPlace). */
  const specialistLookup = useMemo(() => specialistNoteLookup(specialties, subspecialties), [specialties, subspecialties])
  /* The picker's counts: while nothing is searched, the
     filter-counts read's row for each option's id, under the page's toggles;
     an older answer without those rows falls back to the options' own. */
  const placeCounts = useMemo(() => {
    if (!counts) return null
    const m = new Map<string, number>()
    for (const r of counts.places ?? []) m.set(r.value, r.count)
    return m
  }, [counts])
  /* The segment's value reads each pick by its label; a value the list does
     not hold (old text) reads as typed. */
  const placeChoices = useMemo(() => {
    const known = new Set(placeRows.map((o) => o.id))
    return [
      ...placeRows.map((o) => ({ value: o.id, label: placeLabelMap.get(o.id) ?? o.label })),
      ...locations.filter((v) => !known.has(v)).map((v) => ({ value: v, label: placeName(v) })),
    ]
  }, [placeRows, placeLabelMap, locations, placeName])

  /** The filter bar's four pickers, in the bar's order: Specialty, Tags,
   *  Insurance, Town or county (the fifth, the age, is its own and last). */
  const fields: SentenceField[] = [
    {
      key: 'specialty', label: 'Specialty', icon: <Glyph name="practice" />,
      operators: [{ value: 'is', label: 'is', multiple: false }],
      // The count comes from the filter-counts read (specialtyOptions), not
      // from the specialties route: that one counts every office whatever the
      // page's standing toggles, so its number could disagree with the list
      // picking it opens; this one reads the toggles.
      options: specialtyOptions,
      placeholder: 'Type a specialty', hint: 'Pick one',
      values: specialty, onChange: setSpecialty,
      wholeWord: true, meant: meantSpecialty,
    },
    // Tags on renames the box to Tags ("Any tag" when empty) with the tag
    // picker's own content and segment value. The field key stays
    // `subspecialty`; held renders the Subspecialty box exactly.
    tagsOn
      ? {
        key: 'subspecialty', label: 'Tags', icon: <Glyph name="tag" />,
        operators: [{ value: 'all of', label: 'all of', multiple: true }],
        options: [],
        placeholder: 'Type a tag', any: 'Any tag',
        wide: true,
        values: tagPicks.map((p) => p.name),
        onChange: (names: string[]) => setTagPicks(tagPicks.filter((p) => names.includes(p.name))),
        picker: () => (
          // No counts: the tags route reads none of the toggles either.
          <TagFilterPicker options={searchTagOptions} picks={tagPicks} onChange={setTagPicks} showCounts={false} />
        ),
        valueNode: <TagSegmentValue picks={tagPicks} empty="Any tag" />,
      }
      : {
        key: 'subspecialty', label: 'Subspecialty', icon: <Glyph name="tag" />,
        operators: [{ value: 'all of', label: 'all of', multiple: true }],
        // No counts, as Specialty.
        options: subspecialties.map((s) => s.value),
        placeholder: 'Type a subspecialty, test or condition', any: 'Any',
        values: subspecialtyFilter, onChange: setSubspecialtyFilter,
      },
    {
      key: 'insurance', label: 'Insurance', icon: <Glyph name="id" />,
      operators: [{ value: 'any of', label: 'any of', multiple: true }],
      options: insuranceOptions,
      placeholder: 'Type a plan', hint: 'Pick one or more',
      values: insurances, onChange: setInsurances,
      meant: meantPlan,
    },
    {
      key: 'location', label: 'Town or county', icon: <Glyph name="pin" />,
      operators: [{ value: 'any of', label: 'any of', multiple: true }],
      options: placeChoices,
      placeholder: 'Type a town or county', any: 'Anywhere',
      values: locations, onChange: setLocations,
      // The one grouped picker (Areas, Counties, Towns).
      wide: true,
      picker: () => (
        <PlacePicker
          options={placeRows}
          value={locations}
          onChange={(next) => startTransition(() => setLocations(next))}
          counts={placeCounts}
          showCounts={counts !== null}
          hint="Pick one or more"
          autoFocus
        />
      ),
    },
  ]

  /** Every criterion in force, each with its own clear: Clear all shows
   *  while there is one, and a filter segment's clear button calls the
   *  clause of its key -- the same as choosing "Any" in its picker. */
  const clauses: FilterClause[] = useMemo(() => {
    const list: FilterClause[] = []
    const add = (key: string, on: boolean, onRemove: () => void) => { if (on) list.push({ key, field: key, onRemove }) }
    add('name', Boolean(name.trim()), () => setName(''))
    add('specialty', specialty.length > 0, () => setSpecialty([]))
    // The clause's key stays `subspecialty`; it clears
    // both the held filter and the tag picks.
    add('subspecialty', subspecialtyFilter.length > 0 || tagPicks.length > 0, () => { setSubspecialtyFilter([]); setTagPicks([]) })
    add('insurance', insurances.length > 0, () => setInsurances([]))
    add('location', locations.length > 0, () => setLocations([]))
    add('age', Boolean(ageQuery || ageText.trim()), clearAge)
    add('spanish', spanish, () => setSpanish(false))
    add('taking', !newPatients || !showUnknown, () => { setNewPatients(true); setShowUnknown(true) })
    add('closed', includeClosed, () => setIncludeClosed(false))
    return list
  }, [name, specialty, subspecialtyFilter, tagPicks, insurances, locations, ageQuery, ageText, spanish, newPatients, showUnknown, includeClosed, clearAge])

  /* The group line under each office in Every office comes on the office
     row itself (`group_name`): no second read. */

  /* The age section an office sits in (both views read the same sections), stable per age query so the cards keep their memo.
     With no age, Every office has a section for the offices confirmed for a picked plan and one for the rest;
     with neither, no sections at all. */
  const sectionOf = useMemo(
    () => (ageQuery ? (o: Office) => ageSectionOf(o, ageQuery)
      : plansFirst?.length ? (o: Office) => planSectionOf(o, plansFirst)
      : undefined),
    [ageQuery, plansFirst],
  )

  // A heading counts its offices in the whole list, not on this page.
  const sections = useMemo(() => (plansFirst?.length && sectionOf ? sectionPlaces(ordered, sectionOf) : undefined), [plansFirst, sectionOf, ordered])

  // The open record, whichever list holds it; the palette can open one the
  // current search never returned.
  const selectedOffice = results.find((o) => o.id === selectedId)
    ?? (paletteOffice?.id === selectedId ? paletteOffice : null)
  const selectedNodeName = useMemo(() => {
    if (selectedId === null) return undefined
    for (const e of entries) {
      if (e.office?.id === selectedId) return e.office.name
      for (const p of e.places) for (const o of p.offices) if (o.id === selectedId) return o.name
      for (const o of e.offices ?? []) if (o.id === selectedId) return o.name
    }
    return undefined
  }, [entries, selectedId])

  const toggleSort = (key: OfficeSortKey) => {
    if (key === sortKey) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else { setSortKey(key); setSortDir('asc') }
  }

  // Rows on screen, whichever shape they are in.
  const rowCount = orgView ? entries.length : results.length

  /**
   * Empty results that teach: one extra request without the plan, same
   * specialty and location. The teaching sentence only when those three filters
   * are exactly one each and every matching office fits the extra page.
   */
  useEffect(() => {
    const canTeach = rowCount === 0 && !loading && !error && hasActiveCriteria
      && specialty.length === 1 && locations.length === 1 && insurances.length === 1
    if (!canTeach) {
      // oxlint-disable-next-line react/set-state-in-effect -- drop stale teach counts when the empty-state contract no longer holds
      setTeachCounts(null)
      return
    }
    let cancelled = false
    const plan = insurances[0]
    api.listOffices({
      specialty: specialty[0],
      locations,
      show_unknown: true,
      new_patients: newPatients || undefined,
      include_closed: includeClosed,
      limit: 1000,
    }).then((page) => {
      if (cancelled) return
      if (page.total === 0 || page.total > page.rows.length) {
        setTeachCounts(null)
        return
      }
      const unknown = page.rows.filter((o) => {
        const status = o.insurance[plan]
        return status !== 'accepted' && status !== 'declined'
      }).length
      setTeachCounts({ match: page.total, unknown })
    }).catch(() => {
      if (!cancelled) setTeachCounts(null)
    })
    return () => { cancelled = true }
  }, [rowCount, loading, error, hasActiveCriteria, specialty, locations, insurances, includeClosed, newPatients])

  const paged = serverTotal > rowCount

  /* Enter in the name box takes the offer only where no office has the name. Pressed before the search has answered,
     it waits for the answer; more typing takes it back. */
  const enteredName = useRef('')
  const nameAnswered = debouncedName !== '' && debouncedName === name.trim() && !loading && answeredFor === filters && (!layerKey || layerState?.key === layerKey)
  const enterFilters = nameAnswered && rowCount === 0 && !layerBlockShown ? offer?.enter : null
  const enterName = () => {
    if (enterFilters) applyOffer(enterFilters)
    else if (!nameAnswered) enteredName.current = name.trim()
  }
  useEffect(() => {
    if (!nameAnswered) return
    if (enterFilters && enteredName.current === debouncedName) applyOffer(enterFilters)
    enteredName.current = ''
  // Once for each answer.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nameAnswered, debouncedName])
  // A mix of groups and offices with no group names both kinds. The split is
  // exact when every entry is on this page; the server's total does not split
  // by kind, so a paged mix reads the two kinds together. Counted the way
  // the tree draws: a kind:'group' entry with no group is neither drawn (a
  // `CompactGroups` null) nor counted.
  const { groups: groupsHere, offices: loneOffices } = resultCounts(entries)

  /* The result line and the fax header line say the count in one form ("9
     offices in 4 groups, 8 taking new patients"): the offices first, then where they sit, then how many take
     new patients -- the line adds that last part, the fax header line keeps
     to the first two. Taking is counted on the page itself, so it is said
     only while every result is on this page; a preview organization drops a
     zero, as its folder tabs do. No people count: it has no reliable total
     before a place opens. */
  const takingHere = useMemo(() => (orgView
    ? entries.reduce((n, e) => n + (e.kind === 'group' && e.group ? groupBandCounts(e).taking : pageRunCount([e]).taking), 0)
    : results.filter((o) => o.new_patients === 'accepted' && !o.is_closed).length), [orgView, entries, results])
  const preview = profile?.org?.purpose === 'demo'
  const officeCount = orgView ? siteTotal : serverTotal
  const sayTaking = !paged && officeCount > 0 && !(preview && takingHere === 0)
  /** "offices in 4 groups and 63 on their own": the noun after the count,
   *  shared by both lines; a `{ n }` part is a number (bold on the line). */
  const countNoun = (n: number): (string | { n: number })[] => {
    const offices = plural(n, 'office', 'offices')
    if (!orgView) return [offices]
    // Paged: the server's total counts groups and lone offices together, so
    // the line says the offices, then which of those entries this page
    // shows ("· showing 1–25 of 68 groups and offices on their own"), never
    // a bare "68 groups and offices" that reads as 68 groups.
    if (paged) return [offices]
    if (groupsHere === 0) return [`${offices} on ${n === 1 ? 'its' : 'their'} own`]
    const groups = [{ n: groupsHere }, ` ${plural(groupsHere, 'group', 'groups')}`]
    return loneOffices > 0
      ? [`${offices} in `, ...groups, ' and ', { n: loneOffices }, loneOffices === 1 ? ' on its own' : ' on their own']
      : [`${offices} in `, ...groups]
  }
  const boldParts = (parts: (string | { n: number })[]): ReactNode =>
    parts.map((p, i) => (typeof p === 'string' ? p : <N key={i}>{p.n.toLocaleString()}</N>))
  const found: ReactNode = !hasActiveCriteria || error
    ? null
    : loading
      ? 'Searching…'
      : (
        <>
          <N>{officeCount.toLocaleString()}</N> {boldParts(countNoun(officeCount))}
          {sayTaking && <>, <N>{takingHere.toLocaleString()}</N> taking new patients</>}
          {!orgView && layerTotal > 0 && <> · <N>{layerTotal.toLocaleString()}</N> {layerNoun(layerRows, layerTotal)}</>}
          {paged && <> · showing <N>{(offset + 1).toLocaleString()}–{(offset + rowCount).toLocaleString()}</N></>}
          {paged && orgView && <> of <N>{serverTotal.toLocaleString()}</N> groups and offices on their own</>}
        </>
      )

  const takingValue = showUnknown ? 'or-unrecorded' : 'taking'

  const emptyBody = teachCounts && teachCounts.match > 0
    ? emptyTeachBody(teachCounts.match, teachCounts.unknown)
    : newPatients && !showUnknown
      ? 'Only offices recorded as taking new patients are shown. Choose Taking or not recorded to add offices nobody has asked yet.'
      : newPatients
        ? 'This search includes offices with no intake information. Turn off Taking new patients to see the rest.'
        : 'Try removing a filter, or choosing a wider area.'

  /**
   * The empty result's way on:
   * each criterion the person could take off, with how many offices the
   * search shows without it. Each count is that very search, one filter
   * fewer, read with `limit: 1` for its total (the same route the list
   * reads, so it cannot disagree). Only a drop that brings an office back is
   * offered, and never the last criterion (that is the start page, not a
   * search). The directory explains how to turn off intake. The map can
   * also offer that removal with a count. Read only once this very
   * search has answered empty, through the route the view reads.
   *
   * With a distance set, the map offers what its own list can count
   * (map/useListing.ts), and one thing more: without the distance the place is
   * a filter again, so that count is the place's own.
   */
  const dropCandidates = useMemo(() => {
    if (!(answeredFor === filters && !loading && !error && hasActiveCriteria && !layerBlockShown)) return []
    // A count read, never a page: no sort, one row (as the teach read).
    const { sort: _sort, direction: _direction, ...rest } = filters
    void _sort
    void _direction
    const base: OfficeFilters = { ...rest, offset: 0, limit: 1 }
    if (mapOn && (listing.radius !== null || listing.area)) {
      return near && listing.ready && !listing.rows.length && !listing.wider && !listing.area
        ? [{ key: 'within', label: `Within ${listing.radius} mi`, filters: { ...base, locations }, onDrop: () => setMapHash({ within: null, card: [] }) }]
        : []
    }
    if (rowCount !== 0) return []
    const tagNames = tagsOn ? tagPicks.map((p) => p.name) : subspecialtyFilter
    const list: { key: string; label: string; filters: OfficeFilters; onDrop: () => void }[] = []
    const criteria = clauses.filter((c) => c.key !== 'taking' && c.key !== 'closed').length
    const add = (key: string, label: string, without: OfficeFilters, onDrop: () => void) => {
      if (!mapOn && criteria < 2) return
      list.push({ key, label, filters: { ...base, ...without }, onDrop: () => {
        if (mapOn && criteria === 1) setBrowseAll(true)
        onDrop()
      } })
    }
    for (const c of clauses) {
      if (c.key === 'name') add('name', `“${name.trim()}”`, { name: undefined, search_field: undefined }, c.onRemove)
      if (c.key === 'specialty') add('specialty', specialty[0] ?? 'Specialty', { specialty: undefined }, c.onRemove)
      if (c.key === 'subspecialty') {
        add('subspecialty', tagNames.length <= 2 ? tagNames.join(' and ') : `${tagNames.length} tags`, { subspecialties: undefined, tags: undefined }, c.onRemove)
      }
      if (c.key === 'insurance') add('insurance', insurances.length === 1 ? insurances[0] : `${insurances.length} plans`, { insurances: undefined }, c.onRemove)
      if (c.key === 'location') {
        add('location', locations.length <= 2 ? locations.map(placeName).join(' or ') : `${locations.length} towns or counties`, { locations: undefined }, c.onRemove)
      }
      if (c.key === 'age' && ageQuery) add('age', ageQuery.label, { age_from_months: undefined, age_under_months: undefined }, c.onRemove)
      if (c.key === 'spanish') add('spanish', 'Spanish spoken', { spanish: undefined }, c.onRemove)
    }
    if (mapOn && newPatients) {
      add('taking', 'Taking new patients', { new_patients: undefined, show_unknown: true }, toggleTaking)
    }
    return list
  // The clause removers are made fresh each render; the drops are keyed on
  // the search itself (`filters`) and the clauses.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answeredFor, rowCount, loading, error, hasActiveCriteria, layerBlockShown, filters, clauses, placeName, mapOn, newPatients, near, listing.radius, listing.area, listing.ready, listing.rows, listing.wider?.miles])
  const dropKey = JSON.stringify([orgView, listing.onlyTaking, dropCandidates.map((d) => [d.key, d.filters])])
  const [dropCounts, setDropCounts] = useState<{ key: string; counts: Record<string, number> } | null>(null)
  useEffect(() => {
    if (dropCandidates.length === 0) return undefined
    let cancelled = false
    // Offices in both views: By group's own route counts them as siteTotal.
    const count = (f: OfficeFilters) => (orgView
      ? api.directorySearch(f).then((p) => p.siteTotal)
      // The full map page's switch lists only the offices taking new patients: count those.
      : listing.onlyTaking ? api.listOffices({ ...f, limit: MAP_PAGE_SIZE }).then((p) => p.rows.filter(taking).length)
      : api.listOffices(f).then((p) => p.total))
    Promise.all(dropCandidates.map((d) => count(d.filters).then((n) => [d.key, n] as const, () => [d.key, 0] as const)))
      .then((pairs) => { if (!cancelled) setDropCounts({ key: dropKey, counts: Object.fromEntries(pairs) }) })
    return () => { cancelled = true }
  // dropKey stands for dropCandidates' content.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dropKey])
  const dropFilters: DropFilter[] = dropCounts?.key === dropKey
    ? dropCandidates
      .filter((d) => (dropCounts.counts[d.key] ?? 0) > 0)
      .map((d) => ({ key: d.key, label: d.label, count: dropCounts.counts[d.key], onDrop: d.onDrop }))
    : []

  /**
   * The empty search's heading: the search itself, in words ("No cardiology
   * office in Twin Lakes says it has Spanish spoken."). The office, what it is called, where it is and
   * for whom, then what none of them says.
   */
  const zeroHeadId = useId()
  const zeroWords = useMemo(() => {
    const lower = (t: string) => t.split(' ').map((w) => (w.length > 1 && w === w.toUpperCase() ? w : w.toLowerCase())).join(' ')
    const spec = specialty[0]?.trim() ?? ''
    const byPerson = effectiveField === 'person'
    const noun = byPerson ? 'doctor' : spec ? `${lower(spec)} office` : 'office'
    const quals: string[] = []
    if (debouncedName) quals.push(byPerson || effectiveField === 'provider_name' ? `named “${debouncedName}”` : `matching “${debouncedName}”`)
    const places = locations.map(placeName)
    if (places.length) quals.push(`in ${places.length <= 2 ? places.join(' or ') : `${places.length} towns or counties`}`)
    if (ageQuery) quals.push(`for ${ageQuery.label.toLowerCase()}`)
    const tagNames = tagsOn ? tagPicks.map((p) => p.name) : subspecialtyFilter
    const says: string[] = []
    if (insurances.length) says.push(`takes ${insurances.length <= 2 ? insurances.join(' or ') : `any of ${insurances.length} plans`}`)
    if (tagNames.length) says.push(`lists ${tagNames.length <= 2 ? tagNames.join(' and ') : `all ${tagNames.length} tags`}`)
    if (spanish) says.push('says it has Spanish spoken')
    const head = `No ${noun}${quals.length ? ` ${quals.join(' ')}` : ''}`
    return says.length ? `${head} ${says.join(' and ')}.` : `${head} matches this search.`
  }, [specialty, effectiveField, debouncedName, locations, placeName, ageQuery, tagsOn, tagPicks, subspecialtyFilter, insurances, spanish])

  /**
   * The fax header line:
   * the search in words and the live count after the shell's day and time.
   * "Searching…" with the green rule while a search runs; the problem in
   * words when one did not finish; nothing of the page's own before any
   * criterion is on (the line holds the day and the time).
   */
  const ring = mapOn && listing.radius !== null && (near || listing.origin) ? {
    miles: listing.radius,
    of: listing.moved ? 'the point you set' : near ? placeName(nearId) : listing.start?.middle ? 'the middle of the results' : 'its center',
  } : null
  const searchWordsLine = faxWords({
    name: debouncedName,
    byPerson: effectiveField === 'person',
    specialty: specialty[0] ?? '',
    tags: tagsOn ? tagPicks.map((p) => p.name) : subspecialtyFilter,
    insurances,
    // Around a place, the place only says where the distance starts.
    places: near && ring ? [] : locations.map(placeName),
    within: ring,
    age: ageQuery?.label ?? '',
    spanish,
    newPatients,
    showUnknown,
    includeClosed,
  })
  const faxCount = mapOn && !listing.capped ? listing.rows.length : officeCount
  // A distance is counted once the offices' points have arrived.
  const faxBusy = loading || (mapOn && listing.radius !== null && !listing.ready)
  /* The result line's own form, short: "9 offices in 4 groups" where every
     office is in a group on this page, else "72 offices" -- the line under
     the form says the rest, and the header keeps to one line. */
  const faxNoun = orgView && !paged && groupsHere > 0 && loneOffices === 0
    ? countNoun(faxCount).map((p) => (typeof p === 'string' ? p : p.n.toLocaleString())).join('')
    : plural(faxCount, 'office', 'offices')
  /* Before any criterion: the start in words, and the
     live count of the standing Taking toggle from the empty-directory read
     -- the same number its chip shows. Nothing more until that read lands. */
  const startTaking = takingCount !== null && newPatients && takingCount >= 0 ? takingCount : null
  const startSay: FaxLineSay = {
    words: startTaking === null
      ? 'Pick a specialty to start'
      : 'Pick a specialty to start, taking new patients',
    count: startTaking === null ? undefined : { n: startTaking, noun: plural(startTaking, 'office', 'offices') },
  }
  const faxSay: FaxLineSay | null = !hasActiveCriteria
    ? startSay
    : !searchWordsLine
    ? null
    : error
      ? { words: 'The search didn’t finish', problem: true }
      : { words: searchWordsLine, busy: faxBusy, count: faxBusy ? undefined : { n: faxCount, noun: faxNoun } }

  /** What kind each tag is, for the rows' tag shapes (the Tags filter's own
   *  list). A name the list does not type reads as a subspecialty -- the kind
   *  a held clinic's tags already read as -- never as a neutral dot. */
  const tagKinds: TagKinds = useMemo(() => ({
    kinds: new Map(searchTagOptions.flatMap((o) => (o.type ? [[o.value.trim().toLowerCase(), o.type] as const] : []))),
    fallback: 'subspecialty',
  }), [searchTagOptions])

  /** What the phone's folded form says is set, each the way its own cell or
   *  checkbox says it -- and, on a phone, each a chip with its own remove
   *  button ("Cardiology ×", "Taking new patients ×", then "Filters 2"). Removing one takes off that one value. */
  const without = <T,>(list: T[], v: T) => list.filter((x) => x !== v)
  const foldChips: FoldChip[] = [
    ...(name.trim() ? [{ key: 'name', label: `“${name.trim()}”`, onRemove: () => setName('') }] : []),
    ...specialty.map((v) => ({ key: `specialty:${v}`, label: v, onRemove: () => setSpecialty(without(specialty, v)) })),
    ...(tagsOn
      ? tagPicks.map((p) => ({ key: `tag:${p.name}`, label: p.name, onRemove: () => setTagPicks(tagPicks.filter((q) => q.name !== p.name)) }))
      : subspecialtyFilter.map((v) => ({ key: `sub:${v}`, label: v, onRemove: () => setSubspecialtyFilter(without(subspecialtyFilter, v)) }))),
    ...insurances.map((v) => ({ key: `insurance:${v}`, label: v, onRemove: () => setInsurances(without(insurances, v)) })),
    ...locations.map((v) => ({ key: `location:${v}`, label: placeName(v), onRemove: () => setLocations(without(locations, v)) })),
    ...(ageQuery ? [{ key: 'age', label: ageQuery.label, onRemove: clearAge }] : []),
    ...(newPatients ? [{ key: 'taking', label: 'Taking new patients', onRemove: toggleTaking }] : []),
    ...(spanish ? [{ key: 'spanish', label: 'Spanish spoken', onRemove: () => setSpanish(false) }] : []),
    ...(includeClosed ? [{ key: 'closed', label: 'Include closed offices', onRemove: () => setIncludeClosed(false) }] : []),
  ]

  /** Add an office before a search: Basic and up, never Lite or a card
   *  visitor (the same words the line under the results uses). */
  /*
   * A Master whose directory has no offices yet is offered their own spreadsheet from the first screen. The
   * hosted sample never is (its offices are invented); a read that fails offers nothing.
   */
  const [emptyDirectory, setEmptyDirectory] = useState(false)
  const isMaster = hasRole(profile, 'owner')
  useEffect(() => {
    if (!isMaster || DEMO || import.meta.env.MODE === 'sample' || typeof api.listImportState !== 'function') return
    let live = true
    api.listImportState()
      .then((state) => { if (live) setEmptyDirectory(state.can_load && state.offices === 0) })
      .catch(() => undefined)
    return () => { live = false }
  }, [isMaster])
  const loadSpreadsheet = emptyDirectory ? (
    <Button variant="primary" icon="file-text" onClick={() => navigate('/master?tab=spreadsheet')}>
      Load your spreadsheet
    </Button>
  ) : undefined

  const addBeforeSearch = canSubmitChanges ? (
    <>
      Can’t find the office you need?{' '}
      <button
        type="button"
        className="font-semibold text-[var(--accent)] hover:underline"
        onClick={() => setWizard({})}
        data-tour="add-office"
      >
        Add an office
      </button>
    </>
  ) : undefined
  const officeWizard = (
    <OfficeWizard
      open={wizard !== null}
      seed={wizard ?? undefined}
      onClose={() => setWizard(null)}
      onSubmitted={runSearch}
    />
  )

  /*
   * Recent, Saved and Save this search: in the page's title row, beside "Find an office",
   * with Save this search the one green button. The title row is the
   * shell's (`.page-head`), so the three are drawn into it. On a short
   * screen (768 tall or less at a desk) the title row leaves the screen and
   * they join the results bar instead -- as they do wherever no title row
   * is drawn (the page on its own, in a test). Save this search shows once
   * something is set: with no filter it would name nothing it could save.
   */
  const pageRef = useRef<HTMLElement>(null)
  const shortScreen = useMediaQuery('(min-width: 47.5625rem) and (max-height: 50rem)')
  const [headSlot, setHeadSlot] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    // The shell's title row is found once the page is in the document
    setHeadSlot(pageRef.current?.closest('main')?.querySelector<HTMLElement>(':scope > .page-head') ?? null)
  }, [])
  /* Not on a phone: there the three join the form's own tool row (the "More
     filters" and "Recent" line before a search; inside "Filters" once one is on), so the
     first screen is the form and then the results. */
  const toolsInHead = headSlot !== null && !shortScreen && !phone
  /* Every office's Sort and Columns: beside the count at a desk, in the
     phone's form tool row (once "Filters" is opened). */
  const everyOfficeTools = (
    <>
      {!orgView && hasActiveCriteria && !error && rowCount > 0 && (
        <EveryOfficeTools
          selectedColumns={selectedColumns}
          onToggleColumn={toggleColumn}
          activeInsurances={insurances}
          sortKey={sortKey}
          sortDir={sortDir}
          onSort={toggleSort}
        />
      )}
    </>
  )
  /* The tool rows. Recent is this browser's own list and only fills the
     form. */
  const searchTools = (
    <ToolRow
      actions={hasActiveCriteria ? (
        <SaveSearchButton
          filters={savedFilters}
          onChange={handleFiltersChanged}
          onApply={applyPreset}
          currentPayload={currentPayload}
          max={MAX_SAVED}
          appliedName={applied?.name}
          canSave={hasActiveCriteria}
          primary
        />
      ) : undefined}
      /* The finder's one "How do I…?" at a desk: the end of the tool row --
         Recent, Saved and Save this search -- on the title row, or beside
         Show results on a short screen. At the checkbox row's end it would
         take a row of its own wherever the checkboxes wrap (1024). A phone's is
         in the form's own tool row (below). */
      help={phone ? undefined : <HowDoI ids={mapReady ? SEARCH_AIDS_WITH_MAP : SEARCH_AIDS} align="end" />}
    >
      <div className="cr-tools-rs" data-tour="recent-saved">
        <RecentMenu
          combos={recentFilterCombos}
          isCurrent={(c) => hasActiveCriteria && sameCombo(c, currentCombo)}
          onApply={applyRecentCombo}
        />
        <SavedFilterMenu
          filters={savedFilters}
          onChange={handleFiltersChanged}
          onApply={applyPreset}
          appliedId={appliedId}
          currentPayload={currentPayload}
          max={MAX_SAVED}
          hasUnsavedChanges={appliedModified}
          onRevert={applied ? () => applyPreset(applied) : undefined}
        />
      </div>
    </ToolRow>
  )

  // Where the open office sits in Every office's list ("Office 3 of 62", the
  // phone's record page); none in By group.
  const recordAt = selectedId === null || orgView ? -1 : results.findIndex((o) => o.id === selectedId)
  const recordPosition = recordAt >= 0 ? { n: offset + recordAt + 1, total: Math.max(serverTotal, offset + results.length) } : null

  const intakeToggle = (
    <ToggleChip
      pressed={newPatients}
      onToggle={toggleTaking}
      menu={{
        ariaLabel: 'Which offices count as taking',
        title: 'Taking new patients',
        options: TAKING_OPTIONS,
        value: takingValue,
        onChange: chooseTaking,
      }}
    >
      {hasActiveCriteria && newPatients && showUnknown ? 'Taking new patients or not recorded' : 'Taking new patients'}
      {takingCount !== null && <ChipCount n={takingCount} />}
      {notRecordedCount > 0 && <ChipCount n={notRecordedCount} noun="not recorded" />}
    </ToggleChip>
  )

  const offerLine = offer && <OfferLine offer={offer} onPick={applyOffer} />
  const nameSearch = <NameBox ref={nameBox} value={name} onChange={setName} field={searchField} onField={setSearchField} offer={offerLine} onEnter={enterName} />

  if (mapOn) {
    const phraseCurrent: PhraseFilters = {
      specialty: specialty[0] ?? null, location: locations[0] ?? null, within: nearId ? mapHash.within : null,
      plan: insurances[0] ?? null, taking: mapHash.taking, spanish, children: ageBand === 'child',
    }
    const applyPhrase = (next: PhraseFilters, replace = false) => {
      // The box holds one of each: what it leaves as it was keeps every value the filters hold.
      const values = (held: string[], was: string | null, now: string | null) => now === was ? held : now ? [now] : []
      const qs = searchQueryString(values(specialty, phraseCurrent.specialty, next.specialty),
        values(locations, phraseCurrent.location, next.location), values(insurances, phraseCurrent.plan, next.plan), insurancePlans)
      const sameRing = next.location === phraseCurrent.location && next.within === phraseCurrent.within
      if (next.spanish !== spanish) setSpanish(next.spanish)
      if (next.children !== phraseCurrent.children) chooseBand('child')
      navigate({ search: qs, hash: formatMapHash({ ...mapHash, card: [], taking: next.taking, within: sameRing ? mapHash.within : next.within }) }, { replace })
    }
    const findOffices = (text: string) => api.listOffices({ name: text, search_field: 'provider_name', limit: 10 })
      .then((page): OfficeHit[] => page.rows.map((o) => ({ id: o.id, name: o.provider_name, detail: `${o.specialty} · ${o.location}`, location: o.town ?? o.location })))
    // An office picked by name opens on its own town's map, its card open: no other filter is left to hide it.
    const openOffice = (office: OfficeHit) => {
      setName(''); setSubspecialtyFilter([]); setTagPicks([]); clearAge(); setSpanish(false)
      // Without a town's id, the office's own text ("Milwaukee, WI") names it. A comma would make two places of it in the address.
      const [city, state = ''] = office.location.split(/,\s*/)
      const town = sampleTown.get(plainWords(city) + '|' + state) ?? city
      navigate({ search: searchQueryString([], [town], [], insurancePlans), hash: formatMapHash({ ...mapHash, card: [office.id], taking: false, within: null }) })
    }
    // A place with no sample offices: the map still goes there, and one line points to the nearest sample city.
    const here = locations.length === 1 && isIndexId(locations[0]) ? placeById(locations[0]) : null
    const nearest = here && (near || results.length === 0) && !mapPending ? [...sampleTown.entries()]
      .filter(([key]) => key.startsWith('city:'))
      .map(([key, town]) => ({ town, place: placeById(key) }))
      .filter((t): t is { town: string; place: Place } => t.place !== null)
      .map((t) => ({ ...t, miles: milesBetween(listing.moved && listing.origin || here, t.place) }))
      .sort((a, b) => a.miles - b.miles)[0] : undefined
    // Anything else the search asks for: the place may well have offices that do not match it.
    const narrowed = newPatients || listing.onlyTaking || clauses.some((c) => !['location', 'taking', 'closed'].includes(c.key))
    const emptyPlace = here && (near || results.length === 0) && !mapPending ? <div className="empty">
      No sample offices {near ? `match within ${mapHash.within} mi of` : narrowed ? 'match in' : 'in'} {listing.moved && near ? 'the point you set' : placeLabel(here)}.
      {!near && <button onClick={() => applyPhrase({ ...phraseCurrent, within: NEAR_MILES })}>Look within {NEAR_MILES} mi</button>}
      {nearest && <button onClick={() => applyPhrase({ ...phraseCurrent, location: nearest.town, within: null })}>
        Nearest sample city: {nearest.place.name}, {nearest.place.state} · {Math.round(nearest.miles).toLocaleString('en-US')} mi
      </button>}
    </div> : undefined
    return <>{officeWizard}<Suspense fallback={null}><MapDirectory
      theme={theme}
      onExit={() => switchTo(true)}
      offices={mapOffices}
      listing={listing}
      active={hasActiveCriteria}
      pending={mapPending}
      pins={mapPins}
      total={mapTotal}
      chips={full ? foldChips.filter(c => c.key !== 'taking').map(c => {
        // On the full page a removed chip is a step Back can undo, like a typed search.
        const [kind, value] = [c.key.slice(0, c.key.indexOf(':')), c.key.slice(c.key.indexOf(':') + 1)]
        const step = (spec: string[], locs: string[], ins: string[]) => () =>
          navigate({ search: searchQueryString(spec, locs, ins, insurancePlans), hash: formatMapHash({ ...mapHash, card: [], within: kind === 'location' ? null : mapHash.within }) })
        if (kind === 'specialty') return { ...c, onRemove: step(without(specialty, value), locations, insurances) }
        if (kind === 'location') return { ...c, onRemove: step(specialty, without(locations, value), insurances) }
        if (kind === 'insurance') return { ...c, onRemove: step(specialty, locations, without(insurances, value)) }
        return c
      }) : foldChips.filter(c => c.key !== 'taking')}
      town={mapTown}
      plans={insurances}
      near={nearPlace}
      only={near || !locations.length ? undefined : { places: locations.length > 2 ? 'the places you picked' : locations.map(placeName).join(' and '), cut: onlyPlace?.search === everyTown && onlyPlace.cut }}
      outlines={mapOutlines}
      session={mapSession}
      intakeToggle={intakeToggle}
      summary={faxSay}
      onBrowse={() => setBrowseAll(true)}
      onClear={clearAll}
      drop={dropFilters[0]}
      notice={<>
        {viaPerson && !mapPending && <p>No office or practice is named “{viaPerson}”. These are the offices where someone by that name works.</p>}
        {(error || optionsError) && <button onClick={error ? runSearch : loadOptions}>{error || optionsError} Try again</button>}
      </>}
      full={full}
      empty={emptyPlace}
      offer={offerLine}
      add={addBeforeSearch}
      maySuggest={canSubmitChanges}
      search={full ? <PhraseBox ref={nameBox} vocabulary={phraseVocabulary} current={phraseCurrent} moved={listing.moved} onApply={applyPhrase}
        findOffices={findOffices} onOffice={openOffice} placeId={locationOf} />
        : nameSearch}
      filters={<section ref={pageRef} aria-label="Search the directory" data-tour="finder">
        <FiltersSection fields={fields} clauses={clauses} sheet={phone}
          extra={<AgePicker ageText={ageText} ageUnit={ageUnit} ageBand={ageBand} ageQuery={ageQuery}
            refusal={ageRefusal} onType={typeAge} onUnit={setAgeUnit} onBand={chooseBand} onClear={clearAge} />}
          toggles={<FilterChips>
            {!full && intakeToggle}
            <ToggleChip pressed={spanish} onToggle={() => setSpanish(!spanish)}>Spanish spoken</ToggleChip>
            <ToggleChip pressed={includeClosed} onToggle={() => setIncludeClosed(!includeClosed)}>Include closed offices</ToggleChip>
          </FilterChips>}
        />
      </section>}
    /></Suspense></>
  }

  return (
    /* The capture handler only acts on a plain click of a directory record
       or office link, and every such link stays a real, focusable <a>. */
    <div className="page" onClickCapture={onDirectoryLinkCapture}>
      <DirectorySummary say={faxSay} />
      {mapReady && <Button onClick={() => switchTo(false)}>Show map</Button>}
      {toolsInHead && createPortal(searchTools, headSlot)}
      {/* The finder: the intake form -- the name box as its
          first cell, then Specialty, Tags, Insurance, Town or county and
          Patient's age, then the checkboxes with Clear all at their end.
          Lifted above the results so its pickers open over them; the
          results' own `isolate` (below) keeps their pinned bands from
          outranking it. */}
      <section
        ref={pageRef}
        aria-label="Search the directory"
        data-tour="finder"
        data-searching={hasActiveCriteria || undefined}
        className="relative z-[2] grid grid-cols-[minmax(0,1fr)] gap-3"
      >
        {optionsError && (
          <Alert
            intent="negative"
            actions={<Button size="sm" icon="refresh" onClick={loadOptions}>Try again</Button>}
          >
            {optionsError}
          </Alert>
        )}

        <FiltersSection
          lead={nameSearch}
          /* Tags beside Specialty -- the name, Specialty,
             Tags, Insurance, Town or county, then the age, the last cell. */
          fields={fields}
          extra={
            <AgePicker
              ageText={ageText}
              ageUnit={ageUnit}
              ageBand={ageBand}
              ageQuery={ageQuery}
              refusal={ageRefusal}
              onType={typeAge}
              onUnit={setAgeUnit}
              onBand={chooseBand}
              onClear={clearAge}
            />
          }
          clauses={clauses}
          onClearAll={clearAll}
          fold={!atDesk && hasActiveCriteria}
          foldSummary={foldChips.map((c) => c.label)}
          foldChips={phone ? foldChips : undefined}
          foldKeepsLead={Boolean(name.trim())}
          sheet={phone}
          tools={phone ? (
            <>
              {searchTools}
              {everyOfficeTools}
              {/* A phone's "How do I…?": the form's tool row, which shows
                  wherever the form does (a desk's is at the checkboxes'
                  end, below). 44 tall, as every target in that row. */}
              <HowDoI ids={mapReady ? SEARCH_AIDS_WITH_MAP : SEARCH_AIDS} className="min-h-[var(--ds-size-touch)]" />
            </>
          ) : undefined}
          toggles={
            <FilterChips>
              {intakeToggle}
              <ToggleChip pressed={spanish} onToggle={() => setSpanish(!spanish)}>
                Spanish spoken{counts && <ChipCount n={counts.spanish} />}
              </ToggleChip>
              {/* Include closed offices: the same words with or without a
                  criterion; before one, the count
                  of closed offices it adds follows, as its siblings' do. */}
              <ToggleChip pressed={includeClosed} onToggle={() => setIncludeClosed(!includeClosed)}>
                Include closed offices{counts && <ChipCount n={counts.include_closed} />}
              </ToggleChip>
            </FilterChips>
          }
        />
      </section>

      {/* The results bar (`.rd-bar`): the count in words, then
          the view switch (By group | Every office) and the layout switch
          (List | Cards); in Every office, Sort and Columns sit beside the
          count. The layout switch sits beside the view switch, never inside
          it (the tour's `results-view` cut-out holds only the view switch). On
          a short screen Recent, Saved and Save this search end the bar. On
          a phone the two switches share one line and wrap only when it has
          no room. */}
      <div className="cr-bar flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 px-1">
        {/* `relative`: on a phone the Sort and Columns panels position
            against this line, so both open inside the screen. */}
        <div className="relative flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2.5">
          <p className="text-[length:var(--fs-15)] text-[var(--muted)]" aria-live="polite" data-tour={found ? 'result-count' : undefined}>{found}</p>
          {/* On a phone Sort and Columns sit in the form's tool row. */}
          {!phone && everyOfficeTools}
        </div>
        <div className="cr-bar-r flex flex-wrap items-center gap-x-4 gap-y-2.5 max-[47.5rem]:w-full">
          {/* On a phone the switch asks for its one-row width beside
              "Show results" (basis auto) and grows into the line it
              shares with List | Cards; where that line has no room (390
              with 125 % text) it drops under the label, rather than
              folding "By group" over "Every office" inside its capsule. */}
          <div className="flex items-center gap-2.5 text-[length:var(--fs-13)] font-[650] text-[var(--muted)] max-[47.5rem]:flex-[2_1_auto] max-[47.5rem]:flex-wrap" data-tour="results-view" data-busy={loading || undefined}>
            {/* On a phone the label leaves (the switch keeps it as its
                name), so the two switches share one line above the results. */}
            <span className="cr-view-l max-[47.5rem]:hidden"><span>Show results</span></span>
            <SegmentedControl
              ariaLabel="Show results"
              options={VIEW_OPTIONS}
              value={view}
              onChange={(v) => chooseView(v as ResultsView)}
              className="max-[47.5rem]:flex-[1_1_auto] max-[47.5rem]:[&>button]:flex-1"
            />
          </div>
          {/* No List | Cards on a phone: its results are always cards. */}
          {!phone && (
            <div className="flex items-center max-[47.5rem]:flex-[1_1_auto]" data-tour="results-layout">
              <SegmentedControl
                ariaLabel="Layout"
                options={LAYOUT_OPTIONS}
                value={layout}
                onChange={(v) => chooseLayout(v as SearchLayout)}
                className="max-[47.5rem]:flex-1 max-[47.5rem]:[&>button]:flex-1"
              />
            </div>
          )}
          {!toolsInHead && !phone && searchTools}
        </div>
      </div>

      {viaPerson && !loading && (
        <p className="-mt-2 px-1 text-[length:var(--fs-14)] text-[var(--muted)]">
          No office or practice is named “{viaPerson}”. These are the offices where someone by that name works.
        </p>
      )}

      {/* Busy while the search is out: the tour waits on it for a step
          about the results rather than skipping the step.
          `isolate`: the results are their own stacking context. The group
          band (z 3) and the column header (z 4) pin inside it and compete
          only with each other; without it they would sit in the page's
          context and outrank the finder (z 2), so every filter dropdown
          would open under them. */}
      <TagKindsContext.Provider value={tagKinds}>
      <SpecialistNotesContext.Provider value={specialistLookup}>
      <PhoneFaceContext.Provider value={phone}>
      <div className="isolate grid grid-cols-[minmax(0,1fr)] gap-3.5" data-tour="results" aria-busy={loading || undefined}>
        {error && (
          <Alert
            intent="negative"
            title="The search didn’t finish"
            actions={<Button size="sm" icon="refresh" onClick={runSearch}>Try again</Button>}
          >
            {error}
          </Alert>
        )}

        {!hasActiveCriteria ? (
          /* Nothing loads until a filter applies -- deliberate. */
          <EmptyState
            icon="search"
            // A card visitor has no Saved menu: name only what is there.
            title={emptyDirectory ? 'Your directory has no offices yet.' : 'Pick a specialty to start, or open Recent or Saved.'}
            note={addBeforeSearch}
            action={loadSpreadsheet}
          >
            {emptyDirectory
              ? 'Load the spreadsheet of offices your clinic already keeps, or add offices one at a time.'
              : counts ? 'Each filter says how many offices it finds.' : null}
          </EmptyState>
        ) : loading && rowCount === 0 ? (
          // Reserves the list's height at the layout's pitch (a List row
          // 2.75rem, a closed card 9.4375rem), so nothing jumps when it lands.
          layout === 'list'
            ? <Skeleton rows={12} />
            : <Skeleton rows={6} rowHeight="9.4375rem" />
        ) : rowCount === 0 && !error && !layerBlockShown ? (
          /* The empty search: a gray folder tab that says nothing matches, the
             search in words as the heading, then each filter to take off
             with how many offices that brings back. With no such filter the
             line says why the list is empty (the Taking line, or the teaching
             sentence). Clear all stays in the form above; no green button
             here. Add an office ends it, Basic and up. */
          <section className="cr-empty" aria-labelledby={zeroHeadId} data-empty-search>
            <div className="cr-gband cr-empty-band">
              <span className="cr-ftab cr-loose" title="No offices match">
                <span className="cr-ftab-t">No offices match</span>
                <span className="cr-ftab-n" aria-hidden="true">0</span>
              </span>
            </div>
            <div className="cr-empty-body">
              <h2 id={zeroHeadId} className="cr-empty-h">{zeroWords}</h2>
              {offerLine && <p className="cr-empty-p">{offerLine}</p>}
              {/* The teaching sentence when it can be said (it names why);
                  otherwise the line over the buttons, or the
                  Taking line where no filter would bring an office back. */}
              <p className="cr-empty-p">
                {teachCounts && teachCounts.match > 0
                  ? emptyBody
                  : dropFilters.length > 0
                    ? 'Take one filter off to widen the search. Each button says how many offices it brings back.'
                    : emptyBody}
              </p>
              {dropFilters.length > 0 && (
                <p className="cr-empty-acts">
                  {dropFilters.map((f) => (
                    <Button
                      key={f.key}
                      variant="secondary"
                      icon="x"
                      onClick={f.onDrop}
                      aria-label={`Remove ${f.label}: ${f.count.toLocaleString()} ${plural(f.count, 'office', 'offices')}`}
                    >
                      {f.label}
                      <span className="n" aria-hidden="true">
                        &middot; <b>{f.count.toLocaleString()}</b> {plural(f.count, 'office', 'offices')}
                      </span>
                    </Button>
                  ))}
                </p>
              )}
            </div>
            {/* `.em-add`: the
                same line as under a list, Add an office as its link, and the
                hint under it -- not a button. */}
            {canSubmitChanges && (
              <div className="cr-empty-add">
                <p className="cr-addline">
                  Can’t find the office you need?{' '}
                  <button type="button" className="cr-addlink" onClick={() => setWizard({})} data-tour="add-office">
                    Add an office
                  </button>
                </p>
                <p className="cr-empty-hint">Give its name and town. It shows for everyone once it is checked.</p>
              </div>
            )}
          </section>
        ) : orgView ? (
          /* By group: a band per group
             over its offices, from GET /directory/search. One element for
             both layouts (no key on the layout), so a switch keeps what is
             open. */
          <SuggestOfficeContext.Provider value={canSuggestOffice ? suggestOffice : null}>
            <CompactGroups
              entries={entries}
              searched={searchedSpecialty}
              layout={listLayout}
              filters={entriesQuery ?? undefined}
              cacheScope={cacheScope}
              sectionOf={sectionOf}
              paged={paged}
            />
          </SuggestOfficeContext.Provider>
        ) : (
          <>
            {/* The layer block: above the office cards on
                page 1; one muted line on later pages. */}
            <LayerResults results={layerRows} searched={searchedSpecialty} firstPage={offset === 0} />
            {partOnly && Boolean(answeredFor?.insurances?.length) && (
              <p className="px-1 text-[length:var(--fs-14)] text-[var(--muted)]">
                More than {MAP_PAGE_SIZE.toLocaleString()} offices match, so the confirmed ones are not listed first. {locations.length ? 'Narrow the search' : 'Add a town'} to see them first.
              </p>
            )}
            {/* An office opens in place; its name is
                a link the page's capture docks as its record. */}
            {rowCount > 0 && (
              <SuggestOfficeContext.Provider value={canSuggestOffice ? suggestOffice : null}>
                <CompactOffices
                  offices={results}
                  layout={listLayout}
                  selectedColumns={selectedColumns}
                  activeInsurances={insurances}
                  searched={searchedSpecialty}
                  selection={selection}
                  sectionOf={sectionOf}
                  sections={sections}
                />
              </SuggestOfficeContext.Provider>
            )}
          </>
        )}

        {/* Not under the empty search (which ends with Add an office):
            nothing there to page, copy or export. */}
        {hasActiveCriteria && !error && !(loading && rowCount === 0) && !(rowCount === 0 && !layerBlockShown) && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="min-w-0">
              {serverTotal > pageSize && (
                <Pagination offset={offset} pageSize={pageSize} total={serverTotal} onOffsetChange={setOffset} />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2" data-tour="export">
              <Button variant="ghost" icon="copy" onClick={() => void copySearch()}>Copy this search</Button>
              {/* Offices, never groups, in both views. */}
              {exportable && (
                <Button icon="download" onClick={() => void exportCurrent()}>Export these results</Button>
              )}
            </div>
          </div>
        )}

        {canSubmitChanges && hasActiveCriteria && rowCount > 0 && (
          <p className="px-1 text-center text-[length:var(--fs-14)] text-[var(--muted)]">
            Can’t find the office you need?{' '}
            <button
              type="button"
              className="font-semibold text-[var(--accent)] hover:underline"
              onClick={() => setWizard({})}
              data-tour="add-office"
            >
              Add an office
            </button>
          </p>
        )}
      </div>

      </PhoneFaceContext.Provider>

      <BulkEditDrawer
        open={bulkAnchor !== null}
        anchor={bulkAnchor}
        /* The search's own criteria, so the editor holds exactly the sites the
           results showed. */
        siblingFilters={siblingFilters}
        onClose={() => setBulkAnchor(null)}
        onSubmitted={runSearch}
      />

      {officeWizard}

      {/* The record: beside the results, behind one hairline, no scrim -- the
          list stays readable and its cards stay clickable. Closing it leaves
          the office selected. On a phone it is its own page between the top
          and the phone bar, with Back to search (PhoneRecordSheet). */}
      <RecordHost
        phone={phone}
        open={drawerOpen && (selectedId !== null || directoryRecord !== null)}
        onClose={() => { setDrawerOpen(false); setDirectoryRecord(null) }}
        title={
          directoryRecord
            ? DIRECTORY_DRAWER_TITLE
            : selectedOffice?.provider_name ?? selectedNodeName ?? 'Office'
        }
        badge={selectedOffice && !directoryRecord ? <RecordPills office={selectedOffice} /> : undefined}
        subtitle={selectedOffice && !directoryRecord ? <RecordSubtitle office={selectedOffice} lookup={specialistLookup} /> : undefined}
        label={
          directoryRecord
            ? DIRECTORY_DRAWER_TITLE
            : [selectedOffice?.provider_name ?? selectedNodeName ?? 'Office', selectedOffice?.location].filter(Boolean).join(', ')
        }
        position={directoryRecord ? null : recordPosition}
      >
        {directoryRecord ? (
          <div data-directory-panel>
            <DirectoryRecordPanel
              key={`${directoryRecord.kind}-${directoryRecord.id}`}
              kind={directoryRecord.kind}
              id={directoryRecord.id}
              loaders={directoryApiLoaders}
            />
          </div>
        ) : selectedId && (
          /* On a phone the record prints its own title: the drawer's band
             is not there to print it. */
          <OfficeDetailPanel
            officeId={selectedId}
            showTitle={phone}
            onCopyToNewLocation={
              canSubmitChanges ? (o) => { setDrawerOpen(false); setWizard({ from: o }) } : undefined
            }
            onEditAllLocations={
              canSubmitChanges ? (o) => { setDrawerOpen(false); setBulkAnchor(o) } : undefined
            }
            siblingFilters={siblingFilters}
            editOnLoad={editOnLoad ?? undefined}
            onEditingChange={onRecordEditingChange}
          />
        )}
      </RecordHost>
      {/* The record in the drawer reads the same tag kinds as the rows, so
          its tags take their kinds' shapes. */}
      </SpecialistNotesContext.Provider>
      </TagKindsContext.Provider>
    </div>
  )
}
