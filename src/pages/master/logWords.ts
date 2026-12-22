import { ROLE_LABEL } from '../../lib/roles'
import type { Role } from '../../lib/types'
import { APP_NAME } from '../../lib/appName'

/**
 * The Logs tab in plain words: event keys map to words, and details render as
 * label/value lines, not JSON.stringify. One entry per event the API logs; the key itself
 * stays the filter's value and the CSV's column, only the screen reads words.
 * An event this map has not met yet still reads as words (see `eventWords`).
 */
export const EVENT_WORDS: Record<string, string> = {
  // Everyday use
  'npi.lookup': 'Looked up an NPI',
  'docs.opened': 'Opened a guide',
  'phi.swept': 'Daily check removed patient info',
  // People and sign-in
  'user.created': 'Added an account',
  'user.deleted': 'Removed an account',
  'user.role_changed': 'Changed an access level',
  'user.renamed': 'Changed a username',
  'user.disabled': 'Disabled an account',
  'user.enabled': 'Re-enabled an account',
  'user.password_reset': 'Reset a password',
  'user.password_reset_requested': 'Asked for a password reset email',
  'user.sessions_revoked': 'Signed an account out everywhere',
  'user.signed_out_everywhere': 'Signed out on every device',
  'user.mfa_reset': 'Reset two-step sign-in',
  'user.breakglass': `Lockout fix by ${APP_NAME}`,
  'user.acting_role_raised': 'Raised the level someone works as',
  'user.acting_role_lowered': 'Lowered the level someone works as',
  // Records and review
  'change_request.approved': 'Approved a suggested change',
  'change_request.rejected': 'Turned down a suggested change',
  'snapshot.restored': 'Put back an earlier version',
  'directory.list_loaded': 'Loaded a spreadsheet of offices',
  'directory.list_exported': 'Downloaded the list of offices',
  'office.edited': 'Edited an office',
  'office.verified': "Confirmed an office's details",
  'ages.seeded': 'Filled in ages from notes',
  'ages.seed_reversed': 'Undid ages filled in from notes',
  'npi.association_verified': 'Confirmed an NPI match',
  'docs.published': 'Published a guide',
  // Admin
  'phi_review.viewed': 'Ran the patient info check',
  'logs.exported': 'Exported the log',
  'organization.map_switched': 'Turned the map on or off',
  // Teams and tickets
  'team.created': 'Created a team',
  'team.updated': 'Changed a team',
  'team.archived': 'Archived a team',
  'team.ceiling_changed': "Changed a team's top access level",
  'team.member_added': 'Added someone to a team',
  'team.member_removed': 'Took someone off a team',
  'team.lead_changed': 'Changed a team lead',
  'ticket_route.changed': 'Changed where tickets go',
  'ticket.status_changed': "Changed a ticket's status",
  'ticket.escalated': 'Passed a ticket up',
  'ticket.taken': 'Took a ticket',
  'ticket.assigned': 'Gave a ticket to someone',
  'ticket.released': 'Let go of a ticket',
  'ticket.moved': 'Moved a ticket to another team',
  'ticket.category_changed': "Changed a ticket's kind",
  'ticket.sent_to_vendor': 'Asked for a name to be added',
  // Sign-in, and older names the log may still hold
  'auth.sign_in': 'Signed in',
  'auth.sign_out': 'Signed out',
  'office.created': 'Added an office',
  'office.updated': 'Updated an office',
  'office.closed': 'Closed an office',
  'ticket.created': 'Opened a ticket',
  'ticket.resolved': 'Resolved a ticket',
}

/** "team.member_added" -> "Team member added": sentence case, no dots or
 *  underscores, for an event the map above does not know yet. */
function humanise(key: string): string {
  const words = key.replace(/[._]+/g, ' ').trim()
  return words ? words[0].toUpperCase() + words.slice(1) : key
}

export function eventWords(key: string): string {
  return EVENT_WORDS[key] ?? humanise(key)
}

/** What each `details` key is called on screen. */
const DETAIL_WORDS: Record<string, string> = {
  result_count: 'Results',
  filters_used: 'Filters',
  grouped: 'Grouped',
  zero_result: 'Found nothing',
  duration_ms: 'Took',
  specialty_id: 'Specialty',
  insurance_ids: 'Plans',
  town_ids: 'Towns',
  office_id: 'Office',
  row_count: 'Rows',
  route: 'Page',
  step: 'Step',
  sites: 'Locations',
  payer: 'Insurer',
  plan: 'Plan',
  service: 'Service',
  rule_id: 'Rule',
  mode: 'Looked up by',
  matched: 'Found',
  source: 'Where',
  field: 'Field',
  ref_id: 'Reference',
  rules: 'Looked like',
  subject_id: 'Account',
  user_id: 'Account',
  role: 'Access level',
  old_role: 'Level before',
  new_role: 'Level after',
  previous_role: 'Level before',
  username: 'Username',
  previous_username: 'Username before',
  team_id: 'Team',
  from_team_id: 'From team',
  to_team_id: 'To team',
  ticket_id: 'Ticket',
  request_id: 'Suggested change',
  version: 'Version',
  reason: 'Reason',
  fields: 'Fields',
  category: 'Kind',
  source_id: 'Source',
  previous: 'Before',
  current: 'Now',
  is_lead: 'Team lead',
  enabled: 'Turned on',
  ceiling: 'Top access level',
  status: 'Status',
  count: 'How many',
  doc_id: 'Job aid',
  map_view: 'Map',
  was: 'Before',
  lookups: 'Offices placed from their addresses',
}

export function detailWords(key: string): string {
  return DETAIL_WORDS[key] ?? humanise(key.replace(/_ids?$/, ''))
}

/** Values the server writes as keys: the daily check's rules. */
const VALUE_WORDS: Record<string, string> = {
  ssn: 'Social Security number',
  ssn_pattern: 'Social Security number',
  dob: 'Date of birth',
  dob_pattern: 'Date of birth',
  mrn: 'Medical record number',
  'member-id': 'Member ID',
  'patient-name': 'Patient name',
  free_text_name: 'Patient name',
  ticket_message: 'A ticket message',
  ticket_subject: 'A ticket subject',
}

/** Where the daily check found patient info (`phi.swept`'s `source`, the
 *  table and column the daily check names), as the thing a person
 *  typed it into. */
const SOURCE_WORDS: Record<string, string> = {
  'offices.notes': 'An office note',
  'personal_notes.text': 'A personal note',
  office_closures: 'A closed office’s details',
  'office_custom_values.value': 'A clinic field on an office',
  'change_requests.changes_summary': 'A suggested change',
  'change_requests.rejection_reason': 'A reason for turning down a change',
  'support_tickets.subject': 'A ticket subject',
  'ticket_messages.body': 'A ticket message',
  snapshots: 'An earlier version of an office',
  copy: 'A copy of something already cleared',
  // Where the map's switch was turned (`organization.map_switched`).
  app: 'Master settings',
  admin_command: 'The server’s admin command',
}

/** `phi.swept`'s `field`: the column's own name, in words. */
const FIELD_WORDS: Record<string, string> = {
  notes: 'Notes',
  note: 'A note',
  text: 'Text',
  value: 'Value',
  subject: 'Subject',
  body: 'Message',
  reason: 'Reason',
  changes_summary: 'Summary of the change',
  rejection_reason: 'Reason for turning it down',
  display_name: 'Name',
  'details.subject': 'Subject',
  ticket_message: 'A ticket message',
  ticket_subject: 'A ticket subject',
}

/** A source the map above has not met: its table's first part, in words
 *  ("snapshots.data" reads as the record it came from). */
function sourceWords(value: string): string {
  if (value in SOURCE_WORDS) return SOURCE_WORDS[value]
  const [table] = value.split('.')
  return SOURCE_WORDS[table] ?? humanise(value)
}

const isRole = (v: unknown): v is Role => typeof v === 'string' && v in ROLE_LABEL

/**
 * One value as a short line of words. Account ids resolve to the person's
 * name when the clinic's user list knows them; roles read as their level;
 * a list joins with commas; a nested object reads as "Name: value" pairs.
 */
export function detailValue(
  key: string,
  value: unknown,
  nameFor: (id: string) => string | null = () => null,
): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (key === 'duration_ms' && typeof value === 'number') {
    return value < 1000 ? `${value} ms` : `${(value / 1000).toFixed(1)} s`
  }
  if (typeof value === 'number') return value.toLocaleString()
  if (typeof value === 'string') {
    // The daily check's table.column ("offices.notes"); other events' own
    // `source` words pass through below.
    if (key === 'source' && (value in SOURCE_WORDS || value.includes('.'))) return sourceWords(value)
    if (key === 'field') return FIELD_WORDS[value] ?? humanise(value)
    if (/role|ceiling|previous|current/.test(key) && isRole(value)) return ROLE_LABEL[value]
    if (/(^|_)(subject|user)_id$/.test(key)) return nameFor(value) ?? value
    if (value in VALUE_WORDS) return VALUE_WORDS[value]
    // A bare snake_case key ("front_desk") reads as words; free text,
    // routes and ids pass through as they are.
    if (/^[a-z]+(_[a-z]+)+$/.test(value)) return humanise(value)
    return value
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return 'None'
    return value.map((v) => detailValue(key, v, nameFor)).join(', ')
  }
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .map(([k, v]) => `${detailWords(k)}: ${detailValue(k, v, nameFor)}`)
      .join('; ')
  }
  return String(value)
}

/** Whether a daily-check `source` is one the words above name down to the
 *  column a person typed into ("A ticket message"): its Field line then
 *  says nothing more. Only an exact `table.column` key and the rule-style
 *  VALUE_WORDS keys qualify. A table-level word (`office_closures`, "A
 *  closed office's details"; `snapshots`), or a column the map has not met
 *  under a known table, names only the record -- there Field is the one
 *  line saying which detail was flagged, so it stays. */
function sourceNamesTheThing(source: unknown): boolean {
  if (typeof source !== 'string') return false
  return (source in SOURCE_WORDS && source.includes('.')) || source in VALUE_WORDS
}

/** The label/value lines for one row's `details`, in the order the server
 *  wrote them. Anything that is not an object reads as one "Details" line.
 *  For the daily check (`phi.swept`), the Field line is left out whenever
 *  Where already names the thing: "Where A ticket message" says it all, and
 *  "Field Message" only repeated it in a column's name. */
export function detailLines(
  details: unknown,
  nameFor?: (id: string) => string | null,
  eventType?: string,
): { label: string; value: string }[] {
  if (details === null || details === undefined) return []
  if (typeof details !== 'object' || Array.isArray(details)) {
    return [{ label: 'Details', value: detailValue('details', details, nameFor) }]
  }
  const entries = Object.entries(details as Record<string, unknown>)
  const dropField = eventType === 'phi.swept' && sourceNamesTheThing((details as Record<string, unknown>).source)
  return entries
    .filter(([k]) => !(dropField && k === 'field'))
    .map(([k, v]) => ({
      label: detailWords(k),
      value: detailValue(k, v, nameFor),
    }))
}
