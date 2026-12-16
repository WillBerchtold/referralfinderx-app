import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AgeRangeEditor, { type AgeRangeRow, type ProgramOption } from './AgeRangeEditor'

afterEach(() => cleanup())

function openAdd() {
  fireEvent.click(screen.getByRole('button', { name: 'Add ages' }))
}

function chooseWholeOffice() {
  fireEvent.click(screen.getByRole('radio', { name: 'Whole office' }))
}

describe('AgeRangeEditor: chips', () => {
  it('shows "Ages not recorded" when there are no rows', () => {
    render(<AgeRangeEditor ranges={[]} onChange={vi.fn()} onClearAll={vi.fn()} />)
    expect(screen.getByText('Ages not recorded')).toBeInTheDocument()
  })

  it('shows each row as a chip with its display text', () => {
    const ranges: AgeRangeRow[] = [{ minAgeMonths: 0, underAgeMonths: 216 }]
    render(<AgeRangeEditor ranges={ranges} onChange={vi.fn()} onClearAll={vi.fn()} />)
    expect(screen.getByText('Children under 18')).toBeInTheDocument()
  })

  it("carries a program row's program name in its chip", () => {
    const ranges: AgeRangeRow[] = [
      { minAgeMonths: 36, underAgeMonths: 216, tagId: 'tag-1', programName: 'Child and Family' },
    ]
    render(<AgeRangeEditor ranges={ranges} onChange={vi.fn()} onClearAll={vi.fn()} />)
    expect(screen.getByText('Ages 3 through 17 (Child and Family)')).toBeInTheDocument()
  })

  it('removing a chip calls onChange with it filtered out, never onClearAll -- even for the last chip', () => {
    const onChange = vi.fn()
    const onClearAll = vi.fn()
    const ranges: AgeRangeRow[] = [{ minAgeMonths: 0, underAgeMonths: 216 }]
    render(<AgeRangeEditor ranges={ranges} onChange={onChange} onClearAll={onClearAll} />)
    fireEvent.click(screen.getByRole('button', { name: 'Remove Children under 18' }))
    expect(onChange).toHaveBeenCalledWith([])
    expect(onClearAll).not.toHaveBeenCalled()
  })

  it('a disabled editor (the master) shows chips without a remove control and hides Add/Clear', () => {
    const ranges: AgeRangeRow[] = [{ minAgeMonths: 0, underAgeMonths: 216 }]
    render(<AgeRangeEditor ranges={ranges} onChange={vi.fn()} onClearAll={vi.fn()} disabled />)
    expect(screen.getByText('Children under 18')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Remove/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add ages' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear all ages' })).not.toBeInTheDocument()
  })
})

describe('AgeRangeEditor: "Add ages" -- whole office or one program', () => {
  it('asks "Whole office or one program?" with no default checked', () => {
    render(<AgeRangeEditor ranges={[]} onChange={vi.fn()} onClearAll={vi.fn()} />)
    openAdd()
    expect(screen.getByText('Whole office or one program?')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Whole office' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('radio', { name: 'One program' })).toHaveAttribute('aria-checked', 'false')
  })

  it('the first step is reachable by keyboard: "Whole office" is the tab stop and the arrows choose', () => {
    render(<AgeRangeEditor ranges={[]} onChange={vi.fn()} onClearAll={vi.fn()} />)
    openAdd()
    const whole = screen.getByRole('radio', { name: 'Whole office' })
    const program = screen.getByRole('radio', { name: 'One program' })
    expect(whole).toHaveAttribute('tabindex', '0')
    expect(program).toHaveAttribute('tabindex', '-1')
    expect(screen.getByRole('radiogroup', { name: 'Whole office or one program?' })).toBeInTheDocument()
    // The arrows still choose and move on, as they do once a value exists.
    whole.focus()
    fireEvent.keyDown(whole, { key: 'ArrowRight' })
    expect(screen.getByText('Pick the program, or choose Whole office.')).toBeInTheDocument()
  })

  it('one program with none picked shows the guidance and does not advance', () => {
    render(<AgeRangeEditor ranges={[]} onChange={vi.fn()} onClearAll={vi.fn()} />)
    openAdd()
    fireEvent.click(screen.getByRole('radio', { name: 'One program' }))
    expect(screen.getByText('Pick the program, or choose Whole office.')).toBeInTheDocument()
    expect(screen.queryByText('All ages')).not.toBeInTheDocument()
  })

  it('picking a program advances to the preset menu', () => {
    const programOptions: ProgramOption[] = [{ id: 'p1', name: 'Child and Family' }]
    render(
      <AgeRangeEditor ranges={[]} onChange={vi.fn()} onClearAll={vi.fn()} programOptions={programOptions} />,
    )
    openAdd()
    fireEvent.click(screen.getByRole('radio', { name: 'One program' }))
    fireEvent.click(screen.getByRole('combobox', { name: 'Program' }))
    fireEvent.click(screen.getByText('Child and Family'))
    expect(screen.getByRole('button', { name: 'All ages' })).toBeInTheDocument()
  })
})

describe('AgeRangeEditor: presets', () => {
  it('a non-pediatric specialty leads with All ages, never Children under 18', () => {
    render(<AgeRangeEditor ranges={[]} onChange={vi.fn()} onClearAll={vi.fn()} specialty="Family Practice" />)
    openAdd()
    chooseWholeOffice()
    const items = screen.getAllByRole('button').map((b) => b.textContent)
    const allAgesIndex = items.indexOf('All ages')
    const childrenIndex = items.indexOf('Children under 18')
    expect(allAgesIndex).toBeGreaterThanOrEqual(0)
    expect(childrenIndex).toBeGreaterThan(allAgesIndex)
  })

  it('a pediatric specialty leads with Children under 18', () => {
    render(<AgeRangeEditor ranges={[]} onChange={vi.fn()} onClearAll={vi.fn()} specialty="Pediatric Cardiology" />)
    openAdd()
    chooseWholeOffice()
    const items = screen.getAllByRole('button').map((b) => b.textContent)
    const allAgesIndex = items.indexOf('All ages')
    const childrenIndex = items.indexOf('Children under 18')
    expect(childrenIndex).toBeGreaterThanOrEqual(0)
    expect(childrenIndex).toBeLessThan(allAgesIndex)
  })

  it('a specialties list leads with Children under 18 when any name is pediatric', () => {
    render(<AgeRangeEditor ranges={[]} onChange={vi.fn()} onClearAll={vi.fn()} specialties={['Oncology', 'Pediatric Hematology']} />)
    openAdd()
    chooseWholeOffice()
    const items = screen.getAllByRole('button').map((b) => b.textContent)
    const allAgesIndex = items.indexOf('All ages')
    const childrenIndex = items.indexOf('Children under 18')
    expect(childrenIndex).toBeGreaterThanOrEqual(0)
    expect(childrenIndex).toBeLessThan(allAgesIndex)
  })

  it('Custom is offered after the presets', () => {
    render(<AgeRangeEditor ranges={[]} onChange={vi.fn()} onClearAll={vi.fn()} />)
    openAdd()
    chooseWholeOffice()
    expect(screen.getByRole('button', { name: 'Custom' })).toBeInTheDocument()
  })

  it('choosing a preset shows the confirm step, and commits only on "Add"', () => {
    const onChange = vi.fn()
    render(<AgeRangeEditor ranges={[]} onChange={onChange} onClearAll={vi.fn()} />)
    openAdd()
    chooseWholeOffice()
    fireEvent.click(screen.getByRole('button', { name: 'Adults 18 and over' }))
    expect(screen.getByText('Reads as: Adults 18 and over')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
    expect(
      screen.getByText('Patients outside these ages will not find this office in search.'),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(onChange).toHaveBeenCalledWith([{ minAgeMonths: 216, underAgeMonths: null, tagId: null, programName: null }])
  })

  it('choosing All ages shows its one-line hint', () => {
    render(<AgeRangeEditor ranges={[]} onChange={vi.fn()} onClearAll={vi.fn()} />)
    openAdd()
    chooseWholeOffice()
    fireEvent.click(screen.getByRole('button', { name: 'All ages' }))
    expect(screen.getByText('Only if the office sees newborns through older adults.')).toBeInTheDocument()
  })

  it('a program row is committed with its tag id and program name', () => {
    const onChange = vi.fn()
    const programOptions: ProgramOption[] = [{ id: 'p1', name: 'Child and Family' }]
    render(
      <AgeRangeEditor ranges={[]} onChange={onChange} onClearAll={vi.fn()} programOptions={programOptions} />,
    )
    openAdd()
    fireEvent.click(screen.getByRole('radio', { name: 'One program' }))
    fireEvent.click(screen.getByRole('combobox', { name: 'Program' }))
    fireEvent.click(screen.getByText('Child and Family'))
    fireEvent.click(screen.getByRole('button', { name: 'Birth through 21' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(onChange).toHaveBeenCalledWith([
      { minAgeMonths: 0, underAgeMonths: 264, tagId: 'p1', programName: 'Child and Family' },
    ])
    // A program row's confirm step carries no "outside search" warning --
    // that line is for the whole-office scope only.
  })
})

describe('AgeRangeEditor: Custom entry', () => {
  it('builds the live preview and commits the stored range on Add', () => {
    const onChange = vi.fn()
    render(<AgeRangeEditor ranges={[]} onChange={onChange} onClearAll={vi.fn()} />)
    openAdd()
    chooseWholeOffice()
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }))
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '5' } })
    fireEvent.change(screen.getByLabelText('Through'), { target: { value: '17' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use this' }))
    // Has a top (216) and spans more than one age, so the clarifier is added
    // (it adds who is included).
    expect(screen.getByText('Reads as: Ages 5 through 17 (includes 17-year-olds)')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(onChange).toHaveBeenCalledWith([{ minAgeMonths: 60, underAgeMonths: 216, tagId: null, programName: null }])
  })

  it('"and up" disables the Through field and stores no upper bound', () => {
    const onChange = vi.fn()
    render(<AgeRangeEditor ranges={[]} onChange={onChange} onClearAll={vi.fn()} />)
    openAdd()
    chooseWholeOffice()
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }))
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '18' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'and up (no upper limit)' }))
    expect(screen.getByLabelText('Through')).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Use this' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(onChange).toHaveBeenCalledWith([{ minAgeMonths: 216, underAgeMonths: null, tagId: null, programName: null }])
  })

  it('"through 119" stores no upper bound (there is no top at 120)', () => {
    const onChange = vi.fn()
    render(<AgeRangeEditor ranges={[]} onChange={onChange} onClearAll={vi.fn()} />)
    openAdd()
    chooseWholeOffice()
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }))
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '0' } })
    fireEvent.change(screen.getByLabelText('Through'), { target: { value: '119' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use this' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(onChange).toHaveBeenCalledWith([{ minAgeMonths: 0, underAgeMonths: null, tagId: null, programName: null }])
  })

  it('an empty From is refused in plain words, and nothing is committed', () => {
    const onChange = vi.fn()
    render(<AgeRangeEditor ranges={[]} onChange={onChange} onClearAll={vi.fn()} />)
    openAdd()
    chooseWholeOffice()
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }))
    fireEvent.change(screen.getByLabelText('Through'), { target: { value: '17' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use this' }))
    expect(screen.getByText('Enter the age as a whole number.')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })

  it.each(['1.5', '-1'])(
    'a From of "%s" months is refused at "Use this" with no preview, and nothing is committed',
    (raw) => {
      const onChange = vi.fn()
      render(<AgeRangeEditor ranges={[]} onChange={onChange} onClearAll={vi.fn()} />)
      openAdd()
      chooseWholeOffice()
      fireEvent.click(screen.getByRole('button', { name: 'Custom' }))
      fireEvent.change(screen.getByLabelText('From'), { target: { value: raw } })
      fireEvent.click(screen.getByLabelText('From, unit'))
      fireEvent.click(screen.getByRole('option', { name: 'months' }))
      fireEvent.change(screen.getByLabelText('Through'), { target: { value: '17' } })
      fireEvent.click(screen.getByRole('button', { name: 'Use this' }))
      expect(screen.getByText('Enter the age as a whole number.')).toBeInTheDocument()
      expect(screen.queryByText(/Reads as:/)).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Add' })).not.toBeInTheDocument()
      expect(onChange).not.toHaveBeenCalled()
    },
  )

  it('a Through of "2.5" years is refused at "Use this" with no preview', () => {
    render(<AgeRangeEditor ranges={[]} onChange={vi.fn()} onClearAll={vi.fn()} />)
    openAdd()
    chooseWholeOffice()
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }))
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '0' } })
    fireEvent.change(screen.getByLabelText('Through'), { target: { value: '2.5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use this' }))
    expect(screen.getByText('Enter the age as a whole number.')).toBeInTheDocument()
    expect(screen.queryByText(/Reads as:/)).not.toBeInTheDocument()
  })

  it('a bound of 24 months or more that is not a whole year is refused ("Use years from age 2 up.")', () => {
    const onChange = vi.fn()
    render(<AgeRangeEditor ranges={[]} onChange={onChange} onClearAll={vi.fn()} />)
    openAdd()
    chooseWholeOffice()
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }))
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '0' } })
    fireEvent.click(screen.getByLabelText('Through, unit'))
    fireEvent.click(screen.getByRole('option', { name: 'months' }))
    fireEvent.change(screen.getByLabelText('Through'), { target: { value: '30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use this' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getByText('Use years from age 2 up.')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('AgeRangeEditor: validation shown inline', () => {
  it('joins an overlap within the same (whole-office) set instead of refusing it', () => {
    const onChange = vi.fn()
    // (0, 72) is "Children under 6"; adding (60, 216) ("Ages 5 through 17")
    // overlaps it at [60, 72). The two join into one range, (0, 216), rather
    // than being refused, and the preview reads that range.
    const ranges: AgeRangeRow[] = [{ minAgeMonths: 0, underAgeMonths: 72 }]
    render(<AgeRangeEditor ranges={ranges} onChange={onChange} onClearAll={vi.fn()} />)
    openAdd()
    chooseWholeOffice()
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }))
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '5' } })
    fireEvent.change(screen.getByLabelText('Through'), { target: { value: '17' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use this' }))
    expect(screen.getByText('Reads as: Children under 18 (includes 17-year-olds)')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.queryByText(/This overlaps/)).not.toBeInTheDocument()
    expect(onChange).toHaveBeenCalledWith([{ minAgeMonths: 0, underAgeMonths: 216, tagId: null, programName: null }])
  })

  it('allows a program range to overlap a whole-office range', () => {
    const onChange = vi.fn()
    const ranges: AgeRangeRow[] = [{ minAgeMonths: 0, underAgeMonths: 72 }]
    const programOptions: ProgramOption[] = [{ id: 'p1', name: 'Child and Family' }]
    render(
      <AgeRangeEditor ranges={ranges} onChange={onChange} onClearAll={vi.fn()} programOptions={programOptions} />,
    )
    openAdd()
    fireEvent.click(screen.getByRole('radio', { name: 'One program' }))
    fireEvent.click(screen.getByRole('combobox', { name: 'Program' }))
    fireEvent.click(screen.getByText('Child and Family'))
    fireEvent.click(screen.getByRole('button', { name: 'Adults 18 and over' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(onChange).toHaveBeenCalledWith([
      { minAgeMonths: 0, underAgeMonths: 72 },
      { minAgeMonths: 216, underAgeMonths: null, tagId: 'p1', programName: 'Child and Family' },
    ])
  })

  it('refuses a 5th range across every set together ("At most 4 ranges are allowed.")', () => {
    const onChange = vi.fn()
    // Gaps between them, so nothing joins (touching ranges would join into
    // one and leave room).
    const ranges: AgeRangeRow[] = [
      { minAgeMonths: 0, underAgeMonths: 12 },
      { minAgeMonths: 13, underAgeMonths: 23 },
      { minAgeMonths: 24, underAgeMonths: 36 },
      { minAgeMonths: 48, underAgeMonths: 60 },
    ]
    render(<AgeRangeEditor ranges={ranges} onChange={onChange} onClearAll={vi.fn()} />)
    openAdd()
    chooseWholeOffice()
    fireEvent.click(screen.getByRole('button', { name: 'Adults 65 and over' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getByText('At most 4 ranges are allowed.')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('AgeRangeEditor: "Clear all ages"', () => {
  it('asks once inline before clearing, and never touches onChange', () => {
    const onChange = vi.fn()
    const onClearAll = vi.fn()
    render(<AgeRangeEditor ranges={[]} onChange={onChange} onClearAll={onClearAll} />)
    fireEvent.click(screen.getByRole('button', { name: 'Clear all ages' }))
    expect(screen.getByText(/Clear all ages\? The office will read/)).toBeInTheDocument()
    expect(onClearAll).not.toHaveBeenCalled()
    const confirmRegion = screen.getByText(/Clear all ages\? The office will read/).closest('div')!
    fireEvent.click(within(confirmRegion).getByRole('button', { name: 'Clear all ages' }))
    expect(onClearAll).toHaveBeenCalledTimes(1)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('never names the Pedi mark, even for an office read through it', () => {
    render(<AgeRangeEditor ranges={[]} onChange={vi.fn()} onClearAll={vi.fn()} readThroughPediMark />)
    fireEvent.click(screen.getByRole('button', { name: 'Clear all ages' }))
    expect(screen.getByText(/Clear all ages\? The office will read/)).toBeInTheDocument()
    expect(screen.queryByText(/Pedi/)).toBeNull()
  })

  it('Cancel dismisses the confirm without calling onClearAll', () => {
    const onClearAll = vi.fn()
    render(<AgeRangeEditor ranges={[]} onChange={vi.fn()} onClearAll={onClearAll} />)
    fireEvent.click(screen.getByRole('button', { name: 'Clear all ages' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClearAll).not.toHaveBeenCalled()
    expect(screen.queryByText(/Clear all ages\? The office will read/)).not.toBeInTheDocument()
  })
})

// "Birth through 18" is not offered; Children under 18 and
// Adults 18 and over (and any touching or overlapping ranges in one set)
// join into one range with no error; Birth through 21 stays.
describe('AgeRangeEditor: presets by office kind, and joining ranges', () => {
  const presetNames = () => {
    const panel = screen.getByRole('group', { name: 'Add ages' })
    const names = within(panel).getAllByRole('button').map((b) => b.textContent ?? '')
    return names.slice(0, names.indexOf('Custom'))
  }

  it('a pediatric office is offered Children under 18, Birth through 21, All ages, Adults 18 and over, Adults 65 and over', () => {
    render(<AgeRangeEditor ranges={[]} onChange={vi.fn()} onClearAll={vi.fn()} specialty="Pediatrics" />)
    openAdd()
    chooseWholeOffice()
    expect(presetNames()).toEqual([
      'Children under 18', 'Birth through 21', 'All ages', 'Adults 18 and over', 'Adults 65 and over',
    ])
    expect(screen.queryByRole('button', { name: 'Birth through 18' })).not.toBeInTheDocument()
  })

  it('any other office is offered All ages, Adults 18 and over, Adults 65 and over, Children under 18, Birth through 21', () => {
    render(<AgeRangeEditor ranges={[]} onChange={vi.fn()} onClearAll={vi.fn()} specialty="Dermatology" />)
    openAdd()
    chooseWholeOffice()
    expect(presetNames()).toEqual([
      'All ages', 'Adults 18 and over', 'Adults 65 and over', 'Children under 18', 'Birth through 21',
    ])
    expect(screen.queryByRole('button', { name: 'Birth through 18' })).not.toBeInTheDocument()
  })

  it('Children under 18 added to Adults 18 and over previews All ages and saves one range, with no error', () => {
    const onChange = vi.fn()
    const ranges: AgeRangeRow[] = [{ minAgeMonths: 216, underAgeMonths: null }]
    render(<AgeRangeEditor ranges={ranges} onChange={onChange} onClearAll={vi.fn()} specialty="Pediatrics" />)
    openAdd()
    chooseWholeOffice()
    fireEvent.click(screen.getByRole('button', { name: 'Children under 18' }))
    expect(screen.getByText('Reads as: All ages')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(onChange).toHaveBeenCalledWith([{ minAgeMonths: 0, underAgeMonths: null, tagId: null, programName: null }])
  })

  it('Adults 18 and over added to Children under 18 joins the same way', () => {
    const onChange = vi.fn()
    render(
      <AgeRangeEditor ranges={[{ minAgeMonths: 0, underAgeMonths: 216 }]} onChange={onChange} onClearAll={vi.fn()} />,
    )
    openAdd()
    chooseWholeOffice()
    fireEvent.click(screen.getByRole('button', { name: 'Adults 18 and over' }))
    expect(screen.getByText('Reads as: All ages')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(onChange).toHaveBeenCalledWith([{ minAgeMonths: 0, underAgeMonths: null, tagId: null, programName: null }])
  })

  it('an office stored as Birth through 18 (0, 228) gains adults as All ages', () => {
    const onChange = vi.fn()
    render(
      <AgeRangeEditor ranges={[{ minAgeMonths: 0, underAgeMonths: 228 }]} onChange={onChange} onClearAll={vi.fn()} />,
    )
    expect(screen.getByText('Birth through 18')).toBeInTheDocument()
    openAdd()
    chooseWholeOffice()
    fireEvent.click(screen.getByRole('button', { name: 'Adults 18 and over' }))
    expect(screen.getByText('Reads as: All ages')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.queryByText(/This overlaps/)).not.toBeInTheDocument()
    expect(onChange).toHaveBeenCalledWith([{ minAgeMonths: 0, underAgeMonths: null, tagId: null, programName: null }])
  })

  it('Birth through 21 added to Adults 18 and over previews and saves All ages', () => {
    const onChange = vi.fn()
    render(
      <AgeRangeEditor ranges={[{ minAgeMonths: 216, underAgeMonths: null }]} onChange={onChange} onClearAll={vi.fn()} />,
    )
    openAdd()
    chooseWholeOffice()
    fireEvent.click(screen.getByRole('button', { name: 'Birth through 21' }))
    expect(screen.getByText('Reads as: All ages')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(onChange).toHaveBeenCalledWith([{ minAgeMonths: 0, underAgeMonths: null, tagId: null, programName: null }])
  })

  it('All ages added beside other whole-office ranges absorbs them instead of refusing', () => {
    const onChange = vi.fn()
    render(
      <AgeRangeEditor
        ranges={[{ minAgeMonths: 0, underAgeMonths: 36 }, { minAgeMonths: 780, underAgeMonths: null }]}
        onChange={onChange}
        onClearAll={vi.fn()}
      />,
    )
    openAdd()
    chooseWholeOffice()
    fireEvent.click(screen.getByRole('button', { name: 'All ages' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.queryByText(/All ages stands alone/)).not.toBeInTheDocument()
    expect(onChange).toHaveBeenCalledWith([{ minAgeMonths: 0, underAgeMonths: null, tagId: null, programName: null }])
  })

  it('a gap stays two ranges -- Children under 18 and a range from 19 up', () => {
    const onChange = vi.fn()
    render(<AgeRangeEditor ranges={[]} onChange={onChange} onClearAll={vi.fn()} />)
    openAdd()
    chooseWholeOffice()
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }))
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '19' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'and up (no upper limit)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Use this' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(onChange).toHaveBeenLastCalledWith([{ minAgeMonths: 228, underAgeMonths: null, tagId: null, programName: null }])
    cleanup()
    const onChange2 = vi.fn()
    render(
      <AgeRangeEditor ranges={[{ minAgeMonths: 228, underAgeMonths: null }]} onChange={onChange2} onClearAll={vi.fn()} />,
    )
    openAdd()
    chooseWholeOffice()
    fireEvent.click(screen.getByRole('button', { name: 'Children under 18' }))
    expect(screen.getByText('Reads as: Children under 18 (includes 17-year-olds)')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(onChange2).toHaveBeenCalledWith([
      { minAgeMonths: 228, underAgeMonths: null },
      { minAgeMonths: 0, underAgeMonths: 216, tagId: null, programName: null },
    ])
  })

  it('a program range never joins the whole-office range it touches', () => {
    const onChange = vi.fn()
    const programOptions: ProgramOption[] = [{ id: 'p1', name: 'Child and Family' }]
    render(
      <AgeRangeEditor
        ranges={[{ minAgeMonths: 216, underAgeMonths: null }]}
        onChange={onChange}
        onClearAll={vi.fn()}
        programOptions={programOptions}
      />,
    )
    openAdd()
    fireEvent.click(screen.getByRole('radio', { name: 'One program' }))
    fireEvent.click(screen.getByRole('combobox', { name: 'Program' }))
    fireEvent.click(screen.getByText('Child and Family'))
    fireEvent.click(screen.getByRole('button', { name: 'Children under 18' }))
    expect(screen.getByText('Reads as: Children under 18 (includes 17-year-olds)')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(onChange).toHaveBeenCalledWith([
      { minAgeMonths: 216, underAgeMonths: null },
      { minAgeMonths: 0, underAgeMonths: 216, tagId: 'p1', programName: 'Child and Family' },
    ])
  })

  it('a program set joins inside itself and keeps its program name', () => {
    const onChange = vi.fn()
    const programOptions: ProgramOption[] = [{ id: 'p1', name: 'Child and Family' }]
    render(
      <AgeRangeEditor
        ranges={[
          { minAgeMonths: 216, underAgeMonths: null, tagId: 'p1', programName: 'Child and Family' },
          { minAgeMonths: 0, underAgeMonths: 36 },
        ]}
        onChange={onChange}
        onClearAll={vi.fn()}
        programOptions={programOptions}
      />,
    )
    openAdd()
    fireEvent.click(screen.getByRole('radio', { name: 'One program' }))
    fireEvent.click(screen.getByRole('combobox', { name: 'Program' }))
    fireEvent.click(screen.getByText('Child and Family'))
    fireEvent.click(screen.getByRole('button', { name: 'Children under 18' }))
    expect(screen.getByText('Reads as: All ages')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(onChange).toHaveBeenCalledWith([
      { minAgeMonths: 0, underAgeMonths: null, tagId: 'p1', programName: 'Child and Family' },
      { minAgeMonths: 0, underAgeMonths: 36, tagId: null, programName: null },
    ])
  })

  it('five ranges that join to four save; the joined list is what is sent', () => {
    const onChange = vi.fn()
    const ranges: AgeRangeRow[] = [
      { minAgeMonths: 0, underAgeMonths: 12 },
      { minAgeMonths: 13, underAgeMonths: 23 },
      { minAgeMonths: 24, underAgeMonths: 36 },
      { minAgeMonths: 216, underAgeMonths: 780 },
    ]
    render(<AgeRangeEditor ranges={ranges} onChange={onChange} onClearAll={vi.fn()} />)
    openAdd()
    chooseWholeOffice()
    fireEvent.click(screen.getByRole('button', { name: 'Adults 65 and over' }))
    expect(screen.getByText('Reads as: Adults 18 and over')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(onChange).toHaveBeenCalledWith([
      { minAgeMonths: 0, underAgeMonths: 12, tagId: null, programName: null },
      { minAgeMonths: 13, underAgeMonths: 23, tagId: null, programName: null },
      { minAgeMonths: 24, underAgeMonths: 36, tagId: null, programName: null },
      { minAgeMonths: 216, underAgeMonths: null, tagId: null, programName: null },
    ])
  })

  it('no week control -- the Custom units are years and months only, and a start under 3 months is whole months', () => {
    const onChange = vi.fn()
    render(<AgeRangeEditor ranges={[]} onChange={onChange} onClearAll={vi.fn()} />)
    openAdd()
    chooseWholeOffice()
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }))
    fireEvent.click(screen.getByLabelText('From, unit'))
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['years', 'months'])
    expect(screen.queryByText(/week/i)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', { name: 'months' }))
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Through'), { target: { value: '17' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use this' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(onChange).toHaveBeenCalledWith([{ minAgeMonths: 2, underAgeMonths: 216, tagId: null, programName: null }])
  })
})

// Chips read youngest first, and a
// joined All ages carries the All ages hint and drops the "outside these
// ages" line.
describe('AgeRangeEditor: chip order and the All ages hint', () => {
  const OUTSIDE = 'Patients outside these ages will not find this office in search.'
  const ALL_AGES_HINT = 'Only if the office sees newborns through older adults.'

  it('chips are ordered by age, whatever order the rows came in, and each still removes its own row', () => {
    const onChange = vi.fn()
    const ranges: AgeRangeRow[] = [
      { minAgeMonths: 228, underAgeMonths: null },
      { minAgeMonths: 36, underAgeMonths: 216, tagId: 'tag-1', programName: 'Child and Family' },
      { minAgeMonths: 0, underAgeMonths: 216 },
    ]
    render(<AgeRangeEditor ranges={ranges} onChange={onChange} onClearAll={vi.fn()} />)
    const chips = within(screen.getByRole('list', { name: 'Ages seen' })).getAllByRole('button', { name: /^Remove / })
    expect(chips.map((c) => c.getAttribute('aria-label'))).toEqual([
      'Remove Children under 18', 'Remove Ages 3 through 17 (Child and Family)', 'Remove Adults 19 and over',
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Remove Children under 18' }))
    expect(onChange).toHaveBeenCalledWith([ranges[0], ranges[1]])
  })

  it('a join that reads as All ages shows the All ages hint and not the "outside these ages" line', () => {
    render(<AgeRangeEditor ranges={[{ minAgeMonths: 0, underAgeMonths: 216 }]} onChange={vi.fn()} onClearAll={vi.fn()} />)
    openAdd()
    chooseWholeOffice()
    fireEvent.click(screen.getByRole('button', { name: 'Adults 18 and over' }))
    expect(screen.getByText('Reads as: All ages')).toBeInTheDocument()
    expect(screen.getByText(ALL_AGES_HINT)).toBeInTheDocument()
    expect(screen.queryByText(OUTSIDE)).not.toBeInTheDocument()
  })

  it('the All ages button drops the "outside these ages" line too; any other range keeps it', () => {
    render(<AgeRangeEditor ranges={[]} onChange={vi.fn()} onClearAll={vi.fn()} />)
    openAdd()
    chooseWholeOffice()
    fireEvent.click(screen.getByRole('button', { name: 'All ages' }))
    expect(screen.getByText(ALL_AGES_HINT)).toBeInTheDocument()
    expect(screen.queryByText(OUTSIDE)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    fireEvent.click(screen.getByRole('button', { name: 'Children under 18' }))
    expect(screen.getByText(OUTSIDE)).toBeInTheDocument()
    expect(screen.queryByText(ALL_AGES_HINT)).not.toBeInTheDocument()
  })
})
