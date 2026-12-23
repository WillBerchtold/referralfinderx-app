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
 * office, not advice about care. A word with no clear meaning is left out of
 * these lists on purpose, so the search says it was not used: "surgeon" and
 * "pain" alone, and "chest pain", which may be an emergency.
 */

/** Names a directory may use for one kind of office (the first is the usual one), and the other words for it. */
const KINDS: readonly [names: string, words: string][] = [
  ['Allergy|Allergy and Immunology|Allergy & Immunology', 'allergist, allergies, allergy doctor, allergy shots, allergy testing, immunology, immunologist'],
  ['Audiology', 'hearing test, hearing aid, hearing doctor'],
  ['Behavioral Health|Mental Health|Behavioral and Mental Health|Counseling|Mental Health Counseling', 'counselor, counseling, counselling, counsellor, mental health, mental health counselor, talk therapy, BH, LCSW, social worker'],
  ['Cardiology|Cardiovascular Disease|Cardiovascular Medicine', 'cardio, cardiac, heart doctor, cardiovascular'],
  ['Chiropractic', 'chiropractor, chiro'],
  ['Dentistry|Dental|General Dentistry', 'dentist, dental, teeth cleaning'],
  ['Dermatology', 'derm, skin doctor, dermotologist'],
  ['Emergency Medicine|Emergency Room', 'emergency room'],
  ['Endocrinology|Endocrinology, Diabetes and Metabolism', 'endo, endocrine, endocrinologist, hormone doctor'],
  ['Family Medicine|Family Practice', 'family doctor, family practice, family physician, primary care, primary care doctor, primary care provider, PCP, general practitioner'],
  ['Gastroenterology', 'GI, gastro, GI doctor, stomach doctor'],
  ['General Surgery', 'general surgeon, gen surg'],
  ['Genetics|Medical Genetics', 'geneticist, genetic testing, genetic counseling'],
  ['Geriatric Medicine|Geriatrics', 'geriatrician, geriatrics'],
  ['Hematology|Hematology and Oncology|Hematology/Oncology', 'heme, blood doctor, hematologist'],
  ['Home Health|Home Health Care', 'home care, home health aide, visiting nurse'],
  ['Hospice and Palliative Care|Hospice|Palliative Care', 'hospice, palliative care, palliative'],
  ['Infectious Disease|Infectious Diseases', 'infectious disease doctor'],
  ['Internal Medicine', 'internist'],
  ['Laboratory|Lab', 'lab, lab work, blood work, blood draw, blood test'],
  ['Maternal-Fetal Medicine|Maternal Fetal Medicine', 'MFM, high-risk pregnancy, high-risk OB, perinatology, perinatologist'],
  ['Midwifery', 'midwife, midwives'],
  ['Nephrology', 'kidney doctor, neph, renal'],
  ['Neurology', 'neuro, nerve doctor'],
  ['Neurosurgery|Neurological Surgery', 'neurosurgeon, brain surgeon, brain surgery'],
  ['Nutrition|Nutrition and Dietetics|Dietitian', 'nutritionist, dietitian, dietician'],
  ['Obstetrics and Gynecology|Obstetrics & Gynecology|OB/GYN|OBGYN|Gynecology|Women’s Health', 'OB/GYN, OB, GYN, gynecology, gynecologist, gynocologist, obstetrics, obstetrician, women’s health'],
  ['Occupational Therapy', 'OT, occupational therapist'],
  ['Oncology|Medical Oncology|Hematology and Oncology|Hematology/Oncology', 'onc, cancer doctor, oncologist'],
  ['Ophthalmology', 'eye doctor, eye surgeon, ophtho, optho, opthalmologist, opthamologist'],
  ['Optometry', 'eye doctor, optometrist, eyeglasses'],
  ['Oral Surgery|Oral and Maxillofacial Surgery', 'oral surgeon'],
  ['Orthopedics|Orthopaedics|Orthopedic Surgery|Orthopaedic Surgery', 'ortho, orthopedic, orthopaedic, orthopaedics, orthopedist, orthopedic surgeon, orthopedic surgery, orthopedic doctor, bone doctor'],
  ['ENT|Otolaryngology|Otolaryngology (ENT)|Ear, Nose and Throat|Ear, Nose and Throat (ENT)', 'ENT, ear nose and throat, ear nose throat, otolaryngology, otolaryngologist, ear doctor, throat doctor'],
  ['Pain Management|Pain Medicine', 'pain clinic, pain doctor, pain specialist, pain management, pain medicine, pain mgmt'],
  ['Pediatrics', 'pediatrician, children’s doctor, kids doctor, baby doctor, peds'],
  ['Pharmacy', 'pharmacist, drug store'],
  ['Physical Medicine and Rehabilitation|Physical Medicine & Rehabilitation|Physiatry', 'PM&R, physiatrist, physiatry'],
  ['Physical Therapy', 'PT, physical therapist, physio, physiotherapy'],
  ['Plastic Surgery', 'plastic surgeon'],
  ['Podiatry', 'podiatrist, foot doctor'],
  ['Primary Care', 'PCP, primary care, primary care doctor, primary care provider, general practitioner'],
  ['Psychiatry', 'psychiatrist'],
  ['Psychology', 'psychologist'],
  ['Pulmonology|Pulmonary Medicine|Pulmonary Disease', 'lung doctor, pulm, pulmonary, pulmonologist'],
  ['Radiation Oncology', 'rad onc, radiation, radiation therapy'],
  ['Radiology|Diagnostic Imaging|Imaging|Radiology / Imaging', 'imaging, radiologist'],
  ['Reproductive Endocrinology and Infertility|Fertility', 'fertility, fertility doctor, fertility clinic, IVF'],
  ['Rheumatology', 'rheum, arthritis doctor'],
  ['Sleep Medicine', 'sleep doctor, sleep clinic, sleep study'],
  ['Speech Therapy|Speech-Language Pathology', 'speech, speech therapist, speech pathologist, SLP'],
  ['Sports Medicine', 'sports med, sports doctor'],
  ['Urgent Care', 'walk-in clinic'],
  ['Urology', 'uro, urologist, bladder doctor'],
  ['Vascular Surgery', 'vascular, vascular surgeon, vein doctor'],
  ['Wound Care', 'wound clinic'],
]

export type Leads = 'treats' | 'does' | 'includes'

/** Words that are not a specialty's name, and the kinds of office they usually lead to, by their usual name. */
const LEADS: readonly [how: Leads, words: string, to: string][] = [
  ['treats', 'diabetes, diabetic, blood sugar, thyroid, hormones', 'Endocrinology'],
  ['treats', 'osteoporosis', 'Endocrinology, Rheumatology'],
  ['treats', 'heart, heart failure, heart murmur, high blood pressure, blood pressure, hypertension, afib, irregular heartbeat, high cholesterol, cholesterol', 'Cardiology'],
  ['treats', 'lung, COPD, emphysema, breathing problems', 'Pulmonology'],
  ['treats', 'asthma', 'Pulmonology, Allergy'],
  ['treats', 'sleep apnea', 'Sleep Medicine, Pulmonology, ENT'],
  ['treats', 'hay fever, food allergy, food allergies', 'Allergy'],
  ['treats', 'skin, rash, eczema, psoriasis, acne, mole, warts, skin check', 'Dermatology'],
  ['treats', 'skin cancer, melanoma', 'Dermatology, Oncology'],
  ['treats', 'eye, vision', 'Ophthalmology, Optometry'],
  ['treats', 'cataract, glaucoma, macular degeneration, diabetic eye', 'Ophthalmology'],
  ['treats', 'ear, nose, throat, sinus, sinus infection, sinusitis, tonsils, ear infection', 'ENT'],
  ['treats', 'hearing, hearing loss', 'Audiology, ENT'],
  ['treats', 'vertigo, dizziness, dizzy', 'ENT, Neurology'],
  ['treats', 'kidney', 'Nephrology, Urology'],
  ['treats', 'kidney disease, kidney failure, dialysis', 'Nephrology'],
  ['treats', 'kidney stone, bladder, prostate, urinary, incontinence, vasectomy', 'Urology'],
  ['treats', 'stomach, colon, bowel, liver, hepatitis, reflux, acid reflux, heartburn, GERD, ulcer, IBS, crohn’s, colitis, celiac', 'Gastroenterology'],
  ['treats', 'gallbladder, gallstones, hernia, appendix', 'General Surgery'],
  ['treats', 'knee, knee pain, knee replacement, hip, hip pain, hip replacement, shoulder, shoulder pain, elbow, wrist, hand, fracture, broken bone, broken arm, broken leg, rotator cuff, torn meniscus, ACL', 'Orthopedics'],
  ['treats', 'foot, feet, foot pain, ankle, ankle pain, heel pain, bunion', 'Podiatry, Orthopedics'],
  ['treats', 'diabetic foot', 'Podiatry, Wound Care'],
  ['treats', 'back pain, bad back, lower back pain, spine, neck pain, sciatica, herniated disc', 'Orthopedics, Physical Therapy, Pain Management, Physical Medicine and Rehabilitation, Neurosurgery'],
  ['treats', 'joint, joint pain, arthritis', 'Rheumatology, Orthopedics'],
  ['treats', 'rheumatoid arthritis, lupus, gout, fibromyalgia', 'Rheumatology'],
  ['treats', 'carpal tunnel', 'Orthopedics, Neurology'],
  ['treats', 'chronic pain', 'Pain Management, Physical Medicine and Rehabilitation'],
  ['treats', 'migraine, headache, seizure, epilepsy, parkinson’s, dementia, alzheimer’s, memory loss, multiple sclerosis, neuropathy, stroke, tremor, brain, nerve', 'Neurology'],
  ['treats', 'concussion', 'Neurology, Sports Medicine'],
  ['treats', 'cancer, tumor, chemo, chemotherapy', 'Oncology'],
  ['treats', 'anemia, bleeding disorder, sickle cell', 'Hematology'],
  ['treats', 'anxiety, depression, ADHD, PTSD, bipolar', 'Behavioral Health, Psychiatry, Psychology'],
  ['treats', 'tooth, teeth, toothache, cavity, root canal', 'Dentistry'],
  ['treats', 'wisdom teeth', 'Oral Surgery, Dentistry'],
  ['treats', 'HIV', 'Infectious Disease'],
  ['treats', 'varicose veins', 'Vascular Surgery'],
  ['treats', 'wound', 'Wound Care'],
  ['treats', 'infertility', 'Reproductive Endocrinology and Infertility, Obstetrics and Gynecology'],
  ['does', 'MRI, CT scan, CAT scan, x-ray, ultrasound, mammogram', 'Radiology'],
  ['does', 'colonoscopy, endoscopy', 'Gastroenterology'],
  ['does', 'EKG, ECG, echocardiogram, stress test', 'Cardiology'],
  ['does', 'EEG', 'Neurology'],
  ['does', 'eye exam', 'Optometry, Ophthalmology'],
  ['includes', 'psychiatrist, psychologist, psych', 'Behavioral Health'],
  ['includes', 'pregnant, pregnancy, prenatal, prenatal care', 'Obstetrics and Gynecology, Midwifery'],
  ['includes', 'menopause, pap smear, birth control', 'Obstetrics and Gynecology'],
  ['includes', 'hepatologist, liver doctor', 'Gastroenterology'],
  ['includes', 'hand surgeon, spine surgeon, spine doctor, sports medicine', 'Orthopedics'],
  ['includes', 'internist, family medicine, family doctor', 'Primary Care'],
]

/** Words that may mean any of several kinds of office: never chosen for the person, even where the directory has only one. */
const UNSURE: readonly [words: string, to: string][] = [
  ['therapist, therapy', 'Behavioral Health, Physical Therapy, Occupational Therapy, Speech Therapy'],
  ['rehab', 'Physical Therapy, Physical Medicine and Rehabilitation, Behavioral Health'],
]

/** An insurer as people name it, the short names typed for it, and the start of a word that marks its plans in a list. */
const INSURERS: readonly [insurer: string, words: string, plans: RegExp][] = [
  ['Blue Cross', 'blue cross blue shield, blue cross, blue shield, BCBS, BC/BS', /\b(blue ?cross|blue ?shield|bcbs)/],
  ['Anthem', 'anthem', /\banthem\b/],
  ['UnitedHealthcare', 'united health care, united health, united, UHC', /\b(united ?health|uhc)/],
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
  // A state's own name for its Medicaid.
  ['Medicaid', 'medical assistance, Medi-Cal, MassHealth, BadgerCare Plus, BadgerCare', /\bmedicaid\b/],
]

const list = (words: string) => words.split(', ')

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
  return [...new Set(words)]
}

/** What a word leads to in one directory. */
export interface Meaning {
  /** The word as a sentence writes it: "diabetes", "MRI". */
  word: string
  of: 'specialty' | 'plan'
  /** How it leads there. 'named': another name for it. 'unsure': it may mean several kinds of office. */
  how: 'named' | Leads | 'unsure'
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
    const here = (to: string) => [...new Set(list(to).flatMap(k => byKind.get(k) ?? []))]
    for (const [words, to] of UNSURE) for (const word of list(words)) add({ word, of: 'specialty', how: 'unsure', here: here(to), means: list(to) })
    for (const [how, words, to] of LEADS) if (here(to).length) for (const word of list(words)) add({ word, of: 'specialty', how, here: here(to), means: list(to) })
    // What the directory does not have at all: understood, and said.
    KINDS.forEach((_, k) => { for (const word of [usualName(k), ...specialtyWords(usualName(k))]) add({ word, of: 'specialty', how: 'named', here: [], means: [usualName(k)] }) })
    for (const [how, words, to] of LEADS) for (const word of list(words)) add({ word, of: 'specialty', how, here: [], means: list(to) })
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
const WHY = { named: '', unsure: '', treats: ', a specialty that treats it', does: ', where it is done', includes: ', which includes it' }

/** What the search says about a word: what it shows for it, what to choose from, or that the directory has none. */
export function sayMeaning(m: Meaning): string {
  const { word, of, how, here, means } = m
  if (isSure(m)) return `${capital(word)}: showing ${here[0]}${WHY[how]}.`
  if (of === 'plan') {
    if (!here.length) return `No plan in this directory has “${means[0]}” in its name. Filters lists them all.`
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
