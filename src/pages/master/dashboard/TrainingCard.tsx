import { useState } from 'react'
import { ROLE_LABEL } from '../../../lib/roles'
import type { CurrentUser, TourPerson, TourStateName, TourStates } from '../../../lib/types'
import Button from '../../../ui/Button'
import { tourStateWords } from '../training'
import { Card, PartError, Shimmer } from './Card'
import { fmtInt, plural } from './compute'
import type { Read } from './useRead'
import { MINI, MINI_GROW, MINI_LIST, MINI_SMALL, NOTE } from './styles'

/** The five states, in the order the filters list them. */
const STATE_ORDER: TourStateName[] = ['not_started', 'in_progress', 'paused', 'skipped', 'finished']

const STATE_LABEL: Record<TourStateName, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  paused: 'Paused',
  skipped: 'Skipped',
  finished: 'Finished',
}

type Filter = 'unfinished' | 'all' | TourStateName

const PAGE = 8

const personName = (p: Pick<TourPerson, 'display_name' | 'username'>) => p.display_name || p.username

/** The plain-word filter row: the chosen word is ink and bold over the green
 *  rule; no boxed chips. It wraps, never scrolls sideways. */
const FILTER_BTN =
  'focus-inset inline-flex min-h-8 items-center gap-1 rounded-[var(--ds-radius-s)] border-b-2 px-0.5 ' +
  'text-[length:var(--fs-13)] max-[47.5rem]:min-h-11'
/* Seven filters in one row where the card is wide enough; where it is not, a
   4 and 3 grid, never six and one alone on a second line. On a phone card it
   wraps as before. */
const FILTER_ROW =
  'mt-3 flex flex-wrap gap-x-2 gap-y-1 @min-[24rem]:@max-[36rem]:grid @min-[24rem]:@max-[36rem]:grid-cols-4 ' +
  '@min-[24rem]:@max-[36rem]:justify-items-start'
const FILTER_ON = 'border-[var(--accent)] font-[650] text-[var(--ink)]'
const FILTER_OFF = 'border-transparent text-[var(--muted)] hover:text-[var(--ink)]'

/**
 * The tour: every person of the clinic from `GET /training/tours` (the API's
 * `clinic_people`, the support identity left out), in
 * the five states exactly as the API answers them, with filters and a count
 * of who has not finished. The state is what each person's own app saved
 * (`self_reported`), so the card says so: it is never an access check.
 */
export default function TrainingCard({
  tours, users,
}: {
  tours: Read<TourStates>
  users: Read<CurrentUser[]>
}) {
  const [filter, setFilter] = useState<Filter>('unfinished')
  const [limit, setLimit] = useState(PAGE)

  // Only the accounts that are switched on: Account safety counts the others,
  // so the tour's counts, filters and list leave them out. The tour waits for
  // the accounts read (a failed one leaves the list as the API sent it).
  const usersSettled = users.status !== 'loading' || users.data !== null
  const disabled = new Set((users.data ?? []).filter((u) => u.disabled_at).map((u) => u.id))
  const people = tours.data && usersSettled ? tours.data.people.filter((p) => !disabled.has(p.user_id)) : null

  const counts: Record<TourStateName, number> = { not_started: 0, in_progress: 0, paused: 0, skipped: 0, finished: 0 }
  for (const p of people ?? []) counts[p.state] += 1
  const total = people?.length ?? 0
  const unfinished = total - counts.finished

  const shown = (people ?? []).filter((p) =>
    filter === 'all' ? true : filter === 'unfinished' ? p.state !== 'finished' : p.state === filter,
  )

  const filters: [Filter, string, number][] = [
    ['unfinished', 'Not finished', unfinished],
    ['all', 'Everyone', total],
    ...STATE_ORDER.map((st): [Filter, string, number] => [st, STATE_LABEL[st], counts[st]]),
  ]

  let body
  if (tours.status === 'error') body = <PartError />
  else if (!people) body = <Shimmer rows={5} height={2.75} />
  else {
    body = (
      <>
        <p className="text-[length:var(--fs-13)] text-[var(--muted)]" data-self-reported="">
          Self-reported: this is what each person&rsquo;s own app saved about the tour, not a check.
        </p>
        <div role="group" aria-label="Show" className={FILTER_ROW}>
          {filters.map(([key, label, n]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              className={`${FILTER_BTN} ${filter === key ? FILTER_ON : FILTER_OFF}`}
              onClick={() => { setFilter(key); setLimit(PAGE) }}
            >
              {label} <span className="num">{fmtInt(n)}</span>
            </button>
          ))}
        </div>
        {shown.length === 0 ? (
          <p className={NOTE}>{filter === 'unfinished' ? 'Everyone has finished the tour.' : 'No one here.'}</p>
        ) : (
          <ul className={`${MINI_LIST} mt-3 @min-[50rem]:grid-cols-2`} aria-label="Tour progress">
            {shown.slice(0, limit).map((p) => (
              <li key={p.user_id} className={MINI} data-tour-state={p.state}>
                <span className={MINI_GROW}>
                  <span className="block font-[650] [overflow-wrap:anywhere]">{personName(p)}</span>
                  <span className={MINI_SMALL}>
                    {ROLE_LABEL[p.role] ?? p.role} · {tourStateWords(p)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {shown.length > limit && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button size="sm" variant="secondary" icon="chevron-down" onClick={() => setLimit((n) => n + PAGE)}>
              Show {Math.min(PAGE, shown.length - limit)} more
            </Button>
            <span className="meta num">Showing {limit} of {shown.length}</span>
          </div>
        )}
      </>
    )
  }

  return (
    <Card
      title="Tour"
      icon="flag"
      span={12}
      delay={160}
      aside={people ? (
        <span className="text-[length:var(--fs-13)] text-[var(--muted)]" data-unfinished={unfinished}>
          <b className="num font-bold text-[var(--ink)]">{fmtInt(unfinished)}</b> of {fmtInt(total)} {plural(unfinished, 'has', 'have')} not finished
        </span>
      ) : undefined}
    >
      {body}
    </Card>
  )
}
