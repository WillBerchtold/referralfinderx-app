import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { acrossDateLine, addSurvey, buildBorders, buildIndex, buildZips, placeCounties, populations, readCsv, readGazetteer, townIds, townKind, townName } from './map/places.mjs'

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
    assert.deepEqual(readGazetteer('USPS|GEOID|NAME\nOH|3916000|Cleveland city\n'), [{ USPS: 'OH', GEOID: '3916000', NAME: 'Cleveland city' }])
    const csv = readCsv('SUMLEV,STATE,COUNTY,PLACE,NAME,POPESTIMATE2024,POPESTIMATE2025\n' +
      '040,39,000,00000,Ohio,1,11900000\n050,39,035,00000,Cuyahoga County,1,1230000\n' +
      '162,39,000,16000,"Cleveland city",1,360000\n157,39,035,16000,Cleveland city (pt.),1,360000\n')
    const pops = populations(csv)
    assert.equal(pops.get('39'), 11900000)
    assert.equal(pops.get('39035'), 1230000)
    assert.equal(pops.get('3916000'), 360000)
    // The survey fills only what the estimates leave out.
    addSurvey(pops, 'GEO_ID|B01003_E001|B01003_M001\n1600000US3916000|1|2\n1600000US2407125|67000|900\n860Z200US02903|9|9\n')
    assert.equal(pops.get('3916000'), 360000)
    assert.equal(pops.get('2407125'), 67000)
    assert.equal(pops.has('02903'), false)
  })

  it('uses the names people use, keeps the boroughs, and drops cities since merged', () => {
    const at = { INTPTLAT: '0', INTPTLONG: '0' }
    const index = buildIndex({
      places: [
        { GEOID: '2148006', NAME: 'Louisville/Jefferson County metro government (balance)', ...at },
        { GEOID: '2148000', NAME: 'Louisville city', ...at },
        { GEOID: '4007300', NAME: 'Boise City city', ...at },
      ],
      counties: [], cousubs: [{ GEOID: '3604710022', NAME: 'Brooklyn borough', FUNCSTAT: 'G', ...at }], pops: new Map(),
    })
    assert.deepEqual(index.states['21'].towns.map(t => [t[0], t[1]]), [['48006', 'Louisville']])
    assert.equal(index.states['40'].towns[0][1], 'Boise City')
    assert.equal(index.states['36'].towns[0][1], 'Brooklyn')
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

  it('keeps a state across the date line in one piece', () => {
    assert.deepEqual(acrossDateLine([[[179, 51], [180, 52]], [[-150, 60], [-149, 61]]]), [[[-181, 51], [-180, 52]], [[-150, 60], [-149, 61]]])
    const ohio = [[[-84, 40], [-81, 41]]]
    assert.equal(acrossDateLine(ohio), ohio)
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

  it('reads town and township populations and each place\'s county', () => {
    const csv = readCsv('SUMLEV,STATE,COUNTY,PLACE,COUSUB,NAME,POPESTIMATE2025\n' +
      '061,44,009,00000,67460,South Kingstown town,31900\n' +
      '162,34,000,08920,00000,Burlington city,9900\n157,34,005,08920,00000,Burlington city,9900\n' +
      '157,42,003,61000,00000,Pittsburgh city (pt.),300000\n157,42,007,61000,00000,Pittsburgh city (pt.),10\n' +
      '157,42,003,99990,00000,Balance of Allegheny County,1\n')
    assert.equal(populations(csv).get('4400967460'), 31900)
    assert.deepEqual([...placeCounties(csv)], [['3408920', '005'], ['4261000', '003']])
    assert.equal(townKind('Burlington township'), 'township')
    assert.equal(townKind('Falmouth CDP'), 'CDP')
    assert.equal(townKind('Boston'), '')
  })

  it('adds working towns and townships in their twelve states, one entry where a place shares the name', () => {
    const at = (geoid, name, lat, lon, more = {}) => ({ GEOID: geoid, NAME: name, INTPTLAT: String(lat), INTPTLONG: String(lon), ...more })
    const index = buildIndex({
      places: [
        at('2507000', 'Boston city', 42.33, -71.02),
        at('2523070', 'Falmouth CDP', 41.56, -70.62),
        at('4438000', 'Kingston CDP', 41.48, -71.52),
        at('3408920', 'Burlington city', 40.07, -74.85),
        at('3915000', 'Clinton village', 40.9, -81.6),
      ],
      counties: [
        { GEOID: '25025', NAME: 'Suffolk County', INTPTLAT: '42.3', INTPTLONG: '-71' },
        { GEOID: '34005', NAME: 'Burlington County', INTPTLAT: '40', INTPTLONG: '-74.7' },
        { GEOID: '34021', NAME: 'Mercer County', INTPTLAT: '40.3', INTPTLONG: '-74.7' },
      ],
      cousubs: [
        at('2502507000', 'Boston city', 42.33, -71.02, { FUNCSTAT: 'A' }),
        at('2500123105', 'Falmouth town', 41.57, -70.6, { FUNCSTAT: 'A' }),
        at('4400967460', 'South Kingstown town', 41.45, -71.53, { FUNCSTAT: 'A' }),
        at('3400508920', 'Burlington city', 40.07, -74.85, { FUNCSTAT: 'A' }),
        at('3400508950', 'Burlington township', 40.06, -74.84, { FUNCSTAT: 'A' }),
        at('3402108960', 'Burlington township', 40.25, -74.7, { FUNCSTAT: 'A' }),
        at('3400500000', 'County subdivisions not defined', 40, -74.7, { FUNCSTAT: 'F' }),
        at('3401300100', 'Unorganized territory', 40, -74.7, { FUNCSTAT: 'N' }),
        at('3901515000', 'Clinton township', 40.9, -81.6, { FUNCSTAT: 'A' }),
      ],
      pops: new Map([['2507000', 650000], ['2502507000', 650000], ['2500123105', 32000], ['4400967460', 31900], ['3408920', 9900], ['3400508920', 9900], ['3400508950', 22000], ['3402108960', 500]]),
      placeCounty: new Map([['2507000', '025'], ['3408920', '005']]),
    })
    const towns = fips => Object.fromEntries(index.states[fips].towns.map(t => [t[0], t.slice(1)]))
    // Boston once, as the town government; the Falmouth CDP folds into Falmouth town; Kingston stays a place of its own.
    assert.deepEqual(Object.keys(towns('25')).sort(), ['02507000', '00123105'].sort())
    assert.deepEqual(towns('25')['00123105'], ['Falmouth', 32000, -70.6, 41.57])
    assert.deepEqual(Object.keys(towns('44')).sort(), ['00967460', '38000'])
    assert.equal(towns('44')['00967460'][0], 'South Kingstown')
    // New Jersey: the city and two townships named Burlington, told apart by county, then by kind.
    const nj = towns('34')
    assert.deepEqual(Object.keys(nj).sort(), ['00508920', '00508950', '02108960'])
    assert.equal(nj['00508920'][4], 'Burlington County, city')
    assert.equal(nj['00508950'][4], 'Burlington County, township')
    assert.equal(nj['02108960'][4], 'Mercer County')
    // Ohio's townships are not governments the box offers.
    assert.deepEqual(Object.keys(towns('39')), ['15000'])
    // Only kept towns get a border.
    const square = [[[[-72, 41], [-72, 42], [-71, 42], [-71, 41], [-72, 41]]]][0]
    const files = buildBorders({
      states: [], counties: [], zctas: [],
      places: [{ row: { STATEFP: '25', GEOID: '2507000', NAMELSAD: 'Boston city' }, rings: square }],
      cousubs: [{ row: { STATEFP: '25', GEOID: '2502507000', NAMELSAD: 'Boston city' }, rings: square }],
      keep: townIds(index),
    })
    assert.deepEqual(Object.keys(files['25-towns.json']), ['2502507000'])
  })
})
