import { describe, expect, it } from 'vitest'
import { buildPlaceIndex, findPlace, placeLabel, setZipsForTests } from '../map/placeIndex'
import { sayMeaning } from './everydayWords'
import { readPhrase, type PhraseVocabulary } from './phrase'

/** Places whose names hold everyday words, with a few plain ones (U.S. Census names). */
const places = buildPlaceIndex({ states: {
  '04': { state: ['Arizona', 'AZ', 7623818, -111.93, 34.17], counties: [], towns: [['02430', 'Anthem', 22584, -112.13, 33.85]] },
  26: { state: ['Michigan', 'MI', 10127884, -84.62, 43.74], counties: [], towns: [['14917370', 'Colon', 3336, -85.35, 41.95], ['10700500', 'Aetna', 2357, -85.51, 43.52]] },
  27: { state: ['Minnesota', 'MN', 5830405, -93.37, 46.44], counties: [], towns: [['60844', 'Sleepy Eye', 3461, -94.72, 44.3]] },
  29: { state: ['Missouri', 'MO', 6270541, -92.44, 38.3], counties: [], towns: [['44498', 'Lupus', 31, -92.45, 38.85]] },
  30: { state: ['Montana', 'MT', 1144694, -110.04, 46.68], counties: [], towns: [['35350', 'Heart Butte', 521, -112.83, 48.29]] },
  34: { state: ['New Jersey', 'NJ', 9548215, -74.73, 40.14], counties: [], towns: [['59880', 'Point Pleasant', 19712, -74.07, 40.08]] },
  41: { state: ['Oregon', 'OR', 4273586, -120.51, 44.13], counties: [], towns: [['26165', 'Foots Creek', 1110, -123.14, 42.39]] },
  42: { state: ['Pennsylvania', 'PA', 13059432, -77.6, 40.99], counties: [], towns: [['00712016', 'Center', 11998, -80.3, 40.65], ['40712', 'Laboratory', 664, -80.21, 40.15]] },
  46: { state: ['South Dakota', 'SD', 935094, -100.25, 44.21], counties: [['059', 'Hand County', 3121, -99, 44.55]], towns: [] },
  49: { state: ['Utah', 'UT', 3538904, -111.55, 39.5], counties: [], towns: [['71290', 'Spanish Fork', 48837, -111.64, 40.11]] },
  51: { state: ['Virginia', 'VA', 8880107, -79.77, 38], counties: [], towns: [['08200', 'Blue Ridge', 2800, -79.82, 37.38]] },
  53: { state: ['Washington', 'WA', 8001020, -120.82, 47.27], counties: [], towns: [['35415', 'Kent', 134871, -122.21, 47.39], ['44690', 'Medical Lake', 4964, -117.69, 47.57]] },
  55: { state: ['Wisconsin', 'WI', 5972787, -89.93, 44.73], counties: [], towns: [['53000', 'Milwaukee', 562407, -87.97, 43.06], ['66000', 'Racine', 77908, -87.81, 42.73], ['84250', 'Waukesha', 70872, -88.25, 43.01], ['13150', 'Cataract', 138, -90.84, 44.09]] },
} } as never)
setZipsForTests('5', { 53202: [-87.892, 43.05] })

const everywhere: Pick<PhraseVocabulary, 'findPlace' | 'placeLabel'> = {
  findPlace: (words, filler) => { const hit = findPlace(places, words, filler); return hit && { id: hit.place.id, from: hit.from, to: hit.to } },
  placeLabel: id => id === 'zip:53202' ? '53202' : places.byId.has(id) ? placeLabel(places.byId.get(id)!) : undefined,
}
/** A clinic's own directory, with the kinds of office and the plans most have. */
const clinic: PhraseVocabulary = {
  ...everywhere,
  specialties: ['Behavioral Health', 'Cardiology', 'Dermatology', 'Endocrinology', 'ENT', 'Gastroenterology', 'Neurology', 'Oncology', 'Ophthalmology', 'Orthopedics', 'Pediatrics', 'Physical Therapy', 'Primary Care', 'Pulmonology', 'Vascular Surgery'],
  places: [{ id: 'town:1', label: 'Providence', state: 'RI' }, { id: 'town:2', label: 'Warwick', state: 'RI' }],
  plans: ['Blue Cross Blue Shield PPO', 'UnitedHealthcare', 'Medicare', 'Medicaid'],
}
/** The public sample's lists: invented plans beside Medicare and Medicaid. */
const sample: PhraseVocabulary = {
  ...everywhere, places: [],
  specialties: ['Acupuncture', 'Allergy', 'Cardiology', 'Dermatology', 'Endocrinology', 'ENT', 'Family Medicine', 'Gastroenterology', 'Hematology', 'Maternal-Fetal Medicine', 'Neuro-ophthalmology', 'Neurology', 'Oncology', 'Ophthalmology', 'Orthopedics', 'Pediatrics', 'Physical Medicine and Rehabilitation', 'Physical Therapy', 'Pulmonology', 'Radiation Oncology', 'Rheumatology', 'Urology'],
  plans: ['Ashcombe Health', 'Bramblecote Health Plan', 'Northfield Health Plan', 'Tarnwell Health', 'Upland Crest Health', 'Medicare', 'Medicaid'],
}
/** Lists that differ from the clinic's in one thing. */
const lists: Record<string, PhraseVocabulary> = {
  clinic, sample,
  'own towns Anthem and Colon': { ...clinic, places: [{ id: 'town:1', label: 'Anthem', state: 'AZ' }, { id: 'town:2', label: 'Colon', state: 'MI' }] },
  'own plan Aetna': { ...clinic, plans: ['Aetna', 'Medicare'] },
  'gynecology without obstetrics': { ...clinic, specialties: ['Cardiology', 'Gynecology'] },
  'women’s health without obstetrics': { ...clinic, specialties: ['Cardiology', 'Women’s Health'] },
  'obstetrics and gynecology': { ...clinic, specialties: ['Cardiology', 'Obstetrics and Gynecology'] },
  'heart surgery and children’s dentistry of their own': { ...clinic, specialties: ['Cardiac Surgery', 'Cardiology', 'Dentistry', 'Pediatric Dentistry'] },
}

/** What a request sets, then what the box says about it (the box puts commas between the words it did not use). */
function reads(typed: string, vocabulary: PhraseVocabulary): string {
  const r = readPhrase(typed, vocabulary)
  const place = r.location && (vocabulary.placeLabel?.(r.location) ?? vocabulary.places.find(p => p.id === r.location)?.label)
  const sets = [r.specialty, r.children && 'children', place && (r.within ? `within ${r.within} miles of ` : '') + place, r.plan, r.taking && 'new patients', r.spanish && 'Spanish'].filter(Boolean).join(' + ')
  return [sets || 'nothing', ...(r.said ?? []).map(sayMeaning), r.rest.length && `Not used: ${r.rest.join(' ')}.`].filter(Boolean).join(' | ')
}

/** What a front desk may type, and what the search makes of it: "typed => what it sets | what it says". */
const TABLE = `
# sample: sixty ordinary requests
heart doctor => Cardiology
cardiologist => Cardiology
counselor => nothing | This directory has no offices under Behavioral Health (“counselor”).
counseling => nothing | This directory has no offices under Behavioral Health (“counseling”).
mental health => nothing | This directory has no offices under Behavioral Health (“mental health”).
therapist => nothing | “Therapist” can mean more than one specialty. This directory has Physical Therapy.
psychiatrist => nothing | This directory has no offices under Psychiatry (“psychiatrist”).
foot doctor => nothing | This directory has no offices under Podiatry (“foot doctor”).
eye doctor => Ophthalmology
skin doctor => Dermatology
derm => Dermatology
kidney doctor => nothing | This directory has no offices under Nephrology (“kidney doctor”).
kidney specialist => nothing | This directory has no offices under Nephrology (“kidney specialist”).
heart specialist => Cardiology
skin specialist 53202 => Dermatology + within 10 miles of 53202
lung doctor => Pulmonology
ortho => Orthopedics
orthopedic surgeon => Orthopedics
OB/GYN => nothing | This directory has no offices under Obstetrics and Gynecology (“OB/GYN”).
gynecologist => nothing | This directory has no offices under Obstetrics and Gynecology (“gynecologist”).
GI => Gastroenterology
gastro => Gastroenterology
ear nose and throat => ENT
PT => Physical Therapy
dentist => nothing | This directory has no offices under Dentistry (“dentist”).
pain clinic => nothing | This directory has no offices under Pain Management (“pain clinic”).
nutritionist => nothing | This directory has no offices under Nutrition (“nutritionist”).
allergist => Allergy
primary care => Family Medicine
kids doctor => Pediatrics
surgeon => nothing | Not used: surgeon.
diabetes => Endocrinology | Diabetes: showing Endocrinology, which treats this.
back pain => nothing | Choose the specialty for “back pain”: Orthopedics, Physical Therapy or Physical Medicine and Rehabilitation.
knee pain => Orthopedics | Knee pain: showing Orthopedics, which treats this.
foot pain => Orthopedics | Foot pain: showing Orthopedics, which treats this.
asthma => nothing | Choose the specialty for “asthma”: Pulmonology or Allergy.
high blood pressure => Cardiology | High blood pressure: showing Cardiology, which treats this.
migraines => Neurology | Migraines: showing Neurology, which treats this.
arthritis => nothing | Choose the specialty for “arthritis”: Rheumatology or Orthopedics.
thyroid => Endocrinology | Thyroid: showing Endocrinology, which treats this.
sleep apnea => nothing | Choose the specialty for “sleep apnea”: Pulmonology or ENT.
rash => Dermatology | Rash: showing Dermatology, which treats this.
hearing test => nothing | This directory has no offices under Audiology (“hearing test”).
cataracts => Ophthalmology | Cataracts: showing Ophthalmology, which treats this.
kidney stones => Urology | Kidney stones: showing Urology, which treats this.
prostate cancer => nothing | Choose the specialty for “prostate cancer”: Urology or Oncology.
colonoscopy => Gastroenterology | Colonoscopy: showing Gastroenterology, which does this.
MRI => nothing | This directory has no offices under Radiology (“MRI”).
pregnant => nothing | This directory has no offices under Obstetrics and Gynecology or Midwifery (“pregnant”).
chest pain => nothing | Not used: chest pain.
blue cross => nothing | No plan in this directory has “Blue Cross” in its name. See every plan in Filters.
BCBS => nothing | No plan in this directory has “Blue Cross” in its name. See every plan in Filters.
united healthcare => nothing | No plan in this directory has “UnitedHealthcare” in its name. See every plan in Filters.
aetna => nothing | No plan in this directory has “Aetna” in its name. See every plan in Filters.
medicaid => Medicaid
medicare advantage => nothing | No plan in this directory has “Medicare Advantage” in its name. See every plan in Filters.
badgercare => Medicaid | BadgerCare: showing Medicaid.
milwaukee => Milwaukee, WI
dermatologist waukesha => Dermatology + Waukesha, WI
ENT 53202 => ENT + within 10 miles of 53202
spanish speaking cardiologist => Cardiology + Spanish
diabetes doctor near racine taking new patients => Endocrinology + within 10 miles of Racine, WI + new patients | Diabetes: showing Endocrinology, which treats this.
counselor in milwaukee who takes medicaid => Milwaukee, WI + Medicaid | This directory has no offices under Behavioral Health (“counselor”).

# clinic: “medical” is not Medi-Cal
medical => nothing | Not used: medical.
medical doctor => nothing | Not used: medical.
medical group => nothing | Not used: medical group.
providence medical center => Providence | Not used: medical center.
medical specialist in Warwick => Warwick | Not used: medical.
Medical Lake => Medical Lake, WA
Medical Lake, WA => Medical Lake, WA
Medi-Cal => Medicaid | Medi-Cal: showing Medicaid.
medi cal => Medicaid | Medi-Cal: showing Medicaid.

# clinic: an office’s name sets no specialty for a word in it
kent medical group => nothing | Not used: kent medical group.
cardiologist at Kent Medical Group => Cardiology + Kent, WA | Not used: medical group.
Lakeside Heart Group => nothing | Not used: lakeside heart group.
heart center => nothing | Not used: heart center.
cancer center of Providence => Providence | Not used: cancer center.
united way clinic => nothing | Not used: united way.
united medical group => nothing | Not used: united medical group.
Dr Hand => nothing | Not used: hand.
Dr Heart => nothing | Not used: heart.

# clinic: what may need help at once sets nothing
heart attack => nothing | Not used: heart attack.
heart attack in Milwaukee => Milwaukee, WI | Not used: heart attack.
heart pain => nothing | Not used: heart pain.
stroke => nothing | Not used: stroke.
stroke symptoms => nothing | Not used: stroke symptoms.
breathing problems => nothing | Not used: breathing problems.
trouble breathing => nothing | Not used: trouble breathing.
can’t breathe => nothing | Not used: cant breathe.
shortness of breath => nothing | Not used: shortness of breath.
throat closing => nothing | Not used: throat closing.
throat swelling => nothing | Not used: throat swelling.
sudden vision loss => nothing | Not used: sudden vision loss.
suicidal => nothing | Not used: suicidal.
suicidal depression => nothing | Not used: suicidal depression.
overdose => nothing | Not used: overdose.
GI bleed => nothing | Not used: gi bleed.
stomach bleeding => nothing | Not used: stomach bleeding.
pregnant and bleeding => nothing | Not used: pregnant bleeding.
appendix => nothing | Not used: appendix.
appendicitis => nothing | Not used: appendicitis.
chest pain => nothing | Not used: chest pain.
chest pain cardiologist => nothing | Not used: chest pain cardiologist.
worst headache of my life => nothing | Not used: worst headache my life.
lung collapse => nothing | Not used: lung collapse.
collapsed lung => nothing | Not used: collapsed lung.
blood clot => nothing | Not used: blood clot.
allergic reaction => nothing | Not used: allergic reaction.
seizure => nothing | Not used: seizure.
concussion => nothing | Not used: concussion.
head injury => nothing | Not used: head injury.
broken bone => nothing | Not used: broken bone.
broken arm => nothing | Not used: broken arm.
broken leg => nothing | Not used: broken leg.
chest pain Medicaid => Medicaid | Not used: chest pain.

# clinic: a condition counts only where every other word is understood
heart => Cardiology | Heart: showing Cardiology, which treats this.
heart murmur => Cardiology | Heart murmur: showing Cardiology, which treats this.
heart failure => Cardiology | Heart failure: showing Cardiology, which treats this.
skin => Dermatology | Skin: showing Dermatology, which treats this.
skin biopsy => nothing | Not used: skin biopsy.
back pain => nothing | Choose the specialty for “back pain”: Orthopedics or Physical Therapy.
bad back => nothing | Not used: bad back.
diabetes in Warwick => Endocrinology + Warwick | Diabetes: showing Endocrinology, which treats this.
diabetes medication => nothing | Not used: diabetes medication.
diabetes doctor near Providence who takes Medicaid for kids => Endocrinology + children + within 10 miles of Providence + Medicaid | Diabetes: showing Endocrinology, which treats this.
asthma new patients spanish => Pulmonology + new patients + Spanish | Asthma: showing Pulmonology, which treats this.
asthma portuguese => nothing | Not used: asthma portuguese.
no knee pain => nothing | Not used: no knee pain.
cardiologist for migraines => Cardiology | Not used: migraines.
bleeding disorder => nothing | This directory has no offices under Hematology (“bleeding disorder”).
vision loss => nothing | Not used: vision loss.
hormone therapy => nothing | Not used: hormone therapy.
massage therapy => nothing | Not used: massage therapy.
infusion therapy => nothing | Not used: infusion therapy.
hand therapy => nothing | Not used: hand therapy.
therapy => nothing | Choose the specialty for “therapy”: Behavioral Health or Physical Therapy.
therapist => nothing | Choose the specialty for “therapist”: Behavioral Health or Physical Therapy.
mental health therapist => Behavioral Health
vision insurance => nothing | Not used: vision.
eye insurance => nothing | Not used: eye.
insurance for eye doctor => Ophthalmology

# clinic: a place comes before an everyday word
Anthem => nothing | No plan in this directory has “Anthem” in its name. See every plan in Filters.
cardiologist in Anthem => Cardiology + Anthem, AZ
cardiologist in Colon => Cardiology + Colon, MI
colon => Gastroenterology | Colon: showing Gastroenterology, which treats this.
colon problems => Gastroenterology | Colon: showing Gastroenterology, which treats this.
cardiologist near Aetna => Cardiology + within 10 miles of Aetna, MI
cardiologist in Lupus => Cardiology + Lupus, MO
Lupus, MO => Lupus, MO
cardiologist in Cataract => Cardiology + Cataract, WI
cardiologist near Laboratory => Cardiology + within 10 miles of Laboratory, PA
Foots Creek, OR => Foots Creek, OR
cardiologist in Foots Creek => Cardiology + Foots Creek, OR
Hand County => Hand County, SD
Sleepy Eye => Sleepy Eye, MN
dermatologist near Sleepy Eye => Dermatology + within 10 miles of Sleepy Eye, MN
Heart Butte => Heart Butte, MT
Blue Ridge => Blue Ridge, VA
Spanish Fork => Spanish Fork, UT
diabetes in Anthem => Endocrinology + Anthem, AZ | Diabetes: showing Endocrinology, which treats this.
insurance from Anthem => nothing | No plan in this directory has “Anthem” in its name. See every plan in Filters.
cardiologist in Center => Cardiology + Center, PA

# own towns Anthem and Colon: the clinic’s own town comes first
Anthem => Anthem
Colon => Colon
cardiologist in Anthem => Cardiology + Anthem
cardiologist in Colon => Cardiology + Colon
diabetes Colon => Endocrinology + Colon | Diabetes: showing Endocrinology, which treats this.

# own plan Aetna: the clinic’s own plan comes first
Aetna => Aetna
aetna cardiologist => Cardiology + Aetna
insurance from Aetna => Aetna
cardiologist in Aetna => Cardiology + Aetna, MI

# clinic: “pt” is the patient or physical therapy
PT => Physical Therapy
PT near Warwick => Physical Therapy + within 10 miles of Warwick
needs PT => Physical Therapy
physical therapy => Physical Therapy
diabetic pt => Endocrinology | Diabetic: showing Endocrinology, which treats this.
pt with asthma => Pulmonology | Asthma: showing Pulmonology, which treats this.
pt has medicaid => Medicaid
pts with knee pain => Orthopedics | Knee pain: showing Orthopedics, which treats this.
pt with back pain in Warwick => Warwick | Choose the specialty for “back pain”: Orthopedics or Physical Therapy.
pt needs cardiologist => Cardiology
new pt cardiology => Cardiology + new patients
new patient PT => Physical Therapy + new patients
pediatric pt with eczema => Dermatology + children | Eczema: showing Dermatology, which treats this.
ortho PT => Orthopedics | Not used: pt.
Pt Pleasant => nothing | Not used: pt pleasant.
Pt Pleasant NJ => Point Pleasant, NJ
cardiologist near Pt Pleasant => Cardiology + within 10 miles of Point Pleasant, NJ

# clinic: one and more than one
wart => Dermatology | Wart: showing Dermatology, which treats this.
warts => Dermatology | Warts: showing Dermatology, which treats this.
gallstone => nothing | This directory has no offices under General Surgery (“gallstone”).
gallstones => nothing | This directory has no offices under General Surgery (“gallstones”).
varicose vein => Vascular Surgery | Varicose vein: showing Vascular Surgery, which treats this.
varicose veins => Vascular Surgery | Varicose veins: showing Vascular Surgery, which treats this.
migraine => Neurology | Migraine: showing Neurology, which treats this.
migraines => Neurology | Migraines: showing Neurology, which treats this.
foots => nothing | Not used: foots.

# clinic: two words together
hip and knee => Orthopedics | Hip, knee: showing Orthopedics, which treats this.
knee and hip => Orthopedics | Knee, hip: showing Orthopedics, which treats this.
rash and asthma => nothing | Choose the specialty for “rash, asthma”: Dermatology or Pulmonology.
diabetes and high blood pressure => nothing | Choose the specialty for “diabetes, high blood pressure”: Endocrinology or Cardiology.
foot and ankle => Orthopedics | Foot, ankle: showing Orthopedics, which treats this.

# clinic: an insurer’s short name
blue cross => Blue Cross Blue Shield PPO
bluecross => Blue Cross Blue Shield PPO | Bluecross: showing Blue Cross Blue Shield PPO.
BCBS => Blue Cross Blue Shield PPO | BCBS: showing Blue Cross Blue Shield PPO.
anthem blue cross => nothing | No plan in this directory has “Anthem” in its name. See every plan in Filters.
united => UnitedHealthcare | United: showing UnitedHealthcare.
united health => UnitedHealthcare | United health: showing UnitedHealthcare.
united healthcare => UnitedHealthcare | United healthcare: showing UnitedHealthcare.
UHC => UnitedHealthcare | UHC: showing UnitedHealthcare.
cardiologist UHC => Cardiology + UnitedHealthcare | UHC: showing UnitedHealthcare.
cardiologist united => Cardiology | Not used: united.
aetna => nothing | No plan in this directory has “Aetna” in its name. See every plan in Filters.
humana => nothing | No plan in this directory has “Humana” in its name. See every plan in Filters.
medicare advantage => nothing | No plan in this directory has “Medicare Advantage” in its name. See every plan in Filters.
medical assistance => Medicaid | Medical assistance: showing Medicaid.

# gynecology without obstetrics: gynecology is not pregnancy care
pregnant => nothing | This directory has no offices under Obstetrics and Gynecology or Midwifery (“pregnant”).
pregnancy => nothing | This directory has no offices under Obstetrics and Gynecology or Midwifery (“pregnancy”).
prenatal => nothing | This directory has no offices under Obstetrics and Gynecology or Midwifery (“prenatal”).
obstetrician => nothing | This directory has no offices under Obstetrics and Gynecology (“obstetrician”).
OB => nothing | This directory has no offices under Obstetrics and Gynecology (“OB”).
gynecologist => Gynecology
menopause => Gynecology | Menopause: showing Gynecology, which includes this.
pap smear => Gynecology | Pap smear: showing Gynecology, which includes this.
birth control => Gynecology | Birth control: showing Gynecology, which includes this.

# women’s health without obstetrics: nor is women’s health
pregnant => nothing | This directory has no offices under Obstetrics and Gynecology or Midwifery (“pregnant”).
obstetrician => nothing | This directory has no offices under Obstetrics and Gynecology (“obstetrician”).
OB => nothing | This directory has no offices under Obstetrics and Gynecology (“OB”).
gynecologist => Women’s Health
menopause => Women’s Health | Menopause: showing Women’s Health, which includes this.

# obstetrics and gynecology: one office for both
pregnant => Obstetrics and Gynecology | Pregnant: showing Obstetrics and Gynecology, which includes this.
obstetrician => Obstetrics and Gynecology
OB => Obstetrics and Gynecology
gynecologist => Obstetrics and Gynecology
menopause => Obstetrics and Gynecology | Menopause: showing Obstetrics and Gynecology, which includes this.
birth control => Obstetrics and Gynecology | Birth control: showing Obstetrics and Gynecology, which includes this.

# heart surgery and children’s dentistry of their own: the closest name wins
heart surgeon => Cardiac Surgery
cardiac surgeon => Cardiac Surgery
heart doctor => Cardiology
cardiac => Cardiology
dentist => Dentistry
pediatric dentist => Pediatric Dentistry
kids dentist => Pediatric Dentistry
pediatric cardiologist => Cardiology + children

# clinic: no office of that kind
heart surgeon => nothing | This directory has no offices under Cardiac Surgery (“heart surgeon”).
pediatric dentist => children | This directory has no offices under Dentistry (“dentist”).
dentist => nothing | This directory has no offices under Dentistry (“dentist”).
podiatrist => nothing | This directory has no offices under Podiatry (“podiatrist”).`

describe('what a front desk types', () => {
  for (const section of TABLE.trim().split('\n\n')) {
    const [title, ...rows] = section.split('\n'), [name, why] = title.slice(2).split(': ')
    it(`${why} (${name})`, () => {
      for (const row of rows) {
        const typed = row.split(' => ')[0]
        expect(`${typed} => ${reads(typed, lists[name])}`).toBe(row)
      }
    })
  }
})
