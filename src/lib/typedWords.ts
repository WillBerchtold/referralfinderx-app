import { answerWord } from './columns'

/** The three-answer fields: stored as `accepted` / `declined` / `unknown`. */
const isAnswerField = (field: string) => field === 'new_patients' || field === 'spanish' || field.startsWith('insurance.')

/** The words a stored answer prints as: "Not taking new patients", "Speaks Spanish". */
const ANSWER_PHRASES: Record<'new_patients' | 'spanish', Record<'accepted' | 'declined', string>> = {
  new_patients: { accepted: 'Taking new patients', declined: 'Not taking new patients' },
  spanish: { accepted: 'Speaks Spanish', declined: 'Does not speak Spanish' },
}

/**
 * A request's value as the reviewer reads it: a three-answer field's stored
 * code (`accepted`) in words, never the raw code; anything else as typed.
 */
export function typedWords(field: string, raw: string): string {
  if (!isAnswerField(field)) return raw
  const v = raw.trim().toLowerCase()
  if (v !== 'accepted' && v !== 'declined' && v !== 'unknown') return raw
  if (field.startsWith('insurance.')) return answerWord('insurance', v)
  const key = field as 'new_patients' | 'spanish'
  return v === 'unknown' ? answerWord(key, v) : ANSWER_PHRASES[key][v]
}
