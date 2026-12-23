/**
 * The map's words. Each is one plain sentence that says what is true and
 * names no method.
 */

/** Where the map would be, when it cannot be drawn: no tile address, a style
 *  or tile error, maplibre failing to load or start, or the organization's
 *  map switched off since sign-in. */
export const MAP_UNAVAILABLE = 'The map isn’t available right now.'

/** Where the map would be, when the browser has no WebGL: true for this
 *  computer, not just for now. */
export const MAP_NO_WEBGL = 'This browser can’t draw the map.'

/** The map region's name, with the count it shows. */
export function mapLabel(shown: number): string {
  return `Map showing ${shown.toLocaleString()} ${shown === 1 ? 'office' : 'offices'}`
}

/** The one line beside the map when some of the listed offices have no point
 *  yet. They stay in the list. */
/** Beside the count above the list: "16 offices, 4 not on the map". */
export function unplacedLine(n: number): string {
  return `${n.toLocaleString()} not on the map`
}

/** The picked plans in a sentence: "Medicaid", "Medicaid or Medicare"; more than two are not named again. An office counts when it takes one of them. */
function planNames(plans: readonly string[], many: string) {
  return plans.length > 2 ? many : plans.join(' or ')
}

/** Beside the count above the list, with a plan picked: "12 offices, 3 confirmed for Medicaid". */
export function confirmedLine(n: number, of: number, plans: readonly string[]): string {
  return `${n === 0 ? 'none ' : n < of ? n.toLocaleString() + ' ' : of > 1 ? 'all ' : ''}confirmed for ${planNames(plans, n === 0 ? 'any of these plans' : 'at least one of these plans')}`
}

/** Above the offices that take one of the picked plans, where the list gives them a heading of their own. */
export function confirmedHeading(plans: readonly string[]): string {
  return `Confirmed for ${planNames(plans, 'at least one of these plans')}`
}

/** Above the offices whose answer on the picked plans is not known, after the confirmed ones. */
export function unconfirmedLine(plans: readonly string[]): string {
  return `Not confirmed for ${planNames(plans, 'any of these plans')}`
}

/** In the row of an office with no point yet. */
export const NOT_ON_MAP = 'Not on the map'

/** The basemap's credit (OpenStreetMap data, ODbL). Shown on the map, as a
 *  link, whenever a basemap is drawn; never folded behind a button. */
export const OSM_CREDIT_TEXT = '© OpenStreetMap contributors'
export const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright'

/** Past the cap: what the page holds, and why rings and the map area wait. */
export function cappedLine(shown: number, total: number) {
  return 'Showing the first ' + shown.toLocaleString() + ' of ' + total.toLocaleString() +
    ' matches. Add a filter to narrow them; distance rings and the map area work once every match fits.'
}
export const CAPPED_RINGS = 'Distance rings work once a filter brings every match onto this page.'
/** With a distance set: offices left out because nobody can say how far they are. `elsewhere`: the picked town's own are listed. */
export function awayLine(n: number, elsewhere: boolean) {
  return `Not listed: ${n.toLocaleString()} ${n === 1 ? 'office' : 'offices'} ${elsewhere ? 'in other towns, ' : ''}not on the map yet.`
}
/** A distance is set and only the picked places are searched. */
export function onlyLine(places: string, miles: number) {
  return `Only offices in ${places} are listed, not every office within ${miles} mi.`
}
/** Where distances start when it is only the middle of the results (no
 *  town filter, no point the person set), and when that middle means little. */
export const MIDDLE_NOTE = 'Distances are from the middle of these results. Choose a town, or drag the point, to measure from there.'
export const WIDE_NOTE = 'These offices are spread over a wide area, so distances from the middle mean little. Choose a town to see what is near it.'

/** On the map, when the basemap file has nothing to draw where it is looking
 *  (a file cut for one area). In sample mode it says how to add the rest. */
export const MAP_OUTSIDE = 'The map has no streets for this area yet.'
export const MAP_OUTSIDE_SAMPLE = 'The sample map has streets for the Milwaukee area only. For every sample town, cut the full map: see “Map” in the README.'
