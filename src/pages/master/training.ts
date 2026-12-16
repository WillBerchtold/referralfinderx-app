import { historyDate } from '../../lib/history'
import type { TourPerson } from '../../lib/types'

/** "In progress at Searching", "Paused at Saved searches · 13 Oct 2026", "Finished 12 Oct 2026". */
export function tourStateWords(p: Pick<TourPerson, 'state' | 'chapter' | 'at'>): string {
  switch (p.state) {
    case 'finished':
      return p.at ? `Finished ${historyDate(p.at)}` : 'Finished'
    case 'paused':
      return `Paused${p.chapter ? ` at ${p.chapter.title}` : ''}${p.at ? ` · ${historyDate(p.at)}` : ''}`
    case 'in_progress':
      return `In progress${p.chapter ? ` at ${p.chapter.title}` : ''}`
    case 'skipped':
      return 'Skipped'
    default:
      return 'Not started'
  }
}

