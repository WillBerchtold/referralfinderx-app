import type { NewValue } from '../lib/types'

/** "New specialty", "New town": a value a suggestion would add to the lists,
 *  said by its kind -- the one wording the add-an-office review step and the
 *  reviewer's check share. */
export const NEW_KIND_LABEL: Record<NewValue['kind'], string> = {
  specialty: 'New specialty',
  subspecialty: 'New subspecialty',
  location: 'New town',
  region: 'New region',
  insurance: 'New insurance plan',
}
