import type { Office } from '../../lib/types'
import { newPatientsWord } from '../../lib/compactResults'
import { officeRegion, officeSpecialty, officeSpecialtyList, officeTown } from '../../lib/columns'
import { placeName, whyListed, type DirectoryEntry, type LayerMatch, type OfficeNode } from '../../lib/directory'
import { csvCell, specialtyList } from '../../lib/specialtyNames'
import { planAnswers } from './compact/rowFacts'

/*
 * The search page's CSV export: the header, the columns and the Why listed
 * reasons. The context-office reason reads in plain words ("Offered by
 * {group}; no specific office listed.").
 */

// A cell that opens with =, +, -, or @ gets interpreted as a formula by
// Excel/Sheets on open -- prefix with an apostrophe so it's always read back
// as plain text (CSV/formula injection, OWASP-standard mitigation).
export function sanitizeCsvCell(v: string): string {
  return /^[=+\-@]/.test(v) ? `'${v}` : v
}

/**
 * One line of the export: an office the page shows, whichever shape it came
 * in (an `Office` from /offices, or an `OfficeNode` from the directory
 * routes), with Why listed.
 */
export interface ExportRow {
  name: string
  specialty: string
  subspecialty: string
  location: string
  region: string
  phone: string
  /** The list's own word: Taking, Not taking, Not sure or Closed. */
  newPatients: string
  /** "Ages seen": the cell text. */
  ages: string
  spanish: string
  why: string
  /** The office's answer on each picked plan, in the row's own words; none where the page gives none. */
  plans?: string[]
}

/** The plans the search is filtered by, and which of them came from the standard list. */
export interface PickedPlans { names: readonly string[]; fromList: ReadonlySet<string> }

const answersOf = (o: Office, plans?: PickedPlans) => planAnswers(o.insurance, plans?.names ?? [], plans?.fromList).map((a) => a.word)

/** An office row. Specialty, Location and Region read the derived values for
 *  a seeded row, as the list does. A Release 1 Specialty cell joins every
 *  name with "; "; a held row (no `specialties` list) reads `officeSpecialty`. */
export function officeExportRow(o: Office, searched: string, plans?: PickedPlans): ExportRow {
  return {
    name: o.provider_name,
    specialty: o.specialties === undefined ? officeSpecialty(o) : csvCell(officeSpecialtyList(o)),
    subspecialty: o.subspecialty,
    location: officeTown(o),
    region: officeRegion(o),
    phone: o.phone,
    newPatients: newPatientsWord(o.new_patients, o.is_closed).word,
    ages: o.ages_text || 'Ages not recorded',
    spanish: o.spanish,
    why: whyListed(o.specialty_match ?? null, searched),
    plans: answersOf(o, plans),
  }
}

/** A context office: shown for its phone under a group, practice or place
 *  that itself offers the specialty, with no office of its own named. */
export const layerWhy = (layerName: string) => `Offered by ${layerName}; no specific office listed.`

/** A directory node: matched (its own match) or context (its layer's). A
 *  Release 1 Specialty cell joins every name with "; "; a held node keeps
 *  today's expression verbatim. */
export function nodeExportRow(node: OfficeNode, why: string, town = ''): ExportRow {
  return {
    name: node.name,
    specialty: node.specialties === undefined ? node.specialty : csvCell(specialtyList(node)),
    subspecialty: '',
    location: node.location || town,
    region: '',
    phone: node.phone,
    newPatients: newPatientsWord(node.new_patients, node.is_closed).word,
    ages: '',
    spanish: '',
    why,
  }
}

/** Every office: the page's offices, then the offices shown in the layer
 *  block. */
export function listExportRows(offices: Office[], layers: LayerMatch[], searched: string, plans?: PickedPlans): ExportRow[] {
  return [
    ...offices.map((o) => officeExportRow(o, searched, plans)),
    ...layers.flatMap((l) => l.offices.map((node) => nodeExportRow(node, layerWhy(l.name)))),
  ]
}

/** By group: the page's matched and context offices. A context office is
 *  named for the layer that offers the specialty -- its place, then its
 *  practice, then its group, the first whose own label matched. `facts`: the
 *  offices as `GET /offices` answers them, which carry the plans' answers. */
export function treeExportRows(entries: DirectoryEntry[], searched: string, plans?: PickedPlans, facts?: ReadonlyMap<number, Office> | null): ExportRow[] {
  const rows: ExportRow[] = []
  const add = (node: OfficeNode, why: string, town?: string) => {
    const office = facts?.get(node.id)
    // A context office's line on the page gives its phone and fax only.
    const answers = node.context ? [] : office ? answersOf(office, plans) : plans?.names.map(() => 'Not recorded')
    rows.push({ ...nodeExportRow(node, why, town), plans: answers })
  }
  for (const entry of entries) {
    if (entry.kind === 'office' && entry.office) {
      add(entry.office, whyListed(entry.office.match, searched))
      continue
    }
    const practiceMatches = new Map(entry.practice_matches.filter((m) => m.match).map((m) => [m.id, m.name]))
    for (const place of entry.places) {
      for (const node of place.offices) {
        let why = whyListed(node.match, searched)
        if (node.context || !node.match) {
          const layerName = place.match
            ? placeName(place)
            : node.practice && practiceMatches.has(node.practice.id)
              ? practiceMatches.get(node.practice.id)!
              : entry.group?.match
                ? entry.group.name
                : ''
          why = layerName ? layerWhy(layerName) : why
        }
        add(node, why, place.town)
      }
    }
    // The group's offices with no place (DirectoryEntry.offices, "Also
    // offered by this group"): on screen, so in the file too.
    for (const node of entry.offices ?? []) {
      const why = node.context || !node.match
        ? (entry.group?.match ? layerWhy(entry.group.name) : whyListed(node.match, searched))
        : whyListed(node.match, searched)
      add(node, why)
    }
  }
  return rows
}

const cell = (v: string | undefined) => `"${sanitizeCsvCell(String(v ?? '')).replace(/"/g, '""')}"`

/** The file's text: the header, then one quoted line per row. `plans`: the picked plans, a column each. */
export function exportCsvText(rows: ExportRow[], plans: readonly string[] = []) {
  const header = ['Office Name', 'Specialty', 'Subspecialty', 'Location', 'Region', 'Phone', 'New Patients', ...plans.map(cell), 'Ages seen', 'Spanish', 'Why listed']
  const lines = rows.map((r) =>
    [r.name, r.specialty, r.subspecialty, r.location, r.region, r.phone, r.newPatients, ...plans.map((_, i) => r.plans?.[i]), r.ages, r.spanish, r.why]
      .map(cell)
      .join(','),
  )
  return [header.join(','), ...lines].join('\n')
}

export function exportCsv(rows: ExportRow[], plans: readonly string[] = []) {
  const csv = exportCsvText(rows, plans)
  const blob = new Blob([csv], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'referralfinderx-results.csv'
  a.click()
  URL.revokeObjectURL(url)
}
