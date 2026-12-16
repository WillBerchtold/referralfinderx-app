/* The search screen's glyphs, drawn with the design's `.ico` stroke. The app sprite does not
   carry these shapes; the sign-in screens keep their own set the same way
   (auth/AuthShell.tsx). Decorative: every use sits beside words. */
const GLYPHS = {
  group: (
    <>
      <path d="M3 21h18" />
      <path d="M5 21V10l7-5 7 5v11" />
      <path d="M9.5 21v-5h5v5" />
      <path d="M9.5 11.5h5" />
    </>
  ),
  practice: <path d="M3 12.5h4l2.5-6.5 4 13 2.5-6.5H21" />,
  /* An office: a door on its threshold (the group is the whole building,
     the practice its pulse line), so the three levels never share a mark. */
  office: (
    <>
      <path d="M3.5 21h17" />
      <path d="M6.5 21V4.5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1V21" />
      <path d="M14.5 12.5h.01" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s-6.5-5.8-6.5-11a6.5 6.5 0 0 1 13 0c0 5.2-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.3" />
    </>
  ),
  person: (
    <>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M4.5 20.5c1.3-3.6 4.1-5.5 7.5-5.5s6.2 1.9 7.5 5.5" />
    </>
  ),
  phone: <path d="M6.6 3.5h2.6l1.6 4.4-2.1 1.3a11 11 0 0 0 6.1 6.1l1.3-2.1 4.4 1.6v2.6a2 2 0 0 1-2.1 2A16 16 0 0 1 4.6 5.6a2 2 0 0 1 2-2.1z" />,
  fax: (
    <>
      <path d="M7 9V3.5h8l2 2V9" />
      <rect x="3.5" y="9" width="17" height="8.5" rx="2" />
      <path d="M7 14.5h10v6H7z" />
      <path d="M16.5 12h.01" />
    </>
  ),
  copy: (
    <>
      <rect x="4" y="7" width="11" height="13" rx="2" />
      <path d="M9 7V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-4" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  chev: <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />,
  ext: (
    <>
      <path d="M14 4.5h5.5V10" />
      <path d="M19.5 4.5 11 13" />
      <path d="M18 14v4.5a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1H10" />
    </>
  ),
  history: (
    <>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" />
      <path d="M3.5 4v4h4" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  swap: (
    <>
      <path d="M4.5 8h13l-3.5-3.5" />
      <path d="M19.5 16h-13l3.5 3.5" />
    </>
  ),
  flag: (
    <>
      <path d="M5.5 21V4.5" />
      <path d="M5.5 5h11l-2 4 2 4h-11" />
    </>
  ),
  panel: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M14 4.5v15" />
      <path d="M16.5 9h1.5M16.5 12h1.5" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.2 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.2-3.6-8.5s1.2-6.2 3.6-8.5z" />
    </>
  ),
} as const

export type DirGlyphName = keyof typeof GLYPHS

export default function DirGlyph({ name, className = '' }: { name: DirGlyphName; className?: string }) {
  return (
    <svg className={`ico ${className}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {GLYPHS[name]}
    </svg>
  )
}
