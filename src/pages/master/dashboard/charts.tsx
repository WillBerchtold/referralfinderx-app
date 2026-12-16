import { useId, useRef } from 'react'
import { chartWidth, useElementWidth } from '../../../lib/useElementWidth'
import { niceStep, shortDate, type BarTone, type Backlog } from './compute'
import { BAR_FILL, BAR_ROW, BAR_TRACK, BAR_V, LEGEND, LEGEND_ITEM, LEGEND_SWATCH } from './styles'

/** One labelled bar: the label, the track, the figure. */
export function BarRow({ label, share, value, tone }: { label: string; share: number; value: string; tone: BarTone }) {
  const w = `${Math.max(0, Math.min(100, share * 100)).toFixed(1)}%`
  return (
    <div className={BAR_ROW}>
      <span className="min-w-0 text-balance">{label}</span>
      <span className={BAR_TRACK} aria-hidden="true">
        <i className={`block h-full rounded-[inherit] ${BAR_FILL[tone]}`} style={{ width: w }} />
      </span>
      <span className={BAR_V}>{value}</span>
    </div>
  )
}

/* The area chart: a 640 by 220 box, 40 on the left for the figures, 12 on
   the right, 12 above and 26 below for the dates; three bands. */
const W = 640
const H = 220
const L = 40
const R = 12
const T = 12
const B = 26
const TICKS = 3
/** On a phone the drawing is in real pixels (1 unit = 1 px): never shorter than this. */
const NARROW_MIN_H = 168

/**
 * The review backlog (mock-up: "Changes waiting for review and reviewed per
 * day"): waiting as the accent line over its fade, reviewed as a dashed line
 * in the muted ink (never a tag colour), 2 wide; the legend under it. Drawn to scale from zero.
 */
export function BacklogChart({ data }: { data: Backlog }) {
  const boxRef = useRef<HTMLDivElement>(null)
  // On a phone the viewBox is the container's own pixel width, so the figures
  // and dates (11) are 11 px on screen, not 11 scaled down with the picture.
  const Wv = chartWidth(useElementWidth(boxRef), W)
  const Hv = Wv < W ? Math.max(NARROW_MIN_H, Math.round((Wv * H) / W)) : H
  const raw = useId()
  const fillId = `bl${raw.replace(/[^a-zA-Z0-9]/g, '')}`
  const n = data.days.length
  const top = Math.max(0, ...data.waiting, ...data.reviewed)
  const step = niceStep(top / TICKS)
  const max = step * TICKS
  const x = (i: number) => (n <= 1 ? L : L + (i / (n - 1)) * (Wv - L - R))
  const y = (v: number) => Hv - B - (v / max) * (Hv - B - T)
  const path = (vals: readonly number[]) => vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ')
  const labels = n <= 1 ? [0] : [0, Math.round((n - 1) / 2), n - 1]
  const last = n - 1
  const waitNow = data.waiting[last] ?? 0
  const reviewedTotal = data.reviewed.reduce((a, b) => a + b, 0)
  const summary =
    `Changes waiting for review and reviewed per day, ${shortDate(data.days[0])} to ${shortDate(data.days[last])}. ` +
    `${waitNow} waiting now; ${reviewedTotal} reviewed over the period.`
  return (
    <div className="mt-3.5" ref={boxRef}>
      <svg viewBox={`0 0 ${Wv} ${Hv}`} className="block h-auto w-full overflow-visible" role="img" aria-label={summary}>
        {Array.from({ length: TICKS + 1 }, (_, i) => {
          const v = step * i
          return (
            <g key={v}>
              <line x1={L} x2={Wv - R} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth={1} />
              <text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize={11} fontFamily="var(--font)" className="num" fill="var(--muted)">
                {v.toLocaleString('en-US')}
              </text>
            </g>
          )
        })}
        {labels.map((i) => (
          <text
            key={i} x={x(i)} y={Hv - 6} fontSize={11} fontFamily="var(--font)" className="num" fill="var(--muted)"
            textAnchor={i === 0 ? 'start' : i === last ? 'end' : 'middle'}
          >
            {shortDate(data.days[i])}
          </text>
        ))}
        <defs>
          <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--accent)" stopOpacity=".3" />
            <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${path(data.waiting)} L${Wv - R} ${Hv - B} L${L} ${Hv - B} Z`} fill={`url(#${fillId})`} />
        <path d={path(data.waiting)} fill="none" stroke="var(--accent)" strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(last)} cy={y(waitNow)} r={4} fill="var(--accent)" stroke="var(--bg)" strokeWidth={2} />
        <path d={path(data.reviewed)} fill="none" stroke="var(--muted)" strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(last)} cy={y(data.reviewed[last] ?? 0)} r={4} fill="var(--muted)" stroke="var(--bg)" strokeWidth={2} />
      </svg>
      <div className={LEGEND}>
        <span className={LEGEND_ITEM}><i className={`${LEGEND_SWATCH} bg-[var(--accent)]`} />Waiting for review</span>
        <span className={LEGEND_ITEM}>
          <i className={`${LEGEND_SWATCH} bg-[repeating-linear-gradient(90deg,var(--muted)_0_0.25rem,transparent_0.25rem_0.4375rem)]`} />
          Reviewed that day
        </span>
      </div>
    </div>
  )
}
