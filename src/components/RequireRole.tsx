import { useContext, useLayoutEffect, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth, hasRole } from '../auth/AuthProvider'
import { HowDoIScreenContext } from './howDoIScreen'
import { actsAsRefusal, levelLabel } from '../auth/authAccess'
import type { Role } from '../lib/types'
import { ROLE_LABEL, ROLE_DESCRIPTION } from '../lib/roles'
import EmptyState from '../ui/EmptyState'
import Skeleton from '../ui/Skeleton'

/** Where the refusal sends somebody instead. Defaults to Search. */
interface BackTo {
  to: string
  label: string
}

const BACK_TO_SEARCH: BackTo = { to: '/', label: 'Back to search' }

/** What a level adds over the one below it, in a sentence of its own:
 *  "Basic access adds personal notes, marking records verified, and
 *  submitting change requests for review." (from ROLE_DESCRIPTION's
 *  "Everything in Lite, plus ..."). */
function levelAdds(min: Role): string {
  const plus = /plus (.*)$/.exec(ROLE_DESCRIPTION[min])
  return plus ? `${ROLE_LABEL[min]} access adds ${plus[1]}` : ROLE_DESCRIPTION[min]
}

export default function RequireRole({
  min,
  back = BACK_TO_SEARCH,
  children,
}: {
  min: Role
  /**
   * Where the refusal's one control goes.
   *
   * Search is the right answer for a gated screen, and the wrong one for a
   * chapter: somebody who followed a colleague's link into the guide should
   * land back among the guides they can read, not at the top of the app
   * wondering what happened. The panel, the alert role and the words are the
   * same either way -- only the destination moves.
   */
  back?: BackTo
  children: ReactNode
}) {
  const { profile, loading } = useAuth()
  const claimHowDoIScreen = useContext(HowDoIScreenContext)
  const refused = !loading && !!profile && !hasRole(profile, min)
  // A refusal is a
  // screen with nothing on it to learn, so it claims the screen's one
  // "How do I…?" place and draws no link -- the top bar's copy steps aside
  // (HowDoIScreenContext) instead of offering aids beside "This page needs
  // ... access". Before paint, as HowDoI's own claim, so it never flashes.
  useLayoutEffect(() => {
    if (!refused || !claimHowDoIScreen) return undefined
    return claimHowDoIScreen()
  }, [refused, claimHowDoIScreen])

  // Without this the denial renders while the profile is still in flight, so
  // an owner opening a bookmarked admin page sees "requires Master access"
  // flash before their own permissions arrive.
  if (loading || !profile) {
    return (
      <div className="p-4 sm:p-6">
        <Skeleton rows={5} />
      </div>
    )
  }

  // `hasRole` reads the acting role. When the
  // granted role would pass and a team's ceiling is what holds the person
  // back, the refusal names that cause in the server's own words, so the page
  // and a 403 from the API say the same thing.
  if (!hasRole(profile, min)) {
    const ceilingCause = actsAsRefusal(profile, min)
    /* One flat empty state on the page's own ground, its left edge on the
       page title's (not an "Access restricted" panel round an empty-state
       card, a box inside a box, 4 px left of the title). The sentence says what the needed level adds, so it never
       reads as a description of the level the person has. */
    return (
      // The page column (shell.css `.page`), so the state lines up with the
      // title above it. role="alert" so this is announced rather than
      // silently swapped in.
      <div className="page">
        <div role="alert">
          <EmptyState
            icon="shield"
            title={`This page needs ${ROLE_LABEL[min]} access`}
            action={
              // The secondary button on a link (controls.css
              // `.btn .btn-secondary`): 40 at a desk, 44 on a phone.
              <Link to={back.to} className="btn btn-secondary focus-inset hover:no-underline">
                {back.label}
              </Link>
            }
          >
            You're signed in as <strong className="text-[var(--ink)]">{levelLabel(profile)}</strong>.
            {' '}
            {ceilingCause ?? <>{levelAdds(min)} Ask an administrator if you need this level.</>}
          </EmptyState>
        </div>
      </div>
    )
  }

  return <>{children}</>
}
