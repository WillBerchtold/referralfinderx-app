/**
 * The dashboard's design rules, value for value,
 * as Tailwind classes over the shipped tokens. Pixel values are written in rem
 * sixteenths (22px = 1.375rem) so they scale with the zoom setting like the
 * rest of the app; colors are tokens only. Each constant's comment names the
 * design's class for the rule it ships.
 */

/* .d-grid: twelve columns, 14 between. */
export const GRID = 'grid grid-cols-12 gap-3.5'

/* .span-12 / .span-7 / .span-5; under 1100 every card takes the full row. */
export const SPAN = {
  12: 'col-span-12',
  7: 'col-span-12 min-[68.8125rem]:col-span-7',
  5: 'col-span-12 min-[68.8125rem]:col-span-5',
} as const

/* .panel.card: the glass panel, 20 by 22 in, 16 under 600; a size container
   so a bar row can fold when its card is narrow. `rise` staggers each card in. */
export const CARD = 'panel rise @container px-[1.375rem] py-5 max-[37.5rem]:p-4'

/* .d-head */
export const HEAD = 'flex flex-wrap items-end justify-between gap-x-5 gap-y-3'
/* The greeting is a step under the page title: 26 under the desk's 32, and on a
   phone (where the title is 26, shell.css) 22. */
export const HEAD_H2 = 'text-[length:var(--fs-26)] max-[47.5rem]:text-[length:var(--fs-22)]'
export const HEAD_P = 'mt-1 text-[length:var(--fs-14)] text-[var(--muted)]'

/* .card-h, .card-h h3, .k-ico, .more */
/* On a phone the head stays on one line: the title wraps inside its own box
   and the link keeps the end of the line, instead of the link dropping under
   a long title. */
export const CARD_H = 'mb-3.5 flex flex-wrap items-baseline justify-between gap-x-3.5 gap-y-1.5 max-[30rem]:flex-nowrap max-[30rem]:gap-x-2'
export const CARD_H3 = 'flex min-w-0 items-center gap-2.5 text-[length:var(--fs-17)] max-[30rem]:min-w-min max-[30rem]:gap-2'
export const K_ICO = 'grid size-[1.875rem] shrink-0 place-items-center rounded-[0.625rem] bg-[var(--accent-soft)] text-[var(--accent)]'
/* On a phone every control is a 44 target (design standard "Phone";
   controls.css "phone targets"): the links and the small buttons below grow
   there, since their own min-height outweighs the shared phone rule. */
export const PHONE_TAP = 'max-[30rem]:min-h-11'
/* On the narrowest phone at 125 % text a title and its link cannot share a
   line at their shortest; the link's words then wrap (right-aligned) rather
   than run past the card. */
export const MORE = `inline-flex shrink-0 items-center gap-1 text-[length:var(--fs-13)] font-bold hover:underline ${PHONE_TAP} max-[30rem]:min-w-0 max-[30rem]:shrink max-[30rem]:text-right`

/* .card-note, .kpi-s */
export const NOTE = 'mt-3 text-[length:var(--fs-13)] text-[var(--muted)]'
export const KPI_S = 'min-w-0 text-[length:var(--fs-12)] text-[var(--muted)]'
/* .kpi-l */
export const KPI_L = 'text-[length:var(--fs-13)] font-[650] text-[var(--muted)]'

/* .todo, .todo-item (with its 3-wide stripe), .todo-n/-t/-s, .todo-item .btn, .todo-clear */
export const TODO_GRID = 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,12.5rem),1fr))] gap-2.5'
/* Four to-dos as an even set: 4 across where four 200-wide tiles fit, else
   2 by 2, one column on a phone -- never 3 and a lone 1. */
export const TODO_GRID_4 = 'grid grid-cols-1 gap-2.5 @min-[25.625rem]:grid-cols-2 @min-[51.875rem]:grid-cols-4'
export const TODO_ITEM =
  'relative flex flex-col gap-1.5 rounded-[1.125rem] border border-[var(--ds-color-line)] bg-[var(--card-2)] ' +
  'px-4 pt-4 pb-3.5 ' +
  "before:absolute before:top-4 before:bottom-4 before:left-0 before:w-[0.1875rem] before:rounded-r-[0.1875rem] before:bg-[var(--t)] before:content-['']"
export const TODO_TONE = {
  accent: '[--t:var(--accent)]',
  warn: '[--t:var(--warn)]',
  no: '[--t:var(--no)]',
  calm: '[--t:var(--line-strong)]',
} as const
export const TODO_N = 'num text-[length:var(--fs-34)] leading-none font-[750] tracking-[-.03em]'
export const TODO_T = 'text-[length:var(--fs-14)] font-[650]'
export const TODO_S = 'grow text-[length:var(--fs-13)] text-[var(--muted)]'
/* No own phone min-height here: the shared phone rule (controls.css) gives the
   primary 48 and the secondaries 44, and a class of this file's would outrank
   it. */
export const TODO_BTN = 'btn mt-1 min-[30.0625rem]:min-h-8.5 self-start px-3.5 text-[length:var(--fs-13)]'
/* The teams setup prompts under the to-dos: the same surface, stripe and
   button, laid out as full-width rows so the card reads as one set. */
export const TODO_LIST = 'grid grid-cols-[minmax(0,1fr)] gap-2.5'
export const TODO_ROW =
  'relative flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[1.125rem] border border-[var(--ds-color-line)] bg-[var(--card-2)] ' +
  'px-4 py-3 ' +
  /* Under 30rem the icon stays at the start of the text (a grid of icon, then
     text and button), instead of alone on a line above it when the text's
     wrap basis outgrows the row. */
  'max-[30rem]:grid max-[30rem]:grid-cols-[auto_minmax(0,1fr)] max-[30rem]:items-start ' +
  "before:absolute before:top-3 before:bottom-3 before:left-0 before:w-[0.1875rem] before:rounded-r-[0.1875rem] before:bg-[var(--t)] before:content-['']"
export const TODO_ROW_ICON = 'shrink-0 text-[var(--warn)] max-[30rem]:mt-[0.1875rem]'
export const TODO_ROW_T = 'min-w-0 flex-[1_1_16rem] text-[length:var(--fs-14)] font-[650] [overflow-wrap:anywhere]'
export const TODO_ROW_BTN =
  'btn btn-secondary min-h-8.5 shrink-0 px-3.5 text-[length:var(--fs-13)] max-[30rem]:min-h-11 ' +
  'max-[30rem]:col-start-2 max-[30rem]:justify-self-start'
export const TODO_CLEAR = 'flex items-center gap-2.5 text-[length:var(--fs-14)] text-[var(--muted)]'

/* .bars, .bar-row (folding the track under its label in a card under 440, or
   a screen under 600), .track */
export const BARS = 'grid gap-2.5 max-[37.5rem]:w-full'
export const BAR_ROW =
  'grid grid-cols-[minmax(6.875rem,10.625rem)_minmax(0,1fr)_3rem] items-center gap-3 text-[length:var(--fs-14)] ' +
  '@max-[27.5rem]:grid-cols-[minmax(0,1fr)_3rem] @max-[27.5rem]:gap-x-3 @max-[27.5rem]:gap-y-1 ' +
  'max-[37.5rem]:grid-cols-[minmax(0,1fr)_2.75rem]'
export const BAR_TRACK =
  'h-2 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--line-strong)_70%,transparent)] ' +
  '@max-[27.5rem]:col-span-full @max-[27.5rem]:row-start-2 max-[37.5rem]:col-span-full max-[37.5rem]:row-start-2'
export const BAR_V = 'num text-right font-bold'
export const BAR_FILL = {
  accent: 'bg-[var(--accent)]',
  warn: 'bg-[var(--warn)]',
  no: 'bg-[var(--no)]',
  /* Ink and neutral, never the tag kinds' blue and violet (the design
     standard keeps those colors for tags). */
  ink: 'bg-[var(--ink)]',
  neutral: 'bg-[var(--muted)]',
} as const

/* .mini-list, .mini */
export const MINI_LIST = 'grid gap-2'
export const MINI =
  'flex items-center gap-3 rounded-[0.875rem] border border-[var(--line)] ' +
  'bg-[color-mix(in_srgb,var(--bg)_45%,transparent)] px-3 py-2.5 text-[length:var(--fs-14)]'
export const MINI_GROW = 'min-w-0 flex-1'
export const MINI_SMALL = 'block text-[length:var(--fs-12)] text-[var(--muted)]'

/* .pairs, .pair-s */
export const PAIRS = 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,7rem),1fr))] gap-2.5'
/* `text-balance`: a short label never leaves one word alone on its last
   line ("Accounts switched / off"). */
export const PAIR =
  'text-balance rounded-[0.875rem] border border-[var(--line)] bg-[color-mix(in_srgb,var(--bg)_45%,transparent)] px-3.5 py-3'
export const PAIR_B = 'num block text-[length:var(--fs-22)] font-[750] tracking-[-.02em]'
export const PAIR_SPAN = 'text-[length:var(--fs-12)] text-[var(--muted)]'
/* A pair with no reading yet: one faint 12 line under its words. */
export const PAIR_NOTE = 'mt-0.5 block text-[length:var(--fs-12)] text-[var(--muted)]'

/* .legend */
export const LEGEND = 'mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-[length:var(--fs-13)] text-[var(--muted)]'
export const LEGEND_ITEM = 'inline-flex items-center gap-[0.4375rem]'
export const LEGEND_SWATCH = 'h-[0.1875rem] w-3.5 rounded-[0.1875rem]'
