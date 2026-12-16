import type { OfficeSearchField } from '../../lib/types'

/**
 * What the name box can search. "Name" is the default and what nearly every
 * search is: an office, practice or group name -- and, when no office or
 * practice has that name, a doctor's (Search.tsx falls back to
 * `search_field=person`), so the one box answers the placeholder's promise.
 * The rest are for the case the name is what you can't remember: a doctor
 * by name or NPI, a number off a fax cover sheet, something in the shared
 * notes.
 *
 * `shorter` are the placeholders, in order, for when the whole one won't
 * fit the box (a 1024 screen, a phone): the Search by label beside it
 * already names the field, so they only say what to type. NameBox shows
 * the first that fits at the current text size; the last of each list is
 * short enough to fit whole on a 360 phone at 125 % text, so a placeholder
 * is never cut (no "Office or doc…" at 390 with 125 % text).
 * A last step never repeats the field chooser's own label beside it ("Name"
 * next to "Name ▾" reads as a doubled word).
 */
export const NAME_FIELDS: {
  value: OfficeSearchField; label: string; placeholder: string; shorter: string[]; ariaLabel: string
}[] = [
  { value: 'provider_name', label: 'Name', placeholder: 'Find an office, practice or doctor by name', shorter: ['Office, practice or doctor', 'Office or doctor', 'Search'], ariaLabel: 'Find an office, practice or doctor by name' },
  { value: 'person', label: 'Doctor or NPI', placeholder: 'Find a doctor by name, or type an NPI', shorter: ['Doctor’s name or NPI', 'Name or NPI'], ariaLabel: 'Find a doctor by name or NPI' },
  { value: 'phone', label: 'Phone', placeholder: 'Find an office by phone, any format', shorter: ['Any format'], ariaLabel: 'Find an office by phone number' },
  { value: 'fax', label: 'Fax', placeholder: 'Find an office by fax, any format', shorter: ['Any format'], ariaLabel: 'Find an office by fax number' },
  { value: 'notes', label: 'Shared notes', placeholder: 'Search the offices’ shared notes', shorter: ['Words in the notes', 'Any words'], ariaLabel: 'Search shared office notes' },
]

export const nameField = (f: OfficeSearchField) => NAME_FIELDS.find((s) => s.value === f) ?? NAME_FIELDS[0]

/**
 * The intake form's first cell for
 * each field -- its label over the box ("Office or doctor") and the box's
 * own words ("Type a name"), with shorter words for a narrow box. Neither
 * repeats the Search by choice's label beside them.
 */
export const NAME_CELL: Record<OfficeSearchField, { label: string; placeholder: string; shorter: readonly string[] }> = {
  provider_name: { label: 'Office or doctor', placeholder: 'Type a name', shorter: [] },
  person: { label: 'Doctor', placeholder: 'Type a name or NPI', shorter: ['Name or NPI'] },
  phone: { label: 'Phone number', placeholder: 'Type it in any format', shorter: ['Any format'] },
  fax: { label: 'Fax number', placeholder: 'Type it in any format', shorter: ['Any format'] },
  notes: { label: 'Notes', placeholder: 'Type any words', shorter: ['Any words'] },
}
