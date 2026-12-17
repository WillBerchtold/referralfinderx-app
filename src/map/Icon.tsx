const marks = {
  search: 'M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0',
  tune: 'M3 7h4m5 0h9M3 17h10m5 0h3M12 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  plus: 'M5 12h14M12 5v14', minus: 'M5 12h14', x: 'M6 6l12 12M6 18 18 6',
  layers: 'm2 8 10-5 10 5-10 5ZM2 12l10 5 10-5M2 16l10 5 10-5',
  fit: 'M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5',
  origin: 'M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v3m0 16v3M1 12h3m16 0h3',
  down: 'M6 9l6 6 6-6', left: 'M15 6l-6 6 6 6', right: 'M9 6l6 6-6 6', back: 'M10 5l-7 7 7 7M3 12h18', check: 'M4 12l5 5L20 6',
  copy: 'M9 9h12v12H9zM5 15H3V3h12v2', list: 'M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1',
  map: 'm3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3ZM9 3v15M15 6v15',
  group: 'M3 20V7h11v13M8 7V3h13v17H2M7 11h3m-3 4h3m7-7h1m-1 4h1',
  sort: 'M7 20V4L3 8m4-4 4 4m6-4v16l-4-4m4 4 4-4',
  phone: 'M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 6.5 6.5l1.5-2 4 1.5V19a1.5 1.5 0 0 1-1.5 1.5A16 16 0 0 1 3.5 5.5 1.5 1.5 0 0 1 5 4Z',
  heart: 'M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z',
  pin: 'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11ZM14.5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  shield: 'M12 3 4.5 6v5.5c0 4.6 3.2 8 7.5 9.5 4.3-1.5 7.5-4.9 7.5-9.5V6Z',
  person: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4.5 20.5c.9-3.6 3.9-5.5 7.5-5.5s6.6 1.9 7.5 5.5',
  moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  expand: 'M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7', shrink: 'M20 10h-6V4M4 14h6v6M14 10l7-7M10 14l-7 7'
}

export type IconName = keyof typeof marks

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85"
    strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={marks[name]} /></svg>
}
