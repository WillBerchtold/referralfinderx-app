import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'

/**
 * One request for several new names. On a `standardList` picker a
 * name that matches nothing goes into "Names to ask for" under the field, never into the office; one button sends
 * them all as one request. Names are fictional or real standard names; nothing
 * here is clinic text.
 */

vi.mock('../lib/supabase', () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: 'clinic-token' } } }) } },
}))

const role = vi.hoisted(() => ({ current: 'steward' as string }))
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ profile: { role: role.current, release1: true } }) }))

import { api, ApiError } from '../lib/api'
import SpecialtyPicker from './SpecialtyPicker'
import { AskOrReportContext } from '../lib/tickets'
import { fixtureApi } from '../dev/fixtureApi'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

if (typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = () => {}
}

const OPTIONS = [{ value: 'Neurology', count: 2 }, { value: 'Pulmonology', count: 3 }]

const CARDIOLOGY = {
  key: 'specialty:cardiology', canonical: 'Cardiology', kind: 'specialty', rule: 'canonical', matched: 'Cardiology',
  stands_for: [], note: '', look_alikes: [], exact: true,
}

let suggest: ReturnType<typeof vi.fn>
let requestAddition: ReturnType<typeof vi.fn>

beforeEach(() => {
  role.current = 'steward'
  suggest = vi.fn(async (_kind: string, q: string) => {
    const p = q.trim().toLowerCase()
    return p === 'cardiology' || p === 'cardio' ? [{ ...CARDIOLOGY, matched: q.trim() }] : []
  })
  requestAddition = vi.fn(async () => ({ ticket_id: 't1', ref: 'R-1', kind: 'specialty', names: 1 }))
  vi.spyOn(api, 'suggestVocabulary').mockImplementation(suggest as never)
  vi.spyOn(api, 'requestAddition').mockImplementation(requestAddition as never)
})

const changes: string[][] = []

function Harness({
  mode = 'specialties' as 'specialties' | 'tags',
  standardList = true,
  open = vi.fn(),
  shell = true,
  initial = [] as string[],
}) {
  const [value, setValue] = useState<string[]>(initial)
  const picker = (
    <SpecialtyPicker
      mode={mode}
      value={value}
      onChange={(v) => { changes.push(v); setValue(v) }}
      options={OPTIONS}
      ariaLabel="Specialties"
      standardList={standardList}
    />
  )
  return (
    <>
      {shell ? <AskOrReportContext.Provider value={{ open }}>{picker}</AskOrReportContext.Provider> : picker}
      <output data-testid="value">{value.join('|')}</output>
    </>
  )
}

const typeInto = (text: string) => {
  const input = screen.getByRole('combobox')
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: text } })
}

async function addName(text: string) {
  typeInto(text)
  fireEvent.click(await screen.findByRole('button', { name: 'Add to the request' }))
}

const requestList = () => screen.getByRole('list', { name: 'Names to ask for' })
const listed = () => within(requestList()).getAllByRole('listitem').map((li) => li.firstChild?.textContent)
const sendButton = () => screen.getByRole('button', { name: /^Ask ReferralFinderX to add \d+ names?$/ })

const FIVE = ['Lymphedema clinic', 'Wound care center', 'Lactation support', 'Travel medicine', 'Hand therapy']

beforeEach(() => { changes.length = 0 })

describe('an unmatched name goes into "Names to ask for", never into the office', () => {
  it('the "No matches" action reads "Add to the request"; the name is listed under the field; the office is unchanged', async () => {
    render(<Harness />)
    typeInto('Lymphedema clinic')
    expect(await screen.findByText(/No matches for/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ask us to add it' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Add to the request' }))
    expect(listed()).toEqual(['Lymphedema clinic'])
    expect(changes).toEqual([])
    expect(screen.getByTestId('value').textContent).toBe('')
    expect(requestAddition).not.toHaveBeenCalled()
  })

  it('five names (specialties field) → one request with five names, list specialty, no text', async () => {
    render(<Harness />)
    for (const n of FIVE) await addName(n)
    expect(listed()).toEqual(FIVE)
    fireEvent.click(sendButton())
    await waitFor(() => expect(requestAddition).toHaveBeenCalledTimes(1))
    const body = requestAddition.mock.calls[0][0]
    expect(body).toEqual({
      kind: 'specialty',
      names: FIVE.map((name) => ({ name, list: 'specialty' })),
      tech_details: expect.any(Object),
    })
    expect(body).not.toHaveProperty('text')
    expect(changes).toEqual([])
  })

  it('the subspecialty field sends list subspecialty', async () => {
    render(<Harness mode="tags" />)
    await addName('Lymphedema clinic')
    await addName('Wound care center')
    fireEvent.click(sendButton())
    await waitFor(() => expect(requestAddition).toHaveBeenCalledWith({
      kind: 'specialty',
      names: [{ name: 'Lymphedema clinic', list: 'subspecialty' }, { name: 'Wound care center', list: 'subspecialty' }],
      tech_details: expect.any(Object),
    }))
  })

  it('a name already listed (any case or spacing) is not listed twice', async () => {
    render(<Harness />)
    await addName('Lymphedema clinic')
    await addName('  lymphedema   CLINIC ')
    expect(listed()).toEqual(['Lymphedema clinic'])
  })

  it('× removes a name from the request', async () => {
    render(<Harness />)
    await addName('Lymphedema clinic')
    await addName('Wound care center')
    fireEvent.click(screen.getByRole('button', { name: 'Remove Lymphedema clinic from the request' }))
    expect(listed()).toEqual(['Wound care center'])
  })

  it('at 10 names the action is disabled with a plain reason', async () => {
    render(<Harness />)
    for (let i = 1; i <= 10; i++) await addName(`Fictional clinic ${i}`)
    expect(listed()).toHaveLength(10)
    typeInto('Fictional clinic 11')
    const action = await screen.findByRole('button', { name: 'Add to the request' })
    expect(action).toBeDisabled()
    expect(screen.getByText('A request holds up to 10 names. Send these first.')).toBeInTheDocument()
    fireEvent.click(action)
    expect(listed()).toHaveLength(10)
  })

  it('a name the list knows ("cardio") never reaches the request list', async () => {
    render(<Harness />)
    typeInto('cardio')
    await waitFor(() => expect(suggest).toHaveBeenCalledWith('specialty', 'cardio'))
    await waitFor(() => expect(screen.getAllByRole('option').length).toBeGreaterThan(0))
    expect(screen.queryByRole('button', { name: 'Add to the request' })).toBeNull()
    expect(screen.queryByRole('list', { name: 'Names to ask for' })).toBeNull()
  })
})

describe('the send button, success and failure', () => {
  it('the button counts the names; singular for one', async () => {
    render(<Harness />)
    expect(screen.queryByRole('button', { name: /Ask ReferralFinderX to add/ })).toBeNull()
    await addName('Lymphedema clinic')
    expect(sendButton()).toHaveTextContent('Ask ReferralFinderX to add 1 name')
    await addName('Wound care center')
    await addName('Lactation support')
    expect(sendButton()).toHaveTextContent('Ask ReferralFinderX to add 3 names')
  })

  it('the technical details note sits with the button', async () => {
    render(<Harness />)
    await addName('Lymphedema clinic')
    expect(screen.getByRole('button', { name: /Technical details sent with this request/ })).toBeInTheDocument()
  })

  it('success clears the list and says "One request for 3 names."', async () => {
    requestAddition.mockResolvedValue({ ticket_id: 't1', ref: 'R-1', kind: 'specialty', names: 3 })
    render(<Harness />)
    for (const n of FIVE.slice(0, 3)) await addName(n)
    fireEvent.click(sendButton())
    expect(await screen.findByText('Sent to ReferralFinderX. One request for 3 names.')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Names to ask for' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Ask ReferralFinderX to add/ })).toBeNull()
  })

  it('one name sent reads "One request for 1 name."', async () => {
    render(<Harness />)
    await addName('Lymphedema clinic')
    fireEvent.click(sendButton())
    expect(await screen.findByText('Sent to ReferralFinderX. One request for 1 name.')).toBeInTheDocument()
  })

  it('a failure keeps the list and says so in a plain sentence', async () => {
    requestAddition.mockRejectedValue(new TypeError('Failed to fetch'))
    render(<Harness />)
    await addName('Lymphedema clinic')
    await addName('Wound care center')
    fireEvent.click(sendButton())
    expect(await screen.findByText('Could not send that. Try again.')).toBeInTheDocument()
    expect(listed()).toEqual(['Lymphedema clinic', 'Wound care center'])
    expect(sendButton()).toBeEnabled()
  })

  it('a refusal with the server\'s own sentence shows it, list kept', async () => {
    requestAddition.mockRejectedValue(new ApiError(400, 'Name 2 looks like patient information. Nothing was sent.'))
    render(<Harness />)
    await addName('Lymphedema clinic')
    await addName('Wound care center')
    fireEvent.click(sendButton())
    expect(await screen.findByText('Name 2 looks like patient information. Nothing was sent.')).toBeInTheDocument()
    expect(listed()).toHaveLength(2)
  })
})

describe('the server says a name is on the standard list', () => {
  const refusal = () => {
    const e = new ApiError(400, 'Request failed (400)', 'on_standard_list')
    e.onStandardList = [{ index: 1, name: 'Cardiology', key: 'specialty:cardiology', kind: 'specialty' }]
    return e
  }

  it('the named name leaves the list; "We use the name Cardiology." with "Add Cardiology"; the rest stay', async () => {
    requestAddition.mockRejectedValueOnce(refusal())
    render(<Harness />)
    await addName('Lymphedema clinic')
    await addName('Kardiologie')
    await addName('Wound care center')
    fireEvent.click(sendButton())
    const line = await screen.findByText((_, el) => el?.textContent === 'We use the name Cardiology.' && el.tagName === 'SPAN')
    expect(within(line).getByText('Cardiology').tagName).toBe('B')
    expect(listed()).toEqual(['Lymphedema clinic', 'Wound care center'])
    expect(screen.queryByText(/Sent to ReferralFinderX/)).toBeNull()
    expect(sendButton()).toHaveTextContent('Ask ReferralFinderX to add 2 names')
    expect(changes).toEqual([])
  })

  it('"Add Cardiology" picks it into the field like any library pick, and its line goes', async () => {
    requestAddition.mockRejectedValueOnce(refusal())
    render(<Harness />)
    await addName('Lymphedema clinic')
    await addName('Kardiologie')
    fireEvent.click(sendButton())
    fireEvent.click(await screen.findByRole('button', { name: 'Add Cardiology' }))
    await waitFor(() => expect(screen.getByTestId('value').textContent).toBe('Cardiology'))
    expect(screen.queryByRole('button', { name: 'Add Cardiology' })).toBeNull()
    expect(listed()).toEqual(['Lymphedema clinic'])
  })

  it('"Add Cardiology" still picks it when the look-up fails', async () => {
    requestAddition.mockRejectedValueOnce(refusal())
    render(<Harness />)
    await addName('Lymphedema clinic')
    await addName('Kardiologie')
    fireEvent.click(sendButton())
    const add = await screen.findByRole('button', { name: 'Add Cardiology' })
    suggest.mockRejectedValue(new TypeError('Failed to fetch'))
    fireEvent.click(add)
    await waitFor(() => expect(screen.getByTestId('value').textContent).toBe('Cardiology'))
    expect(listed()).toEqual(['Lymphedema clinic'])
  })

  it('the API reads the refusal\'s items into the error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      statusText: '',
      headers: new Headers(),
      json: async () => ({
        detail: { code: 'on_standard_list', items: [{ index: 0, name: 'Cardiology', key: 'specialty:cardiology', kind: 'specialty' }] },
      }),
    }))
    vi.mocked(api.requestAddition).mockRestore()
    const err = await api.requestAddition({ kind: 'specialty', names: [{ name: 'cardio', list: 'specialty' }] }).catch((e: ApiError) => e) as ApiError
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(400)
    expect(err.code).toBe('on_standard_list')
    expect(err.onStandardList).toEqual([{ index: 0, name: 'Cardiology', key: 'specialty:cardiology', kind: 'specialty' }])
    // The sentence never carries the typed words.
    expect(err.message).not.toMatch(/cardio\b/)
  })

  it('the dev stand-in answers names: a count, and on_standard_list for a standard name or short form', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const ok = await fixtureApi.requestAddition!({
        kind: 'specialty',
        names: [{ name: 'Lymphedema clinic', list: 'specialty' }, { name: 'lymphedema  clinic', list: 'specialty' }, { name: 'Fictional sample clinic', list: 'subspecialty' }],
      })
      expect(ok).toMatchObject({ kind: 'specialty', names: 2 })
      const err = await fixtureApi.requestAddition!({
        kind: 'specialty',
        names: [{ name: 'Lymphedema clinic', list: 'specialty' }, { name: 'cardio', list: 'specialty' }, { name: 'GI', list: 'specialty' }],
      }).catch((e: ApiError) => e) as ApiError
      expect(err).toBeInstanceOf(ApiError)
      expect(err.code).toBe('on_standard_list')
      expect(err.onStandardList).toEqual([
        { index: 1, name: 'Cardiology', key: 'specialty:cardiology', kind: 'specialty' },
        { index: 2, name: 'Gastroenterology', key: 'specialty:gastroenterology', kind: 'specialty' },
      ])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('roles and the plain path', () => {
  it('Basic (staff) gets the list and sends it', async () => {
    role.current = 'staff'
    render(<Harness />)
    await addName('Lymphedema clinic')
    fireEvent.click(sendButton())
    await waitFor(() => expect(requestAddition).toHaveBeenCalledWith({
      kind: 'specialty', names: [{ name: 'Lymphedema clinic', list: 'specialty' }], tech_details: expect.any(Object),
    }))
  })

  it('Master (owner) gets the list too', async () => {
    role.current = 'owner'
    render(<Harness />)
    await addName('Lymphedema clinic')
    expect(listed()).toEqual(['Lymphedema clinic'])
  })

  it('Lite gets "Tell us in Ask or report", no list and nothing sent', async () => {
    role.current = 'lite'
    const open = vi.fn()
    render(<Harness open={open} />)
    typeInto('Lymphedema clinic')
    expect(await screen.findByText(/No matches for/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add to the request' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Tell us in Ask or report' }))
    expect(open).toHaveBeenCalledWith({ category: 'data_problem' })
    expect(requestAddition).not.toHaveBeenCalled()
  })

  it('Lite outside the app shell: only the plain line', async () => {
    role.current = 'lite'
    render(<Harness shell={false} />)
    typeInto('Lymphedema clinic')
    expect(await screen.findByText(/No matches for/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add to the request' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Tell us in Ask or report' })).toBeNull()
  })

  it('the plain path (no standardList) keeps the single ask', async () => {
    render(<Harness standardList={false} />)
    typeInto('Lymphedema clinic')
    fireEvent.click(await screen.findByRole('button', { name: 'Ask us to add it' }))
    expect(screen.queryByRole('list', { name: 'Names to ask for' })).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: 'Ask us to add it' }))
    await waitFor(() => expect(requestAddition).toHaveBeenCalledWith({ kind: 'specialty', text: 'Lymphedema clinic', tech_details: expect.any(Object) }))
  })

  it('Basic on the plain path is still pointed to Ask or report', async () => {
    role.current = 'staff'
    render(<Harness standardList={false} />)
    typeInto('Lymphedema clinic')
    expect(await screen.findByRole('button', { name: 'Tell us in Ask or report' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add to the request' })).toBeNull()
  })
})

describe('keyboard and screen reader', () => {
  it('the list is labelled; every remove button names its name; the sent line is a polite status', async () => {
    render(<Harness />)
    await addName('Lymphedema clinic')
    expect(requestList().tagName).toBe('UL')
    expect(screen.getByRole('button', { name: 'Remove Lymphedema clinic from the request' })).toBeInTheDocument()
    fireEvent.click(sendButton())
    const sent = await screen.findByText('Sent to ReferralFinderX. One request for 1 name.')
    const status = sent.closest('[role="status"]')
    expect(status).not.toBeNull()
    expect(status?.getAttribute('aria-live') ?? 'polite').toBe('polite')
  })

  it('after a remove, focus stays in the list (the next remove button), never lost to the page', async () => {
    render(<Harness />)
    await addName('Lymphedema clinic')
    await addName('Wound care center')
    const first = screen.getByRole('button', { name: 'Remove Lymphedema clinic from the request' })
    first.focus()
    fireEvent.click(first)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Remove Wound care center from the request' }))
  })

  it('removing the last name puts focus back in the field', async () => {
    render(<Harness />)
    await addName('Lymphedema clinic')
    const only = screen.getByRole('button', { name: 'Remove Lymphedema clinic from the request' })
    only.focus()
    fireEvent.click(only)
    expect(document.activeElement).toBe(screen.getByRole('combobox'))
  })
})

describe('words on screen', () => {
  it('no internal word on screen; ReferralFinderX in full', async () => {
    requestAddition.mockRejectedValueOnce(Object.assign(new ApiError(400, 'Request failed (400)', 'on_standard_list'), {
      onStandardList: [{ index: 0, name: 'Cardiology', key: 'specialty:cardiology', kind: 'specialty' }],
    }))
    const { container } = render(<Harness />)
    await addName('Kardiologie')
    await addName('Lymphedema clinic')
    fireEvent.click(sendButton())
    await screen.findByRole('button', { name: 'Add Cardiology' })
    const text = container.textContent ?? ''
    expect(text).toMatch(/ReferralFinderX/)
    expect(text).not.toMatch(/\bRFX\b|vocabulary|catalog|canonical|\bkeys?\b|\btags?\b/i)
  })
})

describe('after the server names a name we use, and at the limits', () => {
  const refusalFor = (...items: Array<[number, string]>) => {
    const e = new ApiError(400, 'Request failed (400)', 'on_standard_list')
    e.onStandardList = items.map(([index, name]) => ({ index, name, key: `specialty:${name.toLowerCase()}`, kind: 'specialty' }))
    return e
  }
  const politeRegion = () => screen.getAllByRole('status').find((el) => el.getAttribute('aria-live') === 'polite')
  const useLine = (name: string) =>
    screen.findByText((_, el) => el?.textContent === `We use the name ${name}.` && el.tagName === 'SPAN')

  it('the "We use the name" line is read from the one polite region already there; focus moves to "Add Cardiology"', async () => {
    requestAddition.mockRejectedValueOnce(refusalFor([0, 'Cardiology']))
    render(<Harness />)
    await addName('Kardiologie')
    const region = politeRegion()
    expect(region).toBeDefined()
    sendButton().focus()
    fireEvent.click(sendButton())
    const line = await useLine('Cardiology')
    // The request list is now empty, yet the same region stays mounted and holds the line.
    expect(line.closest('[aria-live="polite"]')).toBe(region)
    expect(line.closest('[role="status"]')).toBe(region)
    expect(screen.queryByRole('list', { name: 'Names to ask for' })).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add Cardiology' })))
  })

  it('with two names we use, focus goes to the first "Add" button; both lines sit in the one region', async () => {
    requestAddition.mockRejectedValueOnce(refusalFor([0, 'Cardiology'], [2, 'Gastroenterology']))
    render(<Harness />)
    await addName('Kardiologie')
    await addName('Lymphedema clinic')
    await addName('GI clinic')
    const region = politeRegion()
    fireEvent.click(sendButton())
    const first = await useLine('Cardiology')
    const second = await useLine('Gastroenterology')
    expect(first.closest('[aria-live="polite"]')).toBe(region)
    expect(second.closest('[aria-live="polite"]')).toBe(region)
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add Cardiology' })))
    expect(listed()).toEqual(['Lymphedema clinic'])
  })

  const TEN = Array.from({ length: 10 }, (_, i) => `Sample specialty ${i + 1}`)

  it('"Add Cardiology" with the field full keeps the line and says why; nothing is dropped', async () => {
    requestAddition.mockRejectedValueOnce(refusalFor([0, 'Cardiology']))
    render(<Harness initial={TEN} />)
    await addName('Kardiologie')
    fireEvent.click(sendButton())
    fireEvent.click(await screen.findByRole('button', { name: 'Add Cardiology' }))
    expect(await screen.findByText('An office can have up to 10 specialties. Remove one to add another.')).toBeInTheDocument()
    expect(await useLine('Cardiology')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add Cardiology' })).toBeInTheDocument()
    expect(screen.getByTestId('value').textContent).toBe(TEN.join('|'))
    // With room made, the same button adds it and the line goes.
    fireEvent.click(screen.getByRole('button', { name: 'Remove Sample specialty 10' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add Cardiology' }))
    await waitFor(() => expect(screen.getByTestId('value').textContent).toBe([...TEN.slice(0, 9), 'Cardiology'].join('|')))
    expect(screen.queryByRole('button', { name: 'Add Cardiology' })).toBeNull()
    expect(screen.queryByText(/An office can have up to 10 specialties/)).toBeNull()
  }, 20000)

  /** The Enter path into the request: the typed words were a known spelling of a name already in the field, then
   *  the pick-time look-up failed, so the words go to the request list (commit's "not on the list" branch). */
  async function enterIntoRequest(words: string) {
    suggest.mockImplementation(async (_kind: string, q: string) => {
      if (q.trim() !== words) return []
      if (suggest.mock.calls.filter((c) => c[1].trim() === words).length > 1) throw new TypeError('Failed to fetch')
      return [{ ...CARDIOLOGY, rule: 'known', matched: words }]
    })
    typeInto(words)
    await screen.findByRole('option', { name: new RegExp(words.slice(0, 20)) })
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' })
    await waitFor(() => expect(suggest.mock.calls.filter((c) => c[1].trim() === words).length).toBe(2))
  }

  it('Enter on an 11th name shows the same reason as the button, inside the polite region; the list keeps 10', async () => {
    render(<Harness initial={['Cardiology']} />)
    for (let i = 1; i <= 10; i++) await addName(`Fictional clinic ${i}`)
    const region = politeRegion()
    await enterIntoRequest('Fictional clinic 11')
    const reason = await screen.findByText('A request holds up to 10 names. Send these first.')
    expect(reason.closest('[aria-live="polite"]')).toBe(region)
    expect(listed()).toHaveLength(10)
    expect(screen.getByTestId('value').textContent).toBe('Cardiology')
  }, 20000)

  it('Enter on a name over 80 characters shows the same reason as the button; nothing is listed', async () => {
    const long = `Fictional ${'very '.repeat(15)}long clinic name`
    expect(long.length).toBeGreaterThan(80)
    render(<Harness initial={['Cardiology']} />)
    await enterIntoRequest(long)
    expect(await screen.findByText('A name can be up to 80 characters.')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Names to ask for' })).toBeNull()
    expect(screen.getByTestId('value').textContent).toBe('Cardiology')
  }, 20000)
})

describe('names waiting are not sent by saving the office', () => {
  const NOT_SENT = "Not sent yet. Saving the office doesn't send these."

  it('the muted line shows under the send button only while names are listed', async () => {
    render(<Harness />)
    expect(screen.queryByText(NOT_SENT)).toBeNull()
    await addName('Lymphedema clinic')
    const line = screen.getByText(NOT_SENT)
    expect(line.closest('p')).toHaveClass('quiet')
    // It sits after the send button, not inside the polite region (it is a standing note, not news).
    expect(sendButton().compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(line.closest('[role="status"]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Remove Lymphedema clinic from the request' }))
    expect(screen.queryByText(NOT_SENT)).toBeNull()
  })

  it('the line goes once the names are sent', async () => {
    render(<Harness />)
    await addName('Lymphedema clinic')
    expect(screen.getByText(NOT_SENT)).toBeInTheDocument()
    fireEvent.click(sendButton())
    expect(await screen.findByText('Sent to ReferralFinderX. One request for 1 name.')).toBeInTheDocument()
    expect(screen.queryByText(NOT_SENT)).toBeNull()
  })

  it('the plain path (no standard list) never shows it', async () => {
    render(<Harness standardList={false} />)
    typeInto('Lymphedema clinic')
    expect(screen.queryByText(NOT_SENT)).toBeNull()
  })
})
