import { describe, expect, it } from 'vitest'
import { fixtureApi } from './fixtureApi'
import type { ChangeRequest, ChangeRequestPayload, OfficePage, OfficePointsPage } from '../lib/types'
import townCenters from './sampleData/town-centers.json'

/** Approving a request in the sample writes what the API's approval writes: the office, the request and its history. */

const send = (change_type: 'update' | 'add_offices', payload: ChangeRequestPayload, office_id?: number) =>
  fixtureApi.submitChangeRequest!({ change_type, payload, office_id, changes_summary: 'A change' })
const office = (id: number) => fixtureApi.getOffice!(id)
const listed = async (name: string) => ((await fixtureApi.listOffices!({ name, search_field: 'provider_name' })) as OfficePage).rows

describe('fixture: an approved request', () => {
  it('reaches the office, its history, and the queue as a new row', async () => {
    const before = await office(29)
    const sent = await send('update', { phone: '(262) 555-0188', Medicaid: 'accepted', notes: before.notes, age_ranges: [{ min_age_months: 0, under_age_months: 216, tag_id: null }] }, 29)
    const waiting = (await fixtureApi.listChangeRequests!('Pending')).find((r) => r.id === sent.id)!
    const done = await fixtureApi.approveChangeRequest!(sent.id, { phone: '(262) 555-0187' })
    expect(done).toMatchObject({ status: 'Approved', affected: [], new_values: [], offices: [{ id: 29 }], payload: { phone: '(262) 555-0187' }, changed_count: 3 })
    const after = await office(29)
    expect(after).toMatchObject({ phone: '(262) 555-0187', ages_text: 'Children under 18' })
    expect(after.insurance).toEqual({ ...before.insurance, Medicaid: 'accepted' })
    expect((await listed(before.provider_name))[0].phone).toBe('(262) 555-0187')
    // The row the page held is left alone; the queue has a new one, so its card redraws.
    expect(waiting.status).toBe('Pending')
    const rows = await fixtureApi.listChangeRequests!('all') as ChangeRequest[]
    expect(rows.find((r) => r.id === sent.id)?.status).toBe('Approved')
    const history = await fixtureApi.officeHistory!(29)
    expect(history.events[0]).toMatchObject({ outcome: 'approved', changes: [{ field: 'phone', after: '(262) 555-0187' }, { field: 'Medicaid', kind: 'insurance' }, { field: 'notes' }, { field: 'age_ranges', kind: 'ages' }] })
  })

  it('changes nothing when rejected, or approved a second time', async () => {
    const { phone } = await office(24)
    const no = await send('update', { phone: '(262) 555-0186' }, 24)
    await fixtureApi.rejectChangeRequest!(no.id, 'Old number')
    await fixtureApi.approveChangeRequest!(no.id)
    expect((await office(24)).phone).toBe(phone)
  })

  it('closes an office today, or keeps a later day ahead', async () => {
    const now = await fixtureApi.proposeClosure!(24, { reason: 'Retired' })
    await fixtureApi.approveChangeRequest!(now.id)
    expect(await office(24)).toMatchObject({ is_closed: true, closure: { reason: 'Retired' } })
    const later = await fixtureApi.proposeClosure!(23, { reason: 'Moves', closed_on: '2999-01-01' })
    await fixtureApi.approveChangeRequest!(later.id)
    expect(await office(23)).toMatchObject({ is_closed: false, closing_on: '2999-01-01' })
    const open = await fixtureApi.proposeReopen!(24, 'Back')
    await fixtureApi.approveChangeRequest!(open.id)
    expect(await office(24)).toMatchObject({ is_closed: false, closure: null })
  })

  it('adds one office for each place', async () => {
    const shared = { provider_name: 'Pellwick Audiology', specialties: ['Audiology'], specialty: 'Audiology', new_patients: 'accepted', Medicare: 'accepted' }
    const sent = await send('add_offices', { ...shared, locations: [{ location: 'Caledonia', town: 'town:5510111725' }, { location: 'Waukesha', town: 'town:5513384250' }] })
    const done = await fixtureApi.approveChangeRequest!(sent.id)
    const rows = await listed('Pellwick')
    expect(rows.map((o) => o.location).sort()).toEqual(['Caledonia', 'Waukesha'])
    expect(rows[0]).toMatchObject({ specialty: 'Audiology', new_patients: 'accepted', insurance: { Medicare: 'accepted' } })
    expect(done.office_ids.sort()).toEqual(rows.map((o) => o.id).sort())
  })

  it('answers where an office stands on the map, so its page asks no other host', async () => {
    expect(await fixtureApi.officePlace!(10)).toMatchObject({ status: 'placed', source: 'directory', can_place: false })
  })

  it('a new office from the form is found by its town, as the list writes that town', async () => {
    // The form sends one place as `add_office`, with the town by id and its short name beside it.
    const sent = await fixtureApi.submitChangeRequest!({
      change_type: 'add_office', changes_summary: 'New office: Fernbrook Skin',
      payload: { provider_name: 'Fernbrook Skin', specialty: 'Dermatology', specialties: ['Dermatology'], town: 'town:5507953000', location: 'Milwaukee' },
    })
    const id = (await fixtureApi.approveChangeRequest!(sent.id)).office_id!
    expect(await office(id)).toMatchObject({ location: 'Milwaukee, WI', region: 'Milwaukee County' })
    const search = { specialty: 'Dermatology', locations: ['town:5507953000'] }
    expect(((await fixtureApi.listOffices!(search)) as OfficePage).rows.map((o) => o.id)).toContain(id)
    expect((await fixtureApi.listOfficePoints!(search) as OfficePointsPage).unplaced).toBe(1)
    expect((await fixtureApi.officePlace!(id)).start).toMatchObject({ near: 'town' })
  })

  it('a new office has no place on the map until a person gives it one, at its own town', async () => {
    const pins = async (name: string) => (await fixtureApi.listOfficePoints!({ name, search_field: 'provider_name' })) as OfficePointsPage
    const sent = await send('add_offices', { provider_name: 'Larkmoor Hearing', specialty: 'Audiology', locations: [{ location: 'Milwaukee, WI', town: 'town:5507953000', address_line: '40 Sample Street' }] })
    const id = (await fixtureApi.approveChangeRequest!(sent.id)).office_id!
    expect(await fixtureApi.officePlace!(id)).toMatchObject({ status: 'unplaced', point: null, can_place: true, can_undo: false, start: { near: 'town', lat: townCenters.towns['Milwaukee, WI'].lat } })
    expect(await pins('Larkmoor')).toMatchObject({ points: [], total: 1, unplaced: 1 })

    const spot = { lat: 43.05, lon: -87.95 }
    expect(await fixtureApi.placeOffice!(id, spot)).toMatchObject({ status: 'placed', source: 'person', point: spot, can_undo: true })
    expect(await pins('Larkmoor')).toMatchObject({ points: [{ id, ...spot }], unplaced: 0 })
    expect((await fixtureApi.removeOfficePlace!(id)).point).toBeNull()
    expect((await fixtureApi.undoOfficePlace!(id)).point).toEqual(spot)
    expect(await fixtureApi.undoOfficePlace!(id)).toMatchObject({ status: 'unplaced', can_undo: false })
    // The sample's own offices keep their places.
    await expect(fixtureApi.placeOffice!(10, spot)).rejects.toThrow('keep their places')
  })
})
