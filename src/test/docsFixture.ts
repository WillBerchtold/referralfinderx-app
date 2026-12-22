import type { DocBodies, DocFigure, DocsManifest, DocText } from '../lib/docs'

/**
 * A small, fixed set of guides for the tests that exercise the reader and the
 * figure overlay.
 *
 * A test that asserts on the real guides' words breaks whenever a guide is
 * edited, and the reader has nothing to do with the content. This is the same
 * shape, with ids, titles and figures the reader and the overlay
 * need, in plain words that name no real screen. A test uses it with
 *
 *   vi.mock('../lib/docsBundle/manifest.json', async () => ({ default: (await import('../test/docsFixture')).FIXTURE_MANIFEST }))
 *   vi.mock('../lib/docsBundle/bodies.json', async () => ({ default: (await import('../test/docsFixture')).FIXTURE_BODIES }))
 *
 * The figure numbers (image size, callout rects) are the ones a real capture
 * produced and `FigureCallouts.test.tsx` checks against that capture's own
 * measured pixels.
 */

const still = (key: string, role: string) => ({
  dark: { src: `/fixture-figures/${key}--${role}--dark.png`, w: 3200, h: 1900 },
  light: { src: `/fixture-figures/${key}--${role}--light.png`, w: 3200, h: 1900 },
})

const figure = (key: string, role: string, alt: string, caption: string, callouts: DocFigure['callouts'] = [], clip: DocFigure['clip'] = null): DocFigure => ({
  key, alt, caption, still: still(key, role), clip, crop: null, callouts,
})

const COLUMN_PICKER = figure(
  '74-column-picker', 'lite',
  'The column picker open above the results grid, listing the columns shown and others that can be added.',
  'The column picker lists the columns on show and offers more to add.',
  [
    { n: 1, label: 'Choose columns', rect: [0.691563, 0.481053, 0.0175, 0.029474] },
    { n: 2, label: 'Columns', rect: [0.553125, 0.522105, 0.151563, 0.015789] },
    { n: 3, label: 'Add columns', rect: [0.553125, 0.742632, 0.151563, 0.015789] },
  ],
)

const BULK_EDIT = figure(
  '40-bulk-edit', 'basic',
  'The bulk editor panel beside the results, with a checkbox for each office and fields for the new details.',
  'The bulk editor lists the offices that will change and lets you untick any of them.',
  [
    { n: 1, label: 'The locations, selected by default', rect: [0.730625, 0.115789, 0.259375, 0.140526] },
    { n: 2, label: 'Limited to your current search', rect: [0.752188, 0.282105, 0.229688, 0.018947] },
    { n: 3, label: 'Keep as is', rect: [0.864063, 0.650526, 0.125938, 0.033684] },
  ],
)

const RESULTS = figure(
  '07-results', 'lite',
  'A search with one filter set, its filter chip, and the matching offices listed below.',
  'A filter you set shows as a chip that says why the list is narrower.',
  [
    { n: 1, label: 'Active filter chips', rect: [0.153125, 0.369474, 0.104063, 0.025263] },
    { n: 2, label: 'Clear all', rect: [0.262188, 0.367368, 0.041875, 0.029474] },
    { n: 3, label: 'The list of matching offices', rect: [0.145, 0.423158, 0.5775, 0.576842] },
  ],
  {
    dark: { src: '/fixture-clips/M1-filters-apply-dark.gif', w: 3200, h: 1900 },
    light: { src: '/fixture-clips/M1-filters-apply-light.gif', w: 3200, h: 1900 },
  },
)

const COMBOBOX = figure(
  '06-combobox-open', 'lite',
  'A filter list open, with a search field and the values it offers.',
  'Opening a filter shows a searchable list of its values.',
)

const SAVED = figure(
  '13-saved-filters', 'lite',
  'The saved-search menu open, with a field to name the current search.',
  'The saved-search menu keeps a search you use often.',
)

const ui = (text: string) => ({ kind: 'ui' as const, text })
const p = (text: DocText) => ({ type: 'p' as const, text })

const savedBlocks = () => [
  { type: 'section' as const, id: 's-7-1', number: '7.1', title: 'Saving a search' },
  p(['Press ', ui('Save this search'), ' to keep what you have set.']),
  { type: 'figure' as const, figure: SAVED },
  p(['A saved search follows your account to any computer you sign in from.']),
]

export const FIXTURE_MANIFEST = {
  bundleVersion: 1,
  entries: [
    { id: 'searching', title: 'Searching the directory', answers: 'Finding offices.', minLevel: 'lite', to: '/docs/searching' },
    { id: 'column-picker', title: 'Choosing which columns show', answers: 'Adding columns to the results.', minLevel: 'lite', to: '/docs/column-picker' },
    { id: 'saved-filters', title: 'Saving the searches you repeat', answers: 'Saving, applying and removing saved searches.', minLevel: 'lite', to: '/docs/saved-filters' },
    { id: 'sending-for-review', title: 'Sending a change for review', answers: 'What happens after you send a change.', minLevel: 'basic', to: '/docs/sending-for-review' },
    { id: 'group-suggest', title: 'Changing every office in a group', answers: 'Changing several offices together.', minLevel: 'basic', to: '/docs/group-suggest' },
    { id: 'reviewing-changes', title: 'Reviewing changes from your team', answers: 'Approving or returning a change.', minLevel: 'advanced', to: '/docs/reviewing-changes' },
    { id: 'master-teams', title: 'Setting up your teams', answers: 'Making a team and choosing who is in it.', minLevel: 'master', to: '/docs/master-teams' },
  ],
} as unknown as DocsManifest

export const FIXTURE_BODIES = {
  searching: {
    id: 'searching',
    standfirst: ['Finding offices: what each filter does.'],
    blocks: [
      { type: 'section', id: 's-1', number: '1', title: 'Choosing a filter' },
      p(['Open a filter to see the values it offers.']),
      { type: 'figure', figure: COMBOBOX },
      p(['Pick a value and the list narrows.']),
      { type: 'section', id: 's-2', number: '2', title: 'Reading the results' },
      p(['Each filter you set shows as a chip.']),
      p(['Press a chip to take it off.']),
      { type: 'subsection', id: 's-2-1', title: 'The chips' },
      p(['A chip says what narrowed the list.']),
      { type: 'note', text: ['A chip is not a saved search.'] },
      { type: 'figure', figure: RESULTS },
      { type: 'subsection', id: 's-2-2', title: 'Starting again' },
      { type: 'steps', items: [['Press ', ui('Clear all'), '.'], ['Choose a new filter.']] },
      { type: 'list', items: [['Chips stay until you remove them.'], ['The count updates as you go.']] },
      { type: 'call', tone: 'info', title: 'Good to know', body: [['The list never changes until you set a filter.']] },
      { type: 'section', id: 's-3', number: '3', title: 'The switches' },
      {
        type: 'terms',
        caption: 'The switches under the filters',
        items: [
          { term: 'Spanish', text: ['Offices with Spanish-speaking staff.'] },
          { term: 'Adults', text: ['Offices that see adults.'] },
          { term: 'New patients', text: ['Offices taking new patients.'] },
          { term: 'Include closed', text: ['Offices marked closed.'] },
          { term: 'Telehealth', text: ['Offices that offer visits by video.'] },
          { term: 'Walk-ins', text: ['Offices that take people without an appointment.'] },
        ],
      },
    ],
  },
  'column-picker': {
    id: 'column-picker',
    standfirst: ['Adding columns to the results.'],
    blocks: [
      { type: 'section', id: 's-4-9', number: '4.9', title: 'The column picker' },
      p(['Open the picker to add or hide a column.']),
      { type: 'figure', figure: COLUMN_PICKER },
    ],
  },
  'saved-filters': { id: 'saved-filters', standfirst: ['Saving, applying and removing saved searches.'], blocks: savedBlocks() },
  'sending-for-review': {
    id: 'sending-for-review',
    standfirst: ['What happens after you send a change.'],
    blocks: [
      p(['A change you send waits for a reviewer on your team.']),
      {
        type: 'guidance',
        items: [
          { stance: 'do', title: 'Do send it when', text: ['You have checked the details with the office.'] },
          { stance: 'dont', title: 'Do not, when', text: ['You are guessing.'] },
        ],
      },
    ],
  },
  'reviewing-changes': {
    id: 'reviewing-changes',
    standfirst: ['Approving or returning a change.'],
    blocks: [p(['Open a change to approve it or send it back.'])],
  },
  'master-teams': {
    id: 'master-teams',
    standfirst: ['Making a team and choosing who is in it.'],
    blocks: [p(['A team shares one queue of tickets.'])],
  },
  'group-suggest': {
    id: 'group-suggest',
    standfirst: ['Two shortcuts for practices with several sites.'],
    blocks: [
      { type: 'section', id: 's-16-1', number: '16.1', title: 'Changing many offices' },
      p(['Choose the offices, then change them together.']),
      { type: 'figure', figure: BULK_EDIT },
    ],
  },
} as unknown as DocBodies
