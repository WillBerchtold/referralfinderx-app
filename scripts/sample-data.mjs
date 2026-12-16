#!/usr/bin/env node
/**
 * The invented sample directory behind the no-backend sample mode (`/ui-shell`).
 *
 *   node scripts/sample-data.mjs           write src/dev/sampleData/offices.json
 *   node scripts/sample-data.mjs --check   exit 1 if the committed file differs
 *
 * Every office is invented. City, state, ZIP and street names are real places
 * so the geography screens and the map read naturally; everything else is
 * made up here:
 *
 * - Office names are built from coined place words ("Amberlow", "Quillfield")
 *   that are not real practice names, plus a plain specialty word and a plain
 *   form word ("Associates", "Clinic").
 * - Street addresses and map points come from `src/dev/sampleData/places.json`.
 *   Sample street names and positions derived from U.S. Census Bureau
 *   TIGER/Line Shapefiles 2026 (public domain). The house numbers are invented
 *   and outside every TIGER address range for their street, so no sample
 *   address is a real one. Each point sits on its own street, inside its town,
 *   except one Milwaukee building that three offices share on purpose.
 * - Phone and fax numbers sit only in the range reserved for fiction
 *   (area code + 555-0100 to 555-0199).
 * - NPIs start with 9. A real NPI starts with 1 or 2, so none of these can
 *   name a real clinician; the app shows an NPI as text and does not check it.
 * - Clinician surnames are coined from syllables, paired with common first
 *   names, so no full name points at a real clinician.
 * - Email addresses use example.org; websites use the reserved `.example`
 *   top-level domain.
 * - Insurers are invented ("Northfield Health Plan"); Medicare and Medicaid
 *   are the public program names the app's insurance lines are built on.
 *
 * Deterministic: one seeded generator (mulberry32), no clock, no Math.random,
 * and a fixed places file, so running it twice gives byte-identical output.
 * `scripts/sample-data.test.mjs` checks that and the rules above.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SEED = 20261213
export const OFFICES_PER_TOWN = 40
const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'dev', 'sampleData')
export const OUT = join(DATA_DIR, 'offices.json')
export const PLACES = join(DATA_DIR, 'places.json')

/**
 * The street address and map point of every sample office, generated and
 * hand-written: `{ref, street, zip, lat, lon}`, `street` being the house
 * number and the street name, with no unit. A generated office's `ref` is
 * `<city>-NN`; a hand-written one's is `story-<office id>`.
 */
export function readPlaces(path = PLACES) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

/** Twelve large US cities in twelve states. `geoid` is state + county + a
 *  place code, in the shape the place picker's typed ids use. */
export const TOWNS = [
  { town: 'Columbus', state: 'OH', county: 'Franklin County', county_fips: '39049', geoid: '3904918000', area: '614', zips: ['43201', '43205', '43206', '43209', '43211', '43215', '43219', '43223'] },
  { town: 'Denver', state: 'CO', county: 'Denver County', county_fips: '08031', geoid: '0803120000', area: '303', zips: ['80202', '80204', '80206', '80210', '80218', '80220', '80223', '80231'] },
  { town: 'Sacramento', state: 'CA', county: 'Sacramento County', county_fips: '06067', geoid: '0606764000', area: '916', zips: ['95811', '95814', '95816', '95818', '95820', '95822', '95825', '95831'] },
  { town: 'Austin', state: 'TX', county: 'Travis County', county_fips: '48453', geoid: '4845305000', area: '512', zips: ['78701', '78702', '78704', '78705', '78723', '78731', '78745', '78757'] },
  { town: 'Raleigh', state: 'NC', county: 'Wake County', county_fips: '37183', geoid: '3718355000', area: '919', zips: ['27601', '27603', '27604', '27605', '27607', '27609', '27612', '27615'] },
  { town: 'Portland', state: 'OR', county: 'Multnomah County', county_fips: '41051', geoid: '4105159000', area: '503', zips: ['97201', '97205', '97209', '97210', '97212', '97214', '97217', '97232'] },
  { town: 'Milwaukee', state: 'WI', county: 'Milwaukee County', county_fips: '55079', geoid: '5507953000', area: '414', zips: ['53202', '53204', '53205', '53208', '53211', '53215', '53219', '53226'] },
  { town: 'Albuquerque', state: 'NM', county: 'Bernalillo County', county_fips: '35001', geoid: '3500102000', area: '505', zips: ['87102', '87104', '87106', '87108', '87110', '87112', '87114', '87120'] },
  { town: 'Richmond', state: 'VA', county: 'Richmond city', county_fips: '51760', geoid: '5176067000', area: '804', zips: ['23219', '23220', '23221', '23223', '23224', '23225', '23226', '23230'] },
  { town: 'Omaha', state: 'NE', county: 'Douglas County', county_fips: '31055', geoid: '3105537000', area: '402', zips: ['68102', '68104', '68105', '68106', '68108', '68114', '68124', '68131'] },
  { town: 'Tucson', state: 'AZ', county: 'Pima County', county_fips: '04019', geoid: '0401977000', area: '520', zips: ['85701', '85705', '85710', '85711', '85712', '85716', '85719', '85745'] },
  { town: 'Minneapolis', state: 'MN', county: 'Hennepin County', county_fips: '27053', geoid: '2705343000', area: '612', zips: ['55401', '55403', '55404', '55405', '55406', '55407', '55408', '55414'] },
]

/** The plan list, in the order the fixture's insurance grid shows it. The
 *  first five are invented insurers; Medicare and Medicaid are the public
 *  programs. `line` is the line the app files each under. */
export const INSURERS = [
  { name: 'Ashcombe Health', line: 'Commercial' },
  { name: 'Bramblecote Health Plan', line: 'Commercial' },
  { name: 'Northfield Health Plan', line: 'Medicaid' },
  { name: 'Tarnwell Health', line: 'Commercial' },
  { name: 'Upland Crest Health', line: 'Commercial' },
  { name: 'Medicare', line: 'Medicare' },
  { name: 'Medicaid', line: 'Medicaid' },
]

/** Coined place words for office names. None is a real practice name. */
const PLACE_WORDS = [
  'Amberlow', 'Ashenby', 'Bellwyn', 'Briarmont', 'Calderwyn', 'Corriveth', 'Dovemere', 'Dunholt',
  'Elmscourt', 'Everholt', 'Fallowmere', 'Fernhollow', 'Greywick', 'Gullstone', 'Hallowmere', 'Hazelthorne',
  'Ironmere', 'Juniperwyn', 'Kestrelby', 'Kittering', 'Lanternfield', 'Larkhollow', 'Maplewick', 'Marrowfield',
  'Northwyn', 'Nettleby', 'Oakhollow', 'Orchardine', 'Pebblemere', 'Quillfield', 'Quarrywyn', 'Ravenholt',
  'Rookwell', 'Saltmere', 'Sorrelby', 'Thistlewyn', 'Tidewyn', 'Umberlake', 'Underholt', 'Valemont',
  'Vesperfield', 'Wrenhaven', 'Willowyn', 'Yarrowby', 'Yellowmere', 'Zephyrholt',
]

/** Coined street words. The street a record shows now comes from the places
 *  file; these draws stay so every other field keeps its value. */
const STREET_WORDS = [
  'Alderquist', 'Bracklin', 'Cobbleford', 'Dellacourt', 'Embervale', 'Foxmarrow', 'Gildenrow', 'Hollisford',
  'Inglewyn', 'Jessamyn', 'Kellerby', 'Lindenmoor', 'Mossgrave', 'Nimbleton', 'Orrisdale', 'Pellingham',
  'Quenby', 'Rushmarrow', 'Sedgecombe', 'Tamberlin', 'Upperwick', 'Verrinder', 'Whistlecote', 'Yewbarrow',
]
const STREET_SUFFIXES = ['Street', 'Avenue', 'Road', 'Way', 'Lane', 'Drive', 'Boulevard', 'Parkway', 'Court', 'Place']
const UNITS = ['', '', '', 'Suite 100', 'Suite 210', 'Suite 3B', 'Floor 2', 'Building C, Suite 400']

const FORMS = [
  'Associates', 'Group', 'Partners', 'Specialists', 'Clinic', 'Care Center', 'Medical Group',
  'Health Partners', 'Physicians', 'Institute', 'Practice',
]

/** One subspecialty list per specialty, so a subspecialty always fits its specialty. */
export const SPECIALTIES = {
  'Physical Therapy': ['Orthopedic Rehab', 'Sports Medicine', 'Pediatric Rehab', 'Pelvic Health'],
  Cardiology: ['General Cardiology', 'Electrophysiology', 'Heart Failure', 'Preventive Cardiology', 'Interventional Cardiology'],
  Dermatology: ['General Dermatology', 'Mohs Surgery', 'Pediatric Dermatology', 'Cosmetic Dermatology'],
  Neurology: ['General Neurology', 'Sleep Medicine', 'Headache Medicine', 'Movement Disorders'],
  Endocrinology: ['Diabetes Care', 'Thyroid Disorders', 'Metabolic Bone Disease'],
  Orthopedics: ['Sports Medicine', 'Joint Replacement', 'Spine', 'Hand & Wrist'],
  Oncology: ['Medical Oncology', 'Hematology-Oncology', 'Radiation Oncology'],
  Acupuncture: ['Wellness', 'Pain Management'],
  'Family Medicine': ['General Practice', 'Geriatrics', 'Preventive Care'],
  Pediatrics: ['General Pediatrics', 'Developmental Pediatrics'],
  Gastroenterology: ['General GI', 'Hepatology', 'Inflammatory Bowel Disease'],
  Pulmonology: ['General Pulmonology', 'Sleep Medicine', 'Critical Care'],
  Rheumatology: ['General Rheumatology', 'Autoimmune Disease'],
  Urology: ['General Urology', "Men's Health", 'Pediatric Urology'],
  Ophthalmology: ['General Ophthalmology', 'Retina', 'Glaucoma'],
  ENT: ['General ENT', 'Pediatric ENT', 'Sinus & Allergy'],
}

const FIRST_NAMES = [
  'Amara', 'Bilal', 'Camila', 'Dmitri', 'Esther', 'Farid', 'Greta', 'Hiroshi', 'Ifeoma', 'Javier',
  'Keiko', 'Lucia', 'Mateo', 'Nadia', 'Oren', 'Priyanka', 'Quentin', 'Rania', 'Soren', 'Talia',
  'Uriel', 'Valeria', 'Wendell', 'Ximena', 'Yusuf', 'Zora',
]
const SURNAME_HEADS = ['Al', 'Bren', 'Cor', 'Dal', 'Esh', 'Fen', 'Gar', 'Hal', 'Isk', 'Jor', 'Kel', 'Lor', 'Mar', 'Nor', 'Os', 'Pel', 'Quin', 'Ros', 'Sel', 'Tor', 'Ul', 'Var', 'Wes', 'Yor', 'Zan']
const SURNAME_TAILS = ['dravet', 'wickham', 'montaine', 'avelle', 'quister', 'hollen', 'brisque', 'fenmore', 'tarrow', 'vindale', 'castrel', 'oberry']
const CREDENTIALS = ['MD', 'DO', 'MD, PhD', 'NP', 'PA-C', 'DPT', 'LAc', 'MD, FACC']

const BOOKING_DELAYS = ['Same week', '1-2 weeks', '2-4 weeks', '1-2 months', '3+ months', '']
const LANGUAGES = ['Spanish', 'Portuguese', 'Haitian Creole', 'Vietnamese', 'Mandarin', 'Arabic', 'Somali', 'Russian', 'American Sign Language']

/** Ages rows the app's age filter reads: [min months, under months or null, program?]. */
const AGE_SETS = [
  [[0, null]],
  [[216, null]],
  [[0, 216]],
  [[0, 36]],
  [[60, 216]],
  [[780, null]],
  [[36, 216, 'Sample Child Program']],
]

const NOTE_TEMPLATES = [
  (o) => `Fax referrals with the last two office notes. Front desk answers ${o.weekday} mornings.`,
  () => 'Referrals need a recent visit note and the reason for referral.',
  () => 'New patients are booked by phone only.',
  (o) => `Parking behind the building on ${o.streetName}.`,
  () => 'Interpreter available on request; call a day ahead.',
  () => 'Prior visit records must arrive before the first appointment.',
]
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']

function mulberry32(seed) {
  let s = seed | 0
  return function next() {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Builds the dataset. Pure: the same seed always gives the same object. */
export function generate(seed = SEED, places = readPlaces()) {
  const placeOf = new Map(places.map((p) => [p.ref, p]))
  const rng = mulberry32(seed)
  const int = (min, max) => min + Math.floor(rng() * (max - min + 1))
  const pick = (items) => items[Math.floor(rng() * items.length)]
  const chance = (p) => rng() < p
  const weighted = (items, weights) => {
    const total = weights.reduce((a, b) => a + b, 0)
    let r = rng() * total
    for (let i = 0; i < items.length; i++) {
      r -= weights[i]
      if (r <= 0) return items[i]
    }
    return items[items.length - 1]
  }
  const status = () => weighted(['accepted', 'declined', 'unknown'], [0.55, 0.18, 0.27])
  const slug = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

  const specialties = Object.keys(SPECIALTIES)
  const usedNames = new Set()
  const usedNpis = new Set()
  const offices = []

  TOWNS.forEach((t, townIndex) => {
    // 100 numbers per area code, all inside 555-0100..0199; a phone and a fax
    // per office, never reused inside the town.
    const numbers = Array.from({ length: 100 }, (_, i) => i)
    for (let i = numbers.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[numbers[i], numbers[j]] = [numbers[j], numbers[i]]
    }
    const phoneOf = (n) => `(${t.area}) 555-01${String(n).padStart(2, '0')}`

    for (let i = 0; i < OFFICES_PER_TOWN; i++) {
      const specialty = specialties[(townIndex * 7 + i) % specialties.length]
      const subspecialty = pick(SPECIALTIES[specialty])
      let name = ''
      for (let attempt = 0; attempt < 50 && (!name || usedNames.has(name)); attempt++) {
        const pattern = int(0, 2)
        const word = pick(PLACE_WORDS)
        name = pattern === 0 ? `${word} ${specialty} ${pick(FORMS)}`
          : pattern === 1 ? `${word} ${pick(FORMS)}`
          : `${word} & ${pick(PLACE_WORDS)} ${specialty}`
        if (name.endsWith(` ${specialty} ${specialty}`)) name = ''
      }
      usedNames.add(name)

      const ref = `${slug(t.town)}-${String(i + 1).padStart(2, '0')}`
      const place = placeOf.get(ref)
      if (!place) throw new Error(`places.json has no row for ${ref}`)
      // The coined street's draws are kept, unused, so the seeded sequence
      // (and every later field) stays as it was.
      pick(STREET_WORDS)
      pick(STREET_SUFFIXES)
      const unit = pick(UNITS)
      int(1, 98)
      int(0, 9)
      const street = `${place.street}${unit ? `, ${unit}` : ''}`
      const streetName = place.street.replace(/^\d+\s+/, '')

      const clinicianCount = weighted([0, 1, 2, 3], [0.2, 0.35, 0.3, 0.15])
      const clinicians = []
      for (let c = 0; c < clinicianCount; c++) {
        let npi = ''
        do npi = `98${String(townIndex).padStart(2, '0')}${String(int(0, 999999)).padStart(6, '0')}`
        while (usedNpis.has(npi))
        usedNpis.add(npi)
        const first = pick(FIRST_NAMES)
        const last = `${pick(SURNAME_HEADS)}${pick(SURNAME_TAILS)}`
        clinicians.push({ name: `${first} ${last}`, credentials: pick(CREDENTIALS), npi })
      }

      const languages = chance(0.35) ? [pick(LANGUAGES)] : []
      if (languages.length && chance(0.3)) {
        const second = pick(LANGUAGES)
        if (second !== languages[0]) languages.push(second)
      }
      const spanish = languages.includes('Spanish') ? 'accepted' : status()

      const insurance = {}
      for (const ins of INSURERS) insurance[ins.name] = weighted(['accepted', 'declined', 'unknown'], [0.6, 0.15, 0.25])

      const noteKind = int(0, NOTE_TEMPLATES.length + 3)
      const notes = noteKind < NOTE_TEMPLATES.length
        ? NOTE_TEMPLATES[noteKind]({ weekday: pick(WEEKDAYS), streetName })
        : ''

      const verify = weighted(['engine', 'person', null], [0.12, 0.05, 0.83])
      const ages = chance(0.15) ? pick(AGE_SETS) : null
      const secondSpecialty = chance(0.05) ? pick(specialties.filter((s) => s !== specialty)) : null
      const site = slug(name)
      // The ZIP draw is kept for the same reason; the ZIP shown is the street's.
      pick(t.zips)

      offices.push({
        ref,
        name,
        specialty,
        ...(secondSpecialty ? { also_specialty: secondSpecialty } : {}),
        subspecialty,
        town: t.town,
        state: t.state,
        county: t.county,
        zip: place.zip,
        street,
        lat: place.lat,
        lon: place.lon,
        phone: phoneOf(numbers[i * 2]),
        fax: phoneOf(numbers[i * 2 + 1]),
        website: chance(0.6) ? `https://www.${site}.example` : '',
        email: chance(0.4) ? `${site}@example.org` : '',
        new_patients: status(),
        pedi: status(),
        spanish,
        languages,
        booking_delay: pick(BOOKING_DELAYS),
        insurance,
        ages,
        notes,
        verify,
        clinicians,
      })
    }
  })

  return {
    _about: 'Invented sample directory. Generated by scripts/sample-data.mjs; do not edit by hand.',
    seed,
    towns: TOWNS.map(({ zips: _zips, ...t }) => t),
    insurers: INSURERS,
    offices,
  }
}

/** The file's exact text: one office per line, so a change reads as a small diff. */
export function render(data = generate()) {
  const head = { ...data }
  delete head.offices
  const lines = Object.entries(head).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
  const offices = data.offices.map((o) => `    ${JSON.stringify(o)}`).join(',\n')
  return `{\n${lines.join(',\n')},\n  "offices": [\n${offices}\n  ]\n}\n`
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const text = render()
  if (process.argv.includes('--check')) {
    let current = ''
    try { current = readFileSync(OUT, 'utf8') } catch { /* missing counts as different */ }
    if (current !== text) {
      console.error('src/dev/sampleData/offices.json is out of date: run node scripts/sample-data.mjs')
      process.exit(1)
    }
    console.log('sample data is up to date')
  } else {
    mkdirSync(dirname(OUT), { recursive: true })
    writeFileSync(OUT, text)
    console.log(`wrote ${JSON.parse(text).offices.length} offices to src/dev/sampleData/offices.json`)
  }
}
