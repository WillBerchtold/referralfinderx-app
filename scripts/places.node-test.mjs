import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildBorders, buildIndex, buildZips, populations, readCsv, readGazetteer, townName } from './map/places.mjs'

describe('places', () => {
  it('names a town the way people say it', () => {
    assert.equal(townName('Cleveland city'), 'Cleveland')
    assert.equal(townName('Bethesda CDP'), 'Bethesda')
    assert.equal(townName('Lake in the Hills village'), 'Lake in the Hills')
    assert.equal(townName('Nashville-Davidson metropolitan government (balance)'), 'Nashville-Davidson')
    assert.equal(townName('San Juan zona urbana'), 'San Juan')
    assert.equal(townName('Winston-Salem city'), 'Winston-Salem')
  })

  it('reads Gazetteer and population tables', () => {
    const gaz = readGazetteer('USPS\tGEOID\tNAME\tINTPTLAT\tINTPTLONG                    \nOH\t3916000\tCleveland city\t41.48\t-81.68\n')
    assert.deepEqual(gaz, [{ USPS: 'OH', GEOID: '3916000', NAME: 'Cleveland city', INTPTLAT: '41.48', INTPTLONG: '-81.68' }])
    const csv = readCsv('SUMLEV,STATE,COUNTY,PLACE,NAME,POPESTIMATE2024,POPESTIMATE2025\n' +
      '040,39,000,00000,Ohio,1,11900000\n050,39,035,00000,Cuyahoga County,1,1230000\n' +
      '162,39,000,16000,"Cleveland city",1,360000\n157,39,035,16000,Cleveland city (pt.),1,360000\n')
    const pops = populations(csv)
    assert.equal(pops.get('39'), 11900000)
    assert.equal(pops.get('39035'), 1230000)
    assert.equal(pops.get('3916000'), 360000)
  })

  it('indexes states, counties and towns by state, most populous first', () => {
    const index = buildIndex({
      places: [
        { GEOID: '3916000', NAME: 'Cleveland city', INTPTLAT: '41.4764', INTPTLONG: '-81.6805' },
        { GEOID: '3918000', NAME: 'Columbus city', INTPTLAT: '39.98', INTPTLONG: '-82.98' },
        { GEOID: '9900000', NAME: 'Nowhere city', INTPTLAT: '0', INTPTLONG: '0' },
      ],
      counties: [{ GEOID: '39035', NAME: 'Cuyahoga County', INTPTLAT: '41.42', INTPTLONG: '-81.66' }],
      pops: new Map([['39', 11900000], ['3916000', 360000], ['3918000', 910000], ['39035', 1230000]]),
      stateShapes: new Map([['39', [-82.67, 40.19]]]),
    })
    const oh = index.states['39']
    assert.deepEqual(oh.state, ['Ohio', 'OH', 11900000, -82.67, 40.19])
    assert.deepEqual(oh.towns.map(t => t[1]), ['Columbus', 'Cleveland'])
    assert.deepEqual(oh.towns[1], ['16000', 'Cleveland', 360000, -81.68, 41.48])
    assert.deepEqual(oh.counties, [['035', 'Cuyahoga County', 1230000, -81.66, 41.42]])
    assert.equal(index.states['99'], undefined)
    // DC and Puerto Rico are in; every state has its line.
    assert.equal(index.states['11'].state[1], 'DC')
    assert.equal(index.states['72'].state[0], 'Puerto Rico')
    assert.equal(Object.keys(index.states).length, 52)
  })

  it('splits ZIP points by first digit and borders by state and ZIP prefix', () => {
    assert.deepEqual(buildZips([{ GEOID: '02903', INTPTLAT: '41.8186', INTPTLONG: '-71.4097' }]), { 0: { '02903': [-71.41, 41.819] } })
    // A one-degree square, clockwise as shapefile outer rings run.
    const square = [[[[-72, 41], [-72, 42], [-71, 42], [-71, 41], [-72, 41]]]][0]
    const files = buildBorders({
      states: [{ row: { STATEFP: '44', NAME: 'Rhode Island' }, rings: square }],
      counties: [{ row: { STATEFP: '44', GEOID: '44007', NAMELSAD: 'Providence County' }, rings: square }],
      places: [{ row: { STATEFP: '44', GEOID: '4459000', NAMELSAD: 'Providence city' }, rings: square }],
      zctas: [{ row: { ZCTA5CE20: '02903' }, rings: square }],
    })
    assert.deepEqual(Object.keys(files).sort(), ['44-towns.json', '44.json', 'zip-029.json'])
    assert.equal(files['44.json'].state.name, 'Rhode Island')
    assert.equal(files['44.json'].counties['44007'].name, 'Providence County')
    assert.equal(files['44-towns.json']['4459000'].name, 'Providence')
    assert.deepEqual(files['zip-029.json']['02903'].bbox, [-72, 41, -71, 42])
  })
})
