/**
 * The search in words (design standard "The fax header line"), for the fax header line over Search -- "Cardiology in
 * Twin Lakes, Spanish spoken", "Cardiology, taking new patients, accepts
 * Northfield Health Plan". Plain words, the person's own values,
 * nothing internal. The shell prints the day and the time before it and the
 * count after it.
 */
export interface FaxSearch {
  name: string
  /** How the name box searches: by an office or practice name, or a person's. */
  byPerson: boolean
  specialty: string
  tags: string[]
  insurances: string[]
  /** As the picker shows them ("Waukesha County", "Twin Lakes"). */
  places: string[]
  /** On the map with a distance set: the miles, and what they are measured from. */
  within?: { miles: number; of: string } | null
  /** The age as its section heads it ("Ages 7 years", "Adults"), or ''. */
  age: string
  spanish: boolean
  /** The Taking new patients chip is on. */
  newPatients: boolean
  /** The search also finds the offices with no answer on the plans or on new patients: the line says so for both. */
  showUnknown: boolean
  includeClosed: boolean
}

/** "A, B or C". */
function orList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`
}

/** "A, B and C". */
function andList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

/** The words, or '' when nothing is being searched. */
export function faxWords(s: FaxSearch): string {
  const name = s.name.trim()
  let head = s.specialty.trim()
  if (!head && name) head = s.byPerson ? `Someone named “${name}”` : `Named “${name}”`
  else if (head && name) head = `${head} named “${name}”`
  const where: string[] = []
  if (s.places.length > 0) where.push(`in ${s.places.length <= 2 ? orList(s.places) : `${s.places.length} towns or counties`}`)
  if (s.within) where.push(`within ${s.within.miles} ${s.within.miles === 1 ? 'mile' : 'miles'} of ${s.within.of}`)
  if (where.length > 0) head = `${head || 'Offices'} ${where.join(', ')}`
  const parts: string[] = []
  if (head) parts.push(head)
  if (s.tags.length > 0) parts.push(s.tags.length <= 2 ? `with ${andList(s.tags)}` : `with ${s.tags.length} tags`)
  if (s.age) parts.push(s.age.charAt(0).toLowerCase() + s.age.slice(1))
  const plans = s.insurances.length <= 2 ? orList(s.insurances) : `any of ${s.insurances.length} plans`
  // Both with the unanswered offices in: "or not sure" is said once for the two, at the line's end, so the line fits.
  const both = s.newPatients && s.insurances.length > 0 && s.showUnknown
  if (s.newPatients && !both) parts.push(s.showUnknown ? 'taking new patients or not recorded' : 'taking new patients')
  if (plans && !both) parts.push(s.showUnknown ? `${plans} accepted or not sure` : `accepts ${plans}`)
  if (s.spanish) parts.push('Spanish spoken')
  if (s.includeClosed) parts.push('closed offices included')
  if (both) parts.push(`new patients${s.insurances.length === 2 ? ',' : ''} and ${plans}: yes or not sure`)
  // Only the modifiers (Taking, Include closed) are no search at all.
  const searching = Boolean(head || s.tags.length || s.age || s.insurances.length || s.spanish)
  if (!searching) return ''
  const line = parts.join(', ')
  return line.charAt(0).toUpperCase() + line.slice(1)
}
