interface Props {
  /** Already resolved -- the caller turns `system` into one of the two. */
  appearance: 'dark' | 'light'
  navigation: 'side' | 'top'
  selected?: boolean
}

/**
 * A decorative miniature of the shell, drawn only from the design `--ds-*`
 * tokens under `data-theme-scope` so it wears its own theme whatever theme the
 * page around it is in -- the Appearance tab's live preview (Dark, Light, Same
 * as computer).
 *
 * It draws the frame as the app has it: the side menu in the rail ground
 * with the filed tab (the selected item is the page's own ground, joined to the
 * page, with the green edge on the rail side), the fax header line over the
 * page (the day and the time, then the page's words, a hairline under it), and
 * square dots (the brand mark and the account), never round ones. The top
 * navigation is retired: `navigation` is kept so the
 * tests can read the card, and an account still set to top gets this frame.
 *
 * Never focusable and never a click target: it illustrates a choice the
 * segmented control beside it already makes, so the border never carries an
 * accent "selected" ring -- that would make an inert tile look like a second,
 * competing control. `data-nav` and `data-selected` carry no visual meaning
 * of their own; they exist so the tests can read which card is which without
 * parsing token colors.
 */
export default function ShellPreview({ appearance, navigation, selected = false }: Props) {
  return (
    <div
      aria-hidden="true"
      data-theme-scope={appearance}
      data-nav={navigation}
      data-selected={selected ? 'true' : 'false'}
      data-preview="frame"
      className="flex h-[5.5rem] w-[9rem] overflow-hidden rounded-[var(--ds-radius-m)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-sheet)]"
    >
      {/* the side menu: the brand's square dot, then the items; the first is the
          filed tab -- the page's own ground, with the green edge on the rail side */}
      <div className="flex w-7 shrink-0 flex-col bg-[var(--ds-color-rail)] py-1 pl-1">
        <span className="mb-1 ml-0.5 block h-1.5 w-1.5 rounded-[var(--ds-radius-xs)] bg-[var(--ds-color-accent)]" />
        <span
          data-preview="filed-tab"
          className="-mr-px mb-0.5 block h-2.5 rounded-l-[var(--ds-radius-s)] border border-r-0 border-[var(--ds-color-line-2)] bg-[var(--ds-color-rail-on)] shadow-[inset_2px_0_0_var(--ds-color-accent)]"
        />
        <span className="mb-0.5 ml-1 block h-1 w-3 rounded-[var(--ds-radius-xs)] bg-[var(--ds-color-rail-mute)]" />
        <span className="ml-1 block h-1 w-3 rounded-[var(--ds-radius-xs)] bg-[var(--ds-color-rail-mute)]" />
        {/* rail-foot (shell.css): the account at the rail's own foot, behind its own rule */}
        <div className="mr-1 mt-auto flex justify-center border-t border-[var(--ds-color-rail-line)] pt-1">
          <span className="block h-1.5 w-1.5 rounded-[var(--ds-radius-xs)] bg-[var(--ds-color-rail-mute)]" />
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        {/* the fax header line: the day, the time, then the page's words */}
        <div data-preview="faxline" className="flex h-3 shrink-0 items-center gap-1 border-b border-[var(--ds-color-line-2)] px-1.5">
          <span className="block h-1 w-4 rounded-[var(--ds-radius-xs)] bg-[var(--ds-color-ink)]" />
          <span className="block h-1 w-2 rounded-[var(--ds-radius-xs)] bg-[var(--ds-color-muted)]" />
          <span className="block h-1 w-5 rounded-[var(--ds-radius-xs)] bg-[var(--ds-color-muted)]" />
        </div>
        <div className="min-w-0 flex-1 space-y-1 p-1.5">
          <div className="h-2 w-2/3 rounded-[var(--ds-radius-s)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)]" />
          <div className="space-y-1 rounded-[var(--ds-radius-s)] border border-[var(--ds-color-line-2)] bg-[var(--ds-color-surface)] p-1">
            <span className="block h-px w-full bg-[var(--ds-color-line-2)]" />
            <span className="block h-px w-5/6 bg-[var(--ds-color-line-2)]" />
            <span className="block h-px w-full bg-[var(--ds-color-line-2)]" />
          </div>
        </div>
      </div>
    </div>
  )
}
