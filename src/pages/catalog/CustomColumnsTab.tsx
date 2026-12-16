import { useEffect, useState, type FormEvent } from 'react'
import { api, ApiError } from '../../lib/api'
import type { CustomColumn } from '../../lib/types'
import ConfirmButton from '../../components/ConfirmButton'
import Button from '../../ui/Button'
import ActionRow from '../../ui/ActionRow'
import Input from '../../ui/Input'
import Field from '../../ui/Field'
import Alert from '../../ui/Alert'
import Skeleton from '../../ui/Skeleton'
import EmptyState from '../../ui/EmptyState'
import { useToast } from '../../ui/Toast'
import { ALREADY_IN_LIST } from './alreadyInList'

export default function CustomColumnsTab() {
  const [columns, setColumns] = useState<CustomColumn[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [newName, setNewName] = useState('')
  const [adding, setAdding] = useState(false)
  const { toast } = useToast()

  const load = () => {
    // oxlint-disable-next-line react/set-state-in-effect -- resets loading/error before the async fetch below
    setLoading(true)
    setError('')
    api
      .listCustomColumns()
      .then(setColumns)
      .catch((e) => setError(e instanceof ApiError ? e.message : "Couldn't load the custom fields. Try again."))
      .finally(() => setLoading(false))
  }
  useEffect(load, [])

  const add = async (e: FormEvent) => {
    e.preventDefault()
    if (!newName.trim() || adding) return
    setError('')
    setAdding(true)
    try {
      const { created } = await api.addCustomColumn(newName.trim())
      setNewName('')
      // 201: made now. 200: the field was already there and the list shows it.
      toast(created ? { intent: 'positive', title: 'Field added' } : ALREADY_IN_LIST)
      load()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't add that. Nothing was created — try again.")
    } finally {
      setAdding(false)
    }
  }

  const remove = async (id: number, name: string) => {
    try {
      await api.removeCustomColumn(id)
      toast({ intent: 'positive', title: `Removed “${name}”` })
      load()
    } catch (err) {
      // Previously `.then(load)` with no catch: the row stayed put and the
      // failure surfaced only as an unhandled rejection in the console.
      toast({
        intent: 'negative',
        title: `Couldn't remove “${name}”`,
        body: err instanceof ApiError ? err.message : undefined,
      })
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
        Extra fields you want on every office.
      </p>

      {error && (
        <Alert intent="negative" actions={<Button size="sm" icon="refresh" onClick={load}>Try again</Button>}>
          {error}
        </Alert>
      )}

      {/* A form, so Enter submits -- adding was mouse-only. */}
      {/* Wraps: on a narrow box Add drops under the field. */}
      <form onSubmit={add} className="flex flex-wrap items-center gap-2">
        <Field label="Field name" className="min-w-0 flex-[1_1_12rem]">
          {(f) => (
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Procedures"
              aria-label="New field name"
              {...f}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" icon="plus" loading={adding} disabled={!newName.trim()}>
          Add
        </Button>
      </form>

      {loading ? (
        <Skeleton rows={3} rowHeight="var(--row-h)" />
      ) : columns.length === 0 ? (
        <EmptyState icon="file-text" title="No custom fields yet">
          Add one above and it becomes available on every office record.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-[var(--ds-color-line)] rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)]">
          {columns.map((c, i) => (
            <ActionRow
              as="li"
              key={c.id}
              className="px-3 py-2"
              /* One button: a short field name keeps it on its line on a
                 phone. */
              textBasis="6rem"
              actions={
                /* Same fix as InsurancePlansTab's identical ConfirmButton: the
                   confirmLabel text only exists once armed, so the hook names
                   the button itself via this wrapper (ConfirmButton forwards no
                   unknown props), and carries data-callout-index in case more
                   than one custom column is ever on screen at once --
                   index "0" is the first column, top of the list. */
                <span data-callout="remove-for-all-offices" data-callout-index={i} className="max-w-full">
                  <ConfirmButton
                    label="Remove"
                    confirmLabel="Remove for all offices"
                    warning="This cannot be undone."
                    yesLabel="Remove"
                    keepLabel="Keep"
                    variant="danger"
                    icon="trash"
                    onConfirm={() => remove(c.id, c.name)}
                  />
                </span>
              }
            >
              {/* The name wraps beside the button;
                  the armed "Remove for all offices" drops under it when the
                  row is too narrow for both. */}
              <span className="text-[length:var(--fs-14)] text-[var(--ds-color-ink)]">{c.name}</span>
            </ActionRow>
          ))}
        </ul>
      )}
    </div>
  )
}
