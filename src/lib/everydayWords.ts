import { plain } from '../map/placeIndex'

/**
 * The words people say at a front desk for what a directory lists under
 * another name: other names of a specialty ("counselor"), a condition, a
 * part of the body or a test ("diabetes", "knee", "MRI"), and the short
 * names of insurers ("blue cross").
 *
 * A word only ever leads to names the directory itself has. A condition
 * leads to the kinds of office that usually see it; the screens say so, and
 * where more than one does, the person chooses. It is a way to find an
 * office, not advice about care.
 *
 * Every word is read whole, as it is written here: "wart(s)" stands for
 * "wart" and "warts". A word with no clear meaning is left out on purpose,
 * so the search says it was not used: "surgeon" and "pain" alone. A topic
 * (a condition, a part of the body, a test) counts only when the search
 * understands the rest of the request too (lib/phrase.ts), so "throat
 * closing" is never read as "throat".
 */

/** Names a directory may use for one kind of office (the first is the usual one), and the people and clinics it means. */
const KINDS: readonly [names: string, words: string][] = [
  ['Allergy|Allergy and Immunology|Allergy & Immunology', 'allergist(s), allergy doctor(s), immunology, immunologist(s)'],
  ['Audiology', 'hearing doctor(s)'],
  ['Behavioral Health|Mental Health|Behavioral and Mental Health|Counseling|Mental Health Counseling', 'counselor(s), counsellor(s), mental health counselor(s), BH, LCSW, social worker(s)'],
  ['Cardiac Surgery|Cardiothoracic Surgery|Cardiovascular Surgery|Heart Surgery', 'heart surgeon(s), cardiac surgeon(s), cardiothoracic surgeon(s), heart surgery'],
  ['Cardiology|Cardiovascular Disease|Cardiovascular Medicine', 'cardio, heart doctor(s)'],
  ['Chiropractic', 'chiropractor(s), chiro'],
  ['Dentistry|Dental|General Dentistry', 'dentist(s)'],
  ['Dermatology', 'derm, skin doctor(s), dermotologist(s)'],
  ['Endocrinology|Endocrinology, Diabetes and Metabolism', 'endocrinologist(s), hormone doctor(s)'],
  ['Family Medicine|Family Practice', 'family doctor(s), family practice, family physician(s), primary care, primary care doctor(s), primary care provider(s), PCP(s), general practitioner(s)'],
  ['Gastroenterology', 'GI, gastro, GI doctor(s), stomach doctor(s)'],
  ['General Surgery', 'general surgeon(s), gen surg'],
  ['Genetics|Medical Genetics', 'geneticist(s), genetic counselor(s)'],
  ['Geriatric Medicine|Geriatrics', 'geriatrician(s), geriatrics'],
  ['Hematology|Hematology and Oncology|Hematology/Oncology', 'hematologist(s), blood doctor(s), heme onc, hem onc'],
  ['Home Health|Home Health Care', 'home health, home health aide(s), visiting nurse(s)'],
  ['Hospice|Hospice and Palliative Care', 'hospice'],
  ['Infectious Disease|Infectious Diseases', ''],
  ['Internal Medicine', 'internist(s)'],
  ['Laboratory|Lab', ''],
  ['Maternal-Fetal Medicine|Maternal Fetal Medicine', 'MFM, perinatology, perinatologist(s)'],
  ['Midwifery', 'midwife, midwives'],
  ['Nephrology', 'kidney doctor(s)'],
  ['Neurology', 'neuro, nerve doctor(s)'],
  ['Neurosurgery|Neurological Surgery', 'neurosurgeon(s), brain surgeon(s), brain surgery'],
  ['Nutrition|Nutrition and Dietetics|Dietitian', 'nutritionist(s), dietitian(s), dietician(s)'],
  // Obstetrics and gynecology are two kinds of care: an office listed only under gynecology may not see a pregnancy.
  ['Obstetrics and Gynecology|Obstetrics & Gynecology|OB/GYN|OBGYN|Obstetrics', 'OB/GYN, OBGYN, OB, obstetrics, obstetrician(s)'],
  ['Gynecology|Obstetrics and Gynecology|Obstetrics & Gynecology|OB/GYN|OBGYN|Women’s Health', 'GYN, gynecology, gynecologist(s), gynocologist(s), women’s health'],
  ['Occupational Therapy', 'OT, occupational therapist(s)'],
  ['Oncology|Medical Oncology|Hematology and Oncology|Hematology/Oncology', 'onc, oncologist(s), cancer doctor(s), heme onc, hem onc'],
  ['Ophthalmology', 'eye doctor(s), eye surgeon(s), ophtho, optho, opthalmologist(s), opthamologist(s)'],
  ['Optometry', 'eye doctor(s), optometrist(s)'],
  ['Oral Surgery|Oral and Maxillofacial Surgery', 'oral surgeon(s)'],
  ['Orthopedics|Orthopaedics|Orthopedic Surgery|Orthopaedic Surgery', 'ortho, orthopedics, orthopedic, orthopedist(s), orthopedic surgeon(s), orthopedic surgery, orthopaedics, orthopaedic, orthopaedic surgeon(s), bone doctor(s)'],
  ['ENT|Otolaryngology|Otolaryngology (ENT)|Ear, Nose and Throat|Ear, Nose and Throat (ENT)', 'ENT, ear nose and throat, ear nose throat, otolaryngology, otolaryngologist(s), ear doctor(s), throat doctor(s)'],
  ['Pain Management|Pain Medicine', 'pain clinic(s), pain doctor(s), pain specialist(s), pain management, pain medicine, pain mgmt'],
  ['Palliative Care|Hospice and Palliative Care', 'palliative care, palliative'],
  ['Pediatrics', 'pediatrician(s), children’s doctor(s), kids doctor(s), baby doctor(s), peds'],
  ['Pharmacy', 'pharmacist(s)'],
  ['Physical Medicine and Rehabilitation|Physical Medicine & Rehabilitation|Physiatry', 'PM&R, physiatrist(s), physiatry'],
  ['Physical Therapy', 'PT, physical therapist(s), physio, physiotherapy, physiotherapist(s)'],
  ['Plastic Surgery', 'plastic surgeon(s)'],
  ['Podiatry', 'podiatrist(s), foot doctor(s)'],
  ['Primary Care', 'PCP(s), primary care doctor(s), primary care provider(s), general practitioner(s)'],
  ['Psychiatry', 'psychiatrist(s)'],
  ['Psychology', ''],
  ['Pulmonology|Pulmonary Medicine|Pulmonary Disease', 'pulmonologist(s), lung doctor(s), pulm'],
  ['Radiation Oncology', 'rad onc'],
  ['Radiology|Diagnostic Imaging|Imaging|Radiology / Imaging', 'radiologist(s)'],
  ['Reproductive Endocrinology and Infertility|Fertility', 'fertility doctor(s), fertility clinic(s), fertility specialist(s)'],
  ['Rheumatology', 'rheum'],
  ['Sleep Medicine', 'sleep doctor(s), sleep clinic(s)'],
  ['Speech Therapy|Speech-Language Pathology', 'speech therapist(s), speech pathologist(s), SLP'],
  ['Sports Medicine', 'sports med, sports doctor(s)'],
  ['Urgent Care', ''],
  ['Urology', 'uro, bladder doctor(s)'],
  ['Vascular Medicine', ''],
  ['Vascular Surgery', 'vascular surgeon(s), vein doctor(s)'],
  ['Wound Care', 'wound clinic(s)'],
]

export type Leads = 'treats' | 'does' | 'includes'

/** People and clinics that another kind of office includes, where the directory does not list their own. */
const INCLUDED: readonly [words: string, by: string][] = [
  ['psychiatrist(s), psychiatry, psychologist(s), psychology', 'Behavioral Health'],
  ['hepatologist(s), liver doctor(s)', 'Gastroenterology'],
  ['hand surgeon(s)', 'Orthopedics'],
  ['spine surgeon(s)', 'Orthopedics, Neurosurgery'],
  ['internist(s), family medicine, family doctor(s)', 'Primary Care'],
]

/** Topics: words that are not a specialty's name, and the kinds of office they usually lead to, by their usual name. 'named' says nothing more. */
const TOPICS: readonly [how: 'named' | Leads, words: string, to: string][] = [
  ['named', 'mental health, counseling, counselling, talk therapy', 'Behavioral Health'],
  ['named', 'cardiac, cardiovascular', 'Cardiology'],
  ['named', 'dental, teeth cleaning', 'Dentistry'],
  ['named', 'endocrine', 'Endocrinology'],
  ['named', 'genetic counseling, genetic testing', 'Genetics'],
  ['named', 'lab(s), lab work, blood work, blood draw(s), blood test(s)', 'Laboratory'],
  ['named', 'high-risk pregnancy, high-risk OB', 'Maternal-Fetal Medicine'],
  ['named', 'renal', 'Nephrology'],
  ['named', 'pulmonary', 'Pulmonology'],
  ['named', 'radiation, radiation therapy', 'Radiation Oncology'],
  ['named', 'imaging', 'Radiology'],
  ['named', 'fertility, IVF', 'Reproductive Endocrinology and Infertility'],
  ['named', 'speech', 'Speech Therapy'],
  ['named', 'vascular', 'Vascular Surgery, Vascular Medicine'],
  ['treats', 'diabetes, diabetic(s), thyroid', 'Endocrinology'],
  ['treats', 'osteoporosis', 'Endocrinology, Rheumatology'],
  ['treats', 'heart, heart failure, heart murmur, high blood pressure, blood pressure, hypertension, afib, atrial fibrillation, high cholesterol, cholesterol', 'Cardiology'],
  ['treats', 'lung(s), COPD, emphysema', 'Pulmonology'],
  ['treats', 'asthma', 'Pulmonology, Allergy'],
  ['treats', 'sleep apnea', 'Sleep Medicine, Pulmonology, ENT'],
  ['treats', 'allergy, allergies, hay fever, food allergy, food allergies', 'Allergy'],
  ['treats', 'skin, rash, rashes, eczema, psoriasis, acne, mole(s), wart(s)', 'Dermatology'],
  ['treats', 'skin cancer, melanoma', 'Dermatology, Oncology'],
  ['treats', 'eye(s), vision', 'Ophthalmology, Optometry'],
  ['treats', 'cataract(s), glaucoma, macular degeneration', 'Ophthalmology'],
  ['treats', 'ear(s), nose, throat, sinus, sinuses, sinus infection(s), sinusitis, tonsils, ear infection(s)', 'ENT'],
  ['treats', 'hearing, hearing loss', 'Audiology, ENT'],
  ['treats', 'vertigo', 'ENT, Neurology'],
  ['treats', 'kidney(s)', 'Nephrology, Urology'],
  ['treats', 'kidney disease, kidney failure, dialysis', 'Nephrology'],
  ['treats', 'kidney stone(s), bladder, prostate, incontinence', 'Urology'],
  ['treats', 'stomach, stomach ulcer(s), colon, bowel(s), liver, reflux, acid reflux, GERD, IBS, crohn’s, colitis, celiac', 'Gastroenterology'],
  ['treats', 'gallbladder, gallstone(s), hernia(s)', 'General Surgery'],
  ['treats', 'knee(s), knee pain, knee replacement(s), hip(s), hip pain, hip replacement(s), shoulder(s), shoulder pain, elbow(s), elbow pain, wrist(s), wrist pain, hand(s), hand pain, rotator cuff, torn meniscus, ACL', 'Orthopedics'],
  ['treats', 'foot, feet, foot pain, ankle(s), ankle pain, heel pain, bunion(s)', 'Podiatry, Orthopedics'],
  ['treats', 'diabetic foot', 'Podiatry, Wound Care'],
  ['treats', 'back pain, lower back pain, low back pain, spine, neck pain, sciatica, herniated disc(s)', 'Orthopedics, Physical Therapy, Pain Management, Physical Medicine and Rehabilitation, Neurosurgery'],
  ['treats', 'joint(s), joint pain, arthritis', 'Rheumatology, Orthopedics'],
  ['treats', 'rheumatoid arthritis, lupus, gout, fibromyalgia', 'Rheumatology'],
  ['treats', 'carpal tunnel', 'Orthopedics, Neurology'],
  ['treats', 'chronic pain', 'Pain Management, Physical Medicine and Rehabilitation'],
  ['treats', 'migraine(s), headache(s), epilepsy, parkinson’s, dementia, alzheimer’s, memory loss, multiple sclerosis, neuropathy, tremor(s), brain, nerve(s)', 'Neurology'],
  ['treats', 'cancer, breast cancer, lung cancer, colon cancer, chemo, chemotherapy', 'Oncology'],
  ['treats', 'prostate cancer, bladder cancer, kidney cancer', 'Urology, Oncology'],
  ['treats', 'anemia, bleeding disorder(s), sickle cell', 'Hematology'],
  ['treats', 'anxiety, depression, ADHD, PTSD, bipolar', 'Behavioral Health, Psychiatry, Psychology'],
  ['treats', 'tooth, teeth, toothache(s), cavity, cavities, root canal(s)', 'Dentistry'],
  ['treats', 'wisdom tooth, wisdom teeth', 'Oral Surgery, Dentistry'],
  ['treats', 'hepatitis', 'Gastroenterology, Infectious Disease'],
  ['treats', 'HIV', 'Infectious Disease'],
  ['treats', 'varicose vein(s)', 'Vascular Surgery'],
  ['treats', 'wound(s)', 'Wound Care'],
  ['treats', 'infertility', 'Reproductive Endocrinology and Infertility, Gynecology'],
  ['does', 'MRI(s), CT scan(s), CAT scan(s), x-ray(s), xray(s), ultrasound(s), mammogram(s)', 'Radiology'],
  ['does', 'colonoscopy, colonoscopies, endoscopy', 'Gastroenterology'],
  ['does', 'EKG(s), ECG(s), echocardiogram(s), stress test(s)', 'Cardiology'],
  ['does', 'EEG(s)', 'Neurology'],
  ['does', 'eye exam(s), diabetic eye exam(s)', 'Optometry, Ophthalmology'],
  ['does', 'hearing test(s)', 'Audiology'],
  ['does', 'skin check(s)', 'Dermatology'],
  ['does', 'sleep study, sleep studies', 'Sleep Medicine'],
  ['does', 'allergy testing, allergy shots', 'Allergy'],
  ['does', 'vasectomy, vasectomies', 'Urology'],
  ['includes', 'pregnant, pregnancy, prenatal, prenatal care', 'Obstetrics and Gynecology, Midwifery'],
  ['includes', 'menopause, pap smear(s), birth control', 'Gynecology'],
]

/** Words that may mean any of several kinds of office: never chosen for the person, even where the directory has only one. */
const UNSURE: readonly [words: string, to: string][] = [
  ['therapist(s), therapy', 'Behavioral Health, Physical Therapy, Occupational Therapy, Speech Therapy'],
  ['rehab', 'Physical Therapy, Physical Medicine and Rehabilitation, Behavioral Health'],
  ['psych', 'Behavioral Health, Psychiatry, Psychology'],
]

/** What may need help at once. While one is said, no word sets a specialty: the search only says it was not used. */
const URGENT = 'heart attack(s), cardiac arrest, heart pain, chest pain(s), chest pressure, chest tightness, stroke(s), ' +
  'trouble breathing, difficulty breathing, breathing trouble, breathing problem(s), can’t breathe, cannot breathe, shortness of breath, short of breath, ' +
  'throat closing, throat swelling, allergic reaction(s), anaphylaxis, sudden vision loss, collapsed lung, lung collapse, blood clot(s), ' +
  'worst headache, head injury, concussion(s), seizure(s), overdose, overdosed, poisoning, suicide, suicidal, bleed, bleeding, appendix, appendicitis, ' +
  'broken bone(s), broken arm, broken leg, broken hip, broken wrist, broken ankle'

/** An insurer as people name it, the short names typed for it, and the start of a word that marks its plans in a list. */
const INSURERS: readonly [insurer: string, words: string, plans: RegExp][] = [
  ['Blue Cross', 'blue cross blue shield, blue cross and blue shield, bluecross blueshield, blue cross, bluecross, blue shield, blueshield, BCBS, BC/BS', /\b(blue ?cross|blue ?shield|bcbs|bc bs)/],
  ['Anthem', 'anthem blue cross blue shield, anthem blue cross, anthem', /\banthem\b/],
  // "United" alone is read only where it is all there is (lib/phrase.ts): "United Way" is no insurer.
  ['UnitedHealthcare', 'united healthcare, united health care, unitedhealthcare, united health, united, UHC', /\b(united ?health|uhc)/],
  ['Aetna', 'aetna', /\baetna\b/],
  ['Cigna', 'cigna', /\bcigna\b/],
  ['Humana', 'humana', /\bhumana\b/],
  ['Kaiser Permanente', 'kaiser permanente, kaiser', /\bkaiser\b/],
  ['Molina', 'molina', /\bmolina\b/],
  ['Ambetter', 'ambetter', /\bambetter\b/],
  ['WellCare', 'wellcare', /\bwell ?care\b/],
  ['TRICARE', 'tricare', /\btricare\b/],
  // Its own kind of plan: never read as plain Medicare.
  ['Medicare Advantage', 'medicare advantage', /\bmedicare advantage\b/],
  // A list names the plan after its state ("Wisconsin Medicaid"), and a person says "medicaid" or the state's own name
  // for it. "Medi-Cal" keeps its dash or space: "medical" is another word.
  ['Medicaid', 'medicaid, medical assistance, Medi-Cal, MassHealth, BadgerCare Plus, BadgerCare', /\bmedicaid\b/],
]

/** The words of a row, "wart(s)" as "wart" and "warts". A "kidney doctor" is a "kidney specialist" too. */
const list = (words: string) => words.split(', ').filter(Boolean)
  .flatMap(w => w.endsWith(' doctor(s)') ? [w, w.replace(' doctor(s)', ' specialist(s)')] : [w])
  .flatMap(w => w.endsWith('(s)') ? [w.slice(0, -3), w.slice(0, -3) + 's'] : [w])

/** Every phrase that may need help at once, as plain words. */
export const URGENT_WORDS: ReadonlySet<string> = new Set(list(URGENT).map(plain))

const kindsOf = new Map<string, number[]>()
KINDS.forEach(([names], i) => names.split('|').forEach(n => kindsOf.set(plain(n), [...kindsOf.get(plain(n)) ?? [], i])))
const usualName = (kind: number) => KINDS[kind][0].split('|')[0]

/** The ways a person names a specialty, by whatever name the directory lists it under: "Cardiology", "cardiologist", "heart doctor". */
export function specialtyWords(name: string): string[] {
  const lower = name.toLowerCase()
  const words = [lower]
  if (lower.endsWith('ology')) words.push(lower.slice(0, -1) + 'ist', lower.slice(0, -1) + 'ists')
  if (lower.endsWith('ics')) words.push(lower.slice(0, -1), lower.slice(0, -3) + 'ist', lower.slice(0, -3) + 'ists')
  if (lower === 'acupuncture') words.push('acupuncturist', 'acupuncturists')
  for (const k of kindsOf.get(plain(name)) ?? []) words.push(...list(KINDS[k][1]))
  // "Pediatric Dentistry" is the "pediatric dentist" and the "kids dentist".
  if (lower.startsWith('pediatric ')) for (const w of specialtyWords(name.slice('pediatric '.length))) words.push('pediatric ' + w, 'peds ' + w, 'kids ' + w, 'children’s ' + w)
  return [...new Set(words)]
}

/** What a word leads to in one directory. */
export interface Meaning {
  /** The word as a sentence writes it: "diabetes", "MRI". */
  word: string
  of: 'specialty' | 'plan'
  /** How it leads there. 'named': another name for it. 'unsure': it may mean several kinds of office. */
  how: 'named' | Leads | 'unsure'
  /** A condition, a part of the body, a test: it counts only where the rest of the request is understood. */
  topic?: boolean
  /** The directory's own specialties or plans it leads to; none when the directory has none. */
  here: string[]
  /** The kinds of office, or the insurer, it means, by their usual names. */
  means: string[]
}

/**
 * Every word for a specialty or an insurer, with what it leads to among
 * these specialties and plans. A name comes before a condition of the same
 * word, and what the directory has before what it does not. Lists that have
 * not arrived yet say nothing.
 */
export function meaningsIn(specialties: readonly string[], plans: readonly string[]): Meaning[] {
  const out = new Map<string, Meaning>()
  const add = (m: Meaning) => { const key = plain(m.word); if (!out.has(key)) out.set(key, m) }
  if (specialties.length) {
    for (const s of specialties) add({ word: s, of: 'specialty', how: 'named', here: [s], means: [s] })
    const holders = new Map<string, string[]>()
    for (const s of specialties) for (const w of specialtyWords(s)) holders.set(w, [...holders.get(w) ?? [], s])
    for (const [word, held] of holders) add({ word, of: 'specialty', how: 'named', here: held, means: held })
    const byKind = new Map<string, string[]>()
    for (const s of specialties) for (const k of kindsOf.get(plain(s)) ?? []) byKind.set(usualName(k), [...byKind.get(usualName(k)) ?? [], s])
    const here = (to: string) => [...new Set(to.split(', ').flatMap(k => byKind.get(k) ?? []))]
    for (const [words, to] of UNSURE) for (const word of list(words)) add({ word, of: 'specialty', how: 'unsure', topic: true, here: here(to), means: to.split(', ') })
    // First what the directory has, then what it does not have at all: understood, and said.
    for (const none of [false, true]) {
      if (none) KINDS.forEach((_, k) => { for (const word of [usualName(k), ...specialtyWords(usualName(k))]) add({ word, of: 'specialty', how: 'named', here: [], means: [usualName(k)] }) })
      for (const [words, by] of INCLUDED) if (none || here(by).length) for (const word of list(words)) add({ word, of: 'specialty', how: 'includes', here: here(by), means: by.split(', ') })
      for (const [how, words, to] of TOPICS) if (none || here(to).length) for (const word of list(words)) add({ word, of: 'specialty', how, topic: true, here: here(to), means: to.split(', ') })
    }
  }
  if (plans.length) for (const [insurer, words, pattern] of INSURERS) {
    const held = plans.filter(p => pattern.test(plain(p)))
    for (const word of list(words)) add({ word, of: 'plan', how: 'named', here: held, means: [insurer] })
  }
  return [...out.values()]
}

/** Whether the search may use a meaning without asking: one place it leads to, and no doubt about it. */
export const isSure = (m: Meaning) => m.here.length === 1 && m.how !== 'unsure'

const or = (names: readonly string[]) => names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' or ' + names[names.length - 1]
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const WHY = { named: '', unsure: '', treats: ', which treats this', does: ', which does this', includes: ', which includes this' }

/** What the search says about a word: what it shows for it, what to choose from, or that the directory has none. */
export function sayMeaning(m: Meaning): string {
  const { word, of, how, here, means } = m
  if (isSure(m)) return `${capital(word)}: showing ${here[0]}${WHY[how]}.`
  if (of === 'plan') {
    if (!here.length) return `No plan in this directory has “${means[0]}” in its name. See every plan in Filters.`
    return here.length > 4 ? `${here.length} plans here are ${means[0]}. Choose one in Filters.` : `Choose the plan for “${word}”: ${or(here)}.`
  }
  if (!here.length) return `This directory has no offices under ${or(means)}${plain(word) === plain(means[0]) ? '' : ` (“${word}”)`}.`
  if (here.length === 1) return `“${capital(word)}” can mean more than one specialty. This directory has ${here[0]}.`
  return `Choose the specialty for “${word}”: ${or(here)}.`
}

/** The specialties or plans the start of a word leads to, for a list to choose from: "diab" gives Endocrinology, "Treats diabetes". */
export function choicesFor(start: string, meanings: readonly Meaning[]): { value: string; why?: string }[] {
  const typed = plain(start), out = new Map<string, string | undefined>()
  if (typed.length < 2) return []
  for (const m of meanings) if (plain(m.word).startsWith(typed)) for (const value of m.here) if (!out.has(value)) {
    out.set(value, m.how === 'treats' || m.how === 'does' ? whyOffered(m) : undefined)
  }
  return [...out].map(([value, why]) => ({ value, ...(why ? { why } : {}) }))
}

/** The short reason beside a specialty the list offers for a word: "Treats diabetes". */
export function whyOffered({ word, how }: Meaning): string {
  return how === 'treats' ? 'Treats ' + word : how === 'does' ? 'Does ' + word : 'Specialty'
}
