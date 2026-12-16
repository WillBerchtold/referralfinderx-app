import { fireEvent, screen } from '@testing-library/react'
import type { PlaceOption } from '../lib/types'

/*
 * The town list the form tests load (`api.listPlaces`)
 * and the one way a test picks a town in a form's Town field. Ids are typed
 * as the API sends them; the names are the ones the tests already used.
 */

const town = (id: string, label: string, state: string, county: string): PlaceOption =>
  ({ id: `town:${id}`, kind: 'town', label, state, county_id: county, count: 1 })

export const TEST_PLACES: PlaceOption[] = [
  { id: 'county:55059', kind: 'county', label: 'Kenosha County', state: 'WI', count: 3 },
  { id: 'county:55133', kind: 'county', label: 'Waukesha County', state: 'WI', count: 3 },
  { id: 'county:55101', kind: 'county', label: 'Racine County', state: 'WI', count: 1 },
  { id: 'county:55055', kind: 'county', label: 'Jefferson County', state: 'WI', count: 1 },
  { id: 'county:41039', kind: 'county', label: 'Lane County', state: 'OR', count: 2 },
  town('5505900001', 'Trevor', 'WI', '55059'),
  town('5505573760', 'Fort Atkinson', 'WI', '55055'),
  town('5513359000', 'Waukesha', 'WI', '55133'),
  town('5513319180', 'New Berlin', 'WI', '55133'),
  town('5510174300', 'Caledonia', 'WI', '55101'),
  town('5505900002', 'Sample Town', 'WI', '55059'),
  town('5505900003', 'Riverside', 'WI', '55133'),
  town('4103907000', 'Eugene', 'OR', '41039'),
  { id: 'place:4103907000:whiteaker', kind: 'place', label: 'Whiteaker (Eugene)', state: 'OR', county_id: '41039', parent: 'town:4103907000', count: 1 },
]

/** `api.listPlaces()` as the mocks answer it. */
export const placesAnswer = () => Promise.resolve({ options: TEST_PLACES.map((p) => ({ ...p })), legacy: {} })

/** Opens the `index`th Town field, types `typed` and picks the row named `label` (default: what was typed). */
export function pickTown(index: number, typed: string, label: string = typed, name = 'Town') {
  fireEvent.click(screen.getAllByRole('combobox', { name })[index])
  const box = screen.getByRole('combobox', { name: 'Type a town' })
  fireEvent.change(box, { target: { value: typed } })
  fireEvent.click(screen.getByRole('option', { name: label }))
}
