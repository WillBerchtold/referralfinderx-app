import { easternTodayISO } from '../lib/dates'
import type { ChangeRequest, ChangeRequestPayload, ChangeRequestSiteIn, HistoryChange, InsuranceStatus, Office, OfficeAgesPatch } from '../lib/types'
import { fixtureProfile, fixtureTownText, historyEvents, offices, ref } from './fixtureData'

/**
 * What the API's approval writes (`approve_change_request`), done to the
 * sample offices for this visit: the request's values on every office it
 * names, a closing or reopening, a new office for each place it adds, and
 * the line in Directory history. The offices are replaced, not edited in
 * place, so a list already on screen draws the new ones.
 */

const STATUS_FIELDS = new Set(['new_patients', 'pedi', 'spanish'])
const TEXT_FIELDS = new Set(['provider_name', 'specialty', 'subspecialty', 'location', 'region', 'phone', 'fax', 'booking_delay', 'notes', 'website', 'address_line'])
/** Keys that are neither a field of the office nor an answer about a plan. */
const OTHER_KEYS = new Set(['specialties', 'locations', 'town', 'place', 'age_ranges', 'age_ranges_cleared', 'group_name', 'group_website', 'same_group_office_id'])

/** Clear of every other sample id. */
let nextOfficeId = 98001

const blank = (): Office => ({
  id: nextOfficeId++, provider_name: 'New office', specialty: '', subspecialty: '', location: '', region: '', phone: '', fax: '',
  new_patients: 'unknown', pedi: 'unknown', spanish: 'unknown', booking_delay: '', notes: '', website: '',
  is_closed: false, closure: null, updated_at: null, verified_at: null, verified_by: null,
  insurance: {}, insurance_verified: null, custom: {}, created_at: new Date().toISOString(),
})

/** The payload with the reviewer's corrections in it: a value it already has, or one site's town or county. */
function corrected(payload: ChangeRequestPayload, remap: Record<string, string>): ChangeRequestPayload {
  const next = { ...payload }
  const sites = Array.isArray(next.locations) ? next.locations.map((s) => ({ ...(s as object) }) as Record<string, string>) : null
  for (const [key, value] of Object.entries(remap)) {
    const site = /^locations\.(\d+)\.(\w+)$/.exec(key)
    if (site && sites?.[Number(site[1])]) sites[Number(site[1])][site[2]] = value
    else if (key in next) next[key] = value
  }
  return sites ? { ...next, locations: sites as unknown as ChangeRequestSiteIn[] } : next
}

/** `office` with the payload's values, those values as Directory history lists them, and how many of them are new. */
function written(office: Office, payload: ChangeRequestPayload, setAges: (office: Office, body: OfficeAgesPatch) => void): { office: Office; changes: HistoryChange[]; changed: number } {
  const next: Office = { ...office, insurance: { ...office.insurance }, updated_at: new Date().toISOString() }
  const changes: HistoryChange[] = []
  let changed = 0
  const say = (field: string, kind: HistoryChange['kind'], after: string, before: string | undefined) => {
    changes.push({ field, kind, after, current: after, still_applies: true })
    if (after !== before) changed++
  }
  // A town picked from the list is stored in the list's own words ("Milwaukee, WI"), whatever text came with it.
  const town = fixtureTownText(payload.place) ?? fixtureTownText(payload.town)
  if (town) next.region = town.region
  for (const [key, value] of Object.entries(town ? { ...payload, location: town.location } : payload)) {
    if (OTHER_KEYS.has(key) || typeof value !== 'string') continue
    if (STATUS_FIELDS.has(key) || TEXT_FIELDS.has(key)) {
      Object.assign(next, { [key]: value })
      say(key, 'field', value, String(office[key as keyof Office] ?? ''))
    } else {
      next.insurance[key] = value as InsuranceStatus
      say(key, 'insurance', value, office.insurance[key] ?? 'unknown')
    }
  }
  const names = payload.specialties as string[] | undefined
  if (names?.length) next.specialties = names.map((name, i) => ({ name, main: i === 0 }))
  else if (typeof payload.specialty === 'string') delete next.specialties
  if (Array.isArray(payload.age_ranges)) {
    setAges(next, { age_ranges: payload.age_ranges, ...(payload.age_ranges_cleared ? { age_ranges_cleared: true } : {}) } as OfficeAgesPatch)
    say('age_ranges', 'ages', next.ages_text ?? '', office.ages_text)
  }
  return { office: next, changes, changed }
}

/** Applies a pending request to the sample offices and returns it as the API does once approved. */
export function approveInFixture(cr: ChangeRequest, remap: Record<string, string>, setAges: (office: Office, body: OfficeAgesPatch) => void): ChangeRequest {
  const at = new Date().toISOString()
  const payload = corrected(cr.payload, remap)
  const text = (key: string) => typeof payload[key] === 'string' ? payload[key] : ''
  let touched: Office[] = []
  let changes: HistoryChange[] = []
  let changed = cr.change_type === 'update' || cr.change_type === 'bulk_update' ? 0 : cr.changed_count
  const closedOn = text('closed_on') || easternTodayISO()
  const ahead = closedOn > easternTodayISO()

  if (cr.change_type === 'add_office' || cr.change_type === 'add_offices') {
    const sites = Array.isArray(payload.locations) ? payload.locations as unknown as ChangeRequestPayload[] : [{}]
    for (const site of sites) {
      const made = written(blank(), { ...payload, ...site }, setAges)
      touched.push(made.office)
      changes = made.changes
    }
    offices.push(...touched)
  } else {
    for (const id of cr.office_ids.length ? cr.office_ids : [cr.office_id]) {
      const i = offices.findIndex((o) => o.id === id)
      if (i < 0) continue
      if (cr.change_type === 'close_office') {
        offices[i] = ahead ? { ...offices[i], closing_on: closedOn } : {
          ...offices[i], is_closed: true,
          closure: { closed_on: closedOn, reason: text('reason'), notes: text('notes'), successor_office_id: null, recorded_by: fixtureProfile.display_name, recorded_at: at },
        }
      } else if (cr.change_type === 'reopen_office') offices[i] = { ...offices[i], is_closed: false, closure: null }
      else {
        const made = written(offices[i], payload, setAges)
        offices[i] = made.office
        changes = made.changes
        changed = (changed ?? 0) + made.changed
      }
      touched = [...touched, offices[i]]
    }
  }

  const adds = cr.change_type.startsWith('add_')
  historyEvents.unshift({
    id: `hist-${cr.id}`, change_type: cr.change_type, outcome: 'approved', submitted_at: cr.created_at, decided_at: at,
    submitted_by: cr.submitted_by, decided_by: fixtureProfile.display_name, summary: cr.changes_summary,
    offices: touched.map(ref), office_count: touched.length, changes,
    sites: adds ? touched.map(({ location, region }) => ({ location, region })) : [],
    closure: cr.change_type === 'close_office'
      ? { closed_on: closedOn, reason: text('reason'), notes: text('notes'), successor_office_id: null, takes_effect_on: ahead ? closedOn : null }
      : null,
    rejection_reason: '',
  })
  return {
    ...cr, payload, status: 'Approved', processed_by: fixtureProfile.display_name, processed_at: at,
    affected: [], new_values: [], proposed_ages: [], offices: touched.map(ref), changed_count: changed,
    ...(adds ? { office_id: touched[0]?.id ?? null, office_ids: cr.change_type === 'add_offices' ? touched.map((o) => o.id) : [] } : {}),
  }
}
