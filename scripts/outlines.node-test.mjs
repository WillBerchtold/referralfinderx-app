// Tests for scripts/map/outlines.mjs, run with `npm run test:scripts`. No network: the readers get
// shapefile and dBASE bytes built here, and buildOutlines gets tables already read.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { buildOutlines, readDbf, readIdList, readShp, simplify, stateCode, toShape } from './map/outlines.mjs'

/** A .shp of one polygon record per list of rings. */
function shp(records) {
  const bodies = records.map((rings) => {
    const n = rings.reduce((a, r) => a + r.length, 0)
    const b = Buffer.alloc(44 + 4 * rings.length + 16 * n)
    b.writeInt32LE(5, 0)
    b.writeInt32LE(rings.length, 36)
    b.writeInt32LE(n, 40)
    let at = 0
    rings.forEach((r, i) => { b.writeInt32LE(at, 44 + 4 * i); at += r.length })
    let p = 44 + 4 * rings.length
    for (const r of rings) for (const [x, y] of r) { b.writeDoubleLE(x, p); b.writeDoubleLE(y, p + 8); p += 16 }
    return b
  })
  const parts = [Buffer.alloc(100)]
  bodies.forEach((body, i) => {
    const h = Buffer.alloc(8)
    h.writeInt32BE(i + 1, 0)
    h.writeInt32BE(body.length / 2, 4)
    parts.push(h, body)
  })
  return Buffer.concat(parts)
}

/** A .dbf of text fields. */
function dbf(fields, rows) {
  const head = Buffer.alloc(32 + 32 * fields.length + 1)
  const recordLength = 1 + fields.reduce((a, f) => a + f.length, 0)
  head.writeUInt32LE(rows.length, 4)
  head.writeUInt16LE(head.length, 8)
  head.writeUInt16LE(recordLength, 10)
  fields.forEach((f, i) => { head.write(f.name, 32 + 32 * i, 'latin1'); head[32 + 32 * i + 11] = 0x43; head[32 + 32 * i + 16] = f.length })
  head[head.length - 1] = 0x0d
  const body = rows.map((row) => Buffer.from(' ' + fields.map((f) => String(row[f.name] ?? '').padEnd(f.length)).join(''), 'utf8'))
  return Buffer.concat([head, ...body])
}

// Clockwise outer ring (a shapefile's outer rings run clockwise), and a counterclockwise hole inside it.
const outer = [[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]]
const hole = [[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6], [0.4, 0.4]]

describe('outlines.mjs', () => {
  it('reads polygon records and their rings from a shapefile', () => {
    assert.deepEqual(readShp(shp([[outer, hole], [outer]])), [[outer, hole], [outer]])
  })

  it('reads a dBASE table as rows of trimmed text', () => {
    const fields = [{ name: 'GEOID', length: 10 }, { name: 'NAME', length: 12 }]
    assert.deepEqual(readDbf(dbf(fields, [{ GEOID: '5507953000', NAME: 'Milwaukee' }, { GEOID: '55079', NAME: 'St. Francis' }])),
      [{ GEOID: '5507953000', NAME: 'Milwaukee' }, { GEOID: '55079', NAME: 'St. Francis' }])
  })

  it('keeps a hole with the outer ring it lies in, and drops rings too small to see', () => {
    const speck = [[5, 5], [5, 5.00001], [5.00001, 5.00001], [5.00001, 5], [5, 5]]
    assert.deepEqual(toShape([outer, hole, speck], 0.0008), [[outer, hole]])
  })

  it('simplifies a border to within the tolerance', () => {
    const wiggly = [[0, 0], [0.5, 0.0001], [1, 0], [1, 1], [0, 1], [0, 0]]
    assert.deepEqual(simplify(wiggly, 0.001), [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]])
  })

  it('reads a list of ids with town names, and refuses a line that is not an id', () => {
    assert.deepEqual([...readIdList('# sample\ntown:5513359000 Waukesha\ncounty:55133\n')], [['town:5513359000', 'Waukesha'], ['county:55133', '']])
    assert.throws(() => readIdList('Waukesha\n'), /not a town or county id/)
    assert.equal(stateCode('wi'), '55')
    assert.throws(() => stateCode('ZZ'), /no state/)
  })

  it('finds a town by its county subdivision code, by its place code, then by its name; a county by its code', () => {
    const rings = [outer]
    const { outlines, missing } = buildOutlines({
      counties: [{ row: { GEOID: '55133', STATEFP: '55', NAMELSAD: 'Waukesha County' }, rings }],
      cousubs: [{ row: { GEOID: '5507953000', STATEFP: '55', COUNTYFP: '079', NAME: 'Milwaukee', NAMELSAD: 'Milwaukee city' }, rings }],
      places: [
        { row: { GEOID: '0820000', STATEFP: '08', NAME: 'Denver', NAMELSAD: 'Denver city' }, rings },
        { row: { GEOID: '5584250', STATEFP: '55', NAME: 'Waukesha', NAMELSAD: 'Waukesha city' }, rings },
      ],
      only: readIdList('town:5507953000 Milwaukee\ntown:0803120000 Denver\ntown:5513359000 Waukesha\ncounty:55133\ntown:5500100000 Atlantis\n'),
      tolerance: 0.0008, year: '2025',
    })
    assert.deepEqual(Object.keys(outlines.towns).sort(), ['5507953000', '5513359000'])
    assert.equal(outlines.towns['5513359000'].name, 'Waukesha city')
    assert.deepEqual(Object.keys(outlines.places), ['0820000'])
    assert.deepEqual(outlines.counties['55133'].bbox, [0, 0, 1, 1])
    assert.deepEqual(missing, ['town:5500100000'])
  })
})
