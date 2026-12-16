import { useId, useState } from 'react'
import { useSettings } from '../../lib/SettingsProvider'
import {
  APPEARANCE_KEYS, APPEARANCE_LABELS, DENSITY_KEYS, DENSITY_LABELS, ZOOM_CHOICES,
  type Appearance,
} from '../../lib/themes'
import { useTutorial } from '../../components/TutorialHost'
import { useAppearancePref, useShowHowDoI } from '../../lib/uiPrefs'
import { useMediaQuery } from '../../lib/useMediaQuery'
import ShellPreview from '../../components/ShellPreview'
import Panel from '../../ui/Panel'
import Button from '../../ui/Button'
import Select from '../../ui/Select'
import Field from '../../ui/Field'
import Checkbox from '../../ui/Checkbox'
import Icon from '../../ui/Icon'
import SegmentedControl from '../../ui/SegmentedControl'

const APPEARANCE_OPTIONS = APPEARANCE_KEYS.map((key) => ({ value: key, label: APPEARANCE_LABELS[key] }))

export default function AppearanceTab() {
  // Saved on the account rather than in this browser: how someone reads the
  // directory travels with them. Each control below carries its own "Saved
  // to your account." / "Only on this computer." tag rather than one
  // panel-wide meta, so there is nothing to keep in sync by hand.
  const { value: appearance, set: setAppearance } = useAppearancePref()
  const { shown: showHowDoI, setShown: setShowHowDoI } = useShowHowDoI()
  const howDoIHintId = useId()
  const { density, fontBold, zoom, update } = useSettings()
  const { replay, available, chapters: tourChapters = [] } = useTutorial()
  const [tourFrom, setTourFrom] = useState('')
  // False in jsdom, so a System preview resolves light there -- the same
  // "no choice yet" answer the boot script gives before hydration.
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)')
  const resolve = (key: Appearance): 'dark' | 'light' => (key === 'system' ? (systemDark ? 'dark' : 'light') : key)

  /* Two columns where the page has the room (a container query, in rem, so the
     Appearance zoom moves the break with the text): the choice and the text
     controls side by side, the tour and the help switch under them. One column
     below that and on a phone. */
  return (
    <div className="@container">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 @min-[64rem]:grid-cols-[repeat(2,minmax(0,1fr))]">
        <Panel title="Appearance" icon="settings">
          <div className="space-y-5">
            <div>
              <p className="hint mb-2">Light, dark, or the same as this computer.</p>
              <SegmentedControl
                ariaLabel="Appearance"
                size="md"
                options={APPEARANCE_OPTIONS}
                value={appearance}
                onChange={(v) => setAppearance(v as Appearance)}
                /* Where the frames below go three across (the card under 30rem),
                   the control spans the same width, so both share a right edge. */
                className="@max-[30rem]:flex @max-[30rem]:w-full @max-[30rem]:[&>button]:flex-auto"
              />
              {/* Three across on a phone, the frames shrinking to share the row
                  (a stack of three 9rem frames was a screenful); fixed size where
                  there is room. */}
              <div className="mt-3 grid grid-cols-3 gap-3 @min-[30rem]:flex @min-[30rem]:flex-wrap">
                {APPEARANCE_KEYS.map((key) => (
                  <figure
                    key={key}
                    className="m-0 min-w-0 @max-[30rem]:[&_[data-preview=frame]]:aspect-[9/5.5] @max-[30rem]:[&_[data-preview=frame]]:h-auto @max-[30rem]:[&_[data-preview=frame]]:w-full"
                  >
                    {/* One frame: the side menu, whatever an account's saved
                        preference says. */}
                    <ShellPreview appearance={resolve(key)} navigation="side" selected={key === appearance} />
                    {/* The chosen one says so in weight and with a tick, never by
                        colour alone. */}
                    <figcaption
                      className={`mt-1 flex items-center justify-center gap-1 text-[length:var(--fs-13)] ${key === appearance ? 'font-bold text-[var(--ds-color-ink)]' : 'text-[var(--ds-color-muted)]'}`}
                    >
                      {key === appearance && (
                        <span aria-hidden="true" className="text-[var(--ds-color-accent)]"><Icon name="check" size="sm" /></span>
                      )}
                      {/* Under a phone's three frames "Same as computer" took two
                          lines beside one-line Light and Dark; there it says
                          "Computer" (the control above keeps the full words). */}
                      {key === 'system' ? (
                        <>
                          <span className="@max-[30rem]:hidden">{APPEARANCE_LABELS[key]}</span>
                          <span className="hidden whitespace-nowrap @max-[30rem]:inline">Computer</span>
                        </>
                      ) : APPEARANCE_LABELS[key]}
                    </figcaption>
                  </figure>
                ))}
              </div>
              {/* Per-control tag (read from code, not guessed): appearance is one
                  of the account preferences in lib/uiPrefs.ts (useAppearancePref),
                  so it travels with the person rather than the browser. */}
              <p className="hint mt-2">Saved to your account.</p>
            </div>
          </div>
        </Panel>

        <Panel title="Text and density" icon="sliders">
          <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            {/* density, zoom and fontBold all come from useSettings
                (SettingsProvider), which persists to this browser only -- never
                to the account -- so each carries its own "Only on this
                computer." tag rather than one panel-wide meta. */}
            <div>
              <Field label="Density" hint="Compact fits more rows on screen.">
                {(f) => (
                  <Select value={density} onChange={(e) => update({ density: e.target.value as typeof density })} {...f}>
                    {DENSITY_KEYS.map((d) => <option key={d} value={d}>{DENSITY_LABELS[d]}</option>)}
                  </Select>
                )}
              </Field>
              <p className="hint mt-1">Only on this computer.</p>
            </div>

            <div>
              <Field label="Text size" hint="Makes text bigger or smaller.">
                {(f) => (
                  <Select value={zoom} onChange={(e) => update({ zoom: Number(e.target.value) })} {...f}>
                    {ZOOM_CHOICES.map((z) => <option key={z} value={z}>{z}%</option>)}
                  </Select>
                )}
              </Field>
              <p className="hint mt-1">Only on this computer.</p>
            </div>

            <div>
              <Checkbox
                label="Bold text"
                checked={fontBold}
                onChange={(e) => update({ fontBold: e.target.checked })}
              />
              <p className="hint mt-1">Only on this computer.</p>
            </div>
          </div>
        </Panel>

        {/* The guided tour: replayed from the start or from any
            chapter. The tour's last step points here. */}
        <Panel title="The tour" icon="info-circle">
          <p className="hint max-w-[70ch] text-[length:var(--fs-14)] text-[var(--ds-color-muted)]">
            A short, hands-on tour of the app. Replay it from the start or from any part.
            {!available && ' It isn’t available to replay right now.'}
          </p>
          {available && (
            <div className="mt-3 flex w-fit max-w-full flex-wrap items-end gap-2.5" data-tour="replay-tour">
              {/* A set width, not w-full: the row fits its controls (w-fit),
                  so the tour's last cut-out hugs them. */}
              <div className="w-[18rem] max-w-full">
                <Field label="Start from">
                  {(f) => (
                    <Select value={tourFrom} onChange={(e) => setTourFrom(e.target.value)} {...f}>
                      <option value="">The beginning</option>
                      {tourChapters.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                    </Select>
                  )}
                </Field>
              </div>
              <Button icon="refresh" onClick={() => replay(tourFrom || undefined)}>Replay the tour</Button>
            </div>
          )}
        </Panel>

        {/* Each person can turn the
            "How do I…?" links off -- on the account (ui_prefs.show_how_do_i),
            so it follows them and stays theirs on a shared clinic computer. */}
        <Panel title="Help on each page" icon="file-text">
          {/* When the label wraps (360 wide, 125% text), the box sits on its
              first line: top-aligned, nudged 2 px to centre on that line. */}
          <Checkbox
            label="Show “How do I…?” on each page"
            className="!items-start [&>span:first-child]:mt-0.5"
            checked={showHowDoI}
            onChange={(e) => setShowHowDoI(e.target.checked)}
            aria-describedby={howDoIHintId}
          />
          <p id={howDoIHintId} className="hint mt-1">
            Saved to your account. Turn this off when you know the screens.
          </p>
        </Panel>
      </div>
    </div>
  )
}
