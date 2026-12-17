import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { api, ApiError } from '../../lib/api'
import type { PlaceArea, PlaceOption } from '../../lib/types'
import ConfirmButton from '../../components/ConfirmButton'
import PlacePicker from '../../components/PlacePicker'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Field from '../../ui/Field'
import Alert from '../../ui/Alert'
import Skeleton from '../../ui/Skeleton'
import { useToast } from '../../ui/Toast'

/**
 * "Your areas" replaces the earlier Towns and counties list. An area is the clinic's own name for a group of
 * towns ("Bracklewood Valley"); it shows in Search's Town or county filter
 * under Areas. Towns come from the official town list through the same
 * picker as Search, towns only. The API (`/catalog/areas`) takes towns as
 * typed ids and replaces an area's towns on every update.
 */

const NAME_MAX = 60
/** Chips drawn per area before "+N more" (a dense list). */
const CHIP_LIMIT = 12

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`

/** The towns' words in one area: a state is added only where two share a name. */
function townWords(area: PlaceArea): { id: string; word: string }[] {
  const seen = new Map<string, number>()
  for (const t of area.towns) seen.set(t.label, (seen.get(t.label) ?? 0) + 1)
  return area.towns.map((t) => ({ id: t.id, word: (seen.get(t.label) ?? 0) > 1 && t.state ? `${t.label}, ${t.state}` : t.label }))
}

export default function AreasTab() {
  const [areas, setAreas] = useState<PlaceArea[]>([])
  const [options, setOptions] = useState<PlaceOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  /** The open form: a new area, or the id of the area being edited. */
  const [editing, setEditing] = useState<'new' | number | null>(null)
  const { toast } = useToast()

  const load = () => {
    // oxlint-disable-next-line react/set-state-in-effect -- resets loading/error before the async fetch below
    setLoading(true)
    setError('')
    api
      .listAreas({ fresh: true })
      .then(setAreas)
      .catch((e) => setError(e instanceof ApiError ? e.message : "Couldn't load your areas. Try again."))
      .finally(() => setLoading(false))
  }
  useEffect(load, [])

  // The picker's towns. A failure here only leaves the picker short, and the
  // form says so where it is used.
  const [optionsFailed, setOptionsFailed] = useState(false)
  useEffect(() => {
    api
      .listPlaces()
      // An area is made of Census towns; a town the clinic keeps as typed (`own:`) is not one.
      .then((r) => setOptions(r.options.filter((o) => o.kind === 'town' && !o.id.startsWith('own:'))))
      .catch(() => setOptionsFailed(true))
  }, [])

  const remove = async (area: PlaceArea) => {
    try {
      await api.deleteArea(area.area_id)
      toast({ intent: 'positive', title: `Deleted ${area.name}` })
      if (editing === area.area_id) setEditing(null)
      load()
    } catch (err) {
      toast({
        intent: 'negative',
        title: `Couldn't delete ${area.name}`,
        body: err instanceof ApiError ? err.message : undefined,
      })
    }
  }

  const saved = (title: string) => {
    toast({ intent: 'positive', title })
    setEditing(null)
    load()
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="min-w-0 max-w-[68em] text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
          Name a group of towns, then pick that name under Areas in the Town or county filter.
        </p>
        {editing !== 'new' && (
          <Button variant="primary" icon="plus" onClick={() => setEditing('new')} className="shrink-0">
            Add an area
          </Button>
        )}
      </div>

      {error && (
        <Alert intent="negative" actions={<Button size="sm" icon="refresh" onClick={load}>Try again</Button>}>
          {error}
        </Alert>
      )}

      {editing === 'new' && (
        <AreaForm
          options={options}
          optionsFailed={optionsFailed}
          save={(name, towns) => api.createArea({ name, towns }).then(() => saved('Area added'))}
          onCancel={() => setEditing(null)}
        />
      )}

      {loading ? (
        <Skeleton rows={3} rowHeight="var(--row-h)" />
      ) : areas.length === 0 ? (
        !error && editing !== 'new' && (
          <p className="text-[length:var(--fs-14)] text-[var(--ds-color-ink)]">
            You have no areas yet; add one to find a group of towns with a single pick.
          </p>
        )
      ) : (
        <ul className="divide-y divide-[var(--ds-color-line-2)] border-y border-[var(--ds-color-line-2)]">
          {areas.map((area) => (
            <li key={area.id} className="py-2.5">
              {editing === area.area_id ? (
                <AreaForm
                  area={area}
                  options={options}
                  optionsFailed={optionsFailed}
                  save={(name, towns) => api.updateArea(area.area_id, { name, towns }).then(() => saved('Area saved'))}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <AreaRow area={area} onEdit={() => setEditing(area.area_id)} onDelete={() => remove(area)} />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function AreaRow({ area, onEdit, onDelete }: { area: PlaceArea; onEdit: () => void; onDelete: () => void }) {
  const words = townWords(area)
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="min-w-0 basis-full text-[length:var(--fs-15)] min-[34rem]:basis-0 min-[34rem]:flex-1 font-semibold text-[var(--ds-color-ink)] [overflow-wrap:anywhere]">
          {area.name}
        </h3>
        <span className="byline mr-auto tabular-nums min-[34rem]:mr-0">{plural(area.towns.length, 'town', 'towns')}</span>
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <Button size="sm" icon="pencil" onClick={onEdit}>Edit</Button>
          <ConfirmButton
            label="Delete"
            confirmLabel={`Delete ${area.name}`}
            warning="Searches that use this area stop finding it."
            yesLabel="Delete"
            keepLabel="Keep"
            variant="ghost"
            onConfirm={onDelete}
          />
        </span>
      </div>
      {words.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={`Towns in ${area.name}`}>
          {words.slice(0, CHIP_LIMIT).map((w) => (
            <li
              key={w.id}
              className="max-w-full rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)]
                bg-[var(--ds-color-surface-2)] px-2 py-0.5 text-[length:var(--fs-13)] text-[var(--ds-color-ink)] [overflow-wrap:anywhere]"
            >
              {w.word}
            </li>
          ))}
          {words.length > CHIP_LIMIT && (
            <li className="px-1 py-0.5 text-[length:var(--fs-13)] text-[var(--ds-color-muted)]">
              +{words.length - CHIP_LIMIT} more
            </li>
          )}
        </ul>
      )}
    </div>
  )
}

interface FormProps {
  area?: PlaceArea
  options: PlaceOption[]
  optionsFailed: boolean
  /** Resolves when saved; a rejection is shown inline. */
  save: (name: string, towns: string[]) => Promise<void>
  onCancel: () => void
}

function AreaForm({ area, options, optionsFailed, save, onCancel }: FormProps) {
  const [name, setName] = useState(area?.name ?? '')
  const [towns, setTowns] = useState<string[]>(() => area?.towns.map((t) => t.id) ?? [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // An area can hold a town the picker's list does not carry (a town with no
  // open office yet): add it so it shows as picked and is kept on save.
  const choices = useMemo(() => {
    const have = new Set(options.map((o) => o.id))
    const extra: PlaceOption[] = (area?.towns ?? [])
      .filter((t) => !have.has(t.id))
      .map((t) => ({ id: t.id, kind: 'town', label: t.label, state: t.state, county_id: t.county_id, count: 0 }))
    return [...options, ...extra]
  }, [options, area])

  const trimmed = name.trim()
  const valid = trimmed.length > 0 && trimmed.length <= NAME_MAX

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!valid || busy) return
    setError('')
    setBusy(true)
    try {
      await save(trimmed, towns)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save that. Nothing was changed; try again.")
      setBusy(false)
    }
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-3 rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface-2)] p-3"
    >
      <Field label="Area name">
        {(f) => (
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={NAME_MAX}
            placeholder="e.g. Bracklewood Valley"
            autoFocus
            {...f}
          />
        )}
      </Field>

      <div className="space-y-1.5">
        <p className="text-[length:var(--fs-14)] font-semibold text-[var(--ds-color-ink)]">Towns</p>
        {optionsFailed && choices.length === 0 ? (
          <Alert intent="negative">Couldn&rsquo;t load the town list. Close this and try again.</Alert>
        ) : (
          <PlacePicker
            options={choices}
            value={towns}
            onChange={setTowns}
            kinds={['town']}
            label="Towns in this area"
            placeholder="Type a town"
            showCounts={false}
          />
        )}
      </div>

      {error && <Alert intent="negative">{error}</Alert>}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" loading={busy} disabled={!valid}>Save area</Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button>
      </div>
    </form>
  )
}
