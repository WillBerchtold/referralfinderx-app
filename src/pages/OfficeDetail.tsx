import { Link, useParams } from 'react-router-dom'
import Icon from '../ui/Icon'
import EmptyState from '../ui/EmptyState'
import OfficeDetailPanel from './OfficeDetailPanel'
import { useBackToSearch } from '../lib/backToSearch'

/**
 * An office on its own page (`/offices/:id`): the shipped `.page` column, a
 * way back to Search, and the record. The record prints its own name, and on
 * this page the name is the page's h1 (the page-title contract, pageTitle.ts:
 * the shell draws no title over a record).
 *
 * No panel around it: the page is the card pulled from
 * the menu's filed tab, so the record sits on the page's own ground, under
 * its green head rule, with nothing boxed round the whole of it.
 */
export default function OfficeDetail() {
  const { id } = useParams<{ id: string }>()
  const officeId = Number(id)
  const back = useBackToSearch()
  // `Number(id)` is NaN for a non-numeric param, which used to be passed
  // straight to the panel and became a request for /offices/NaN.
  const valid = Number.isInteger(officeId) && officeId > 0

  return (
    <div className="page">
      <Link
        to="/"
        onClick={back}
        className="focus-inset -ml-1 inline-flex w-fit items-center gap-1.5 rounded-[var(--ds-radius-s)] px-1
          text-[length:var(--fs-14)] font-semibold text-[var(--ds-color-accent)]
          max-[47.5rem]:-my-3 max-[47.5rem]:min-h-[var(--ds-size-touch)]"
      >
        <Icon name="chevron-left" size="sm" />
        Back to search
      </Link>

      {/* The record, with its own title: on this page it lays out in two
          columns when the screen is wide enough, and in one when it is not. */}
      <div className="min-w-0" data-record-page>
        {valid ? (
          <OfficeDetailPanel officeId={officeId} fullPage />
        ) : (
          <EmptyState icon="alert-triangle" title="We couldn't find that office.">
            Try searching for it by name instead.
          </EmptyState>
        )}
      </div>
    </div>
  )
}
