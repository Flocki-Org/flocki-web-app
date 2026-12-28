import { language, tr } from '@/i18n'
import dayjs from 'dayjs'
import type { Occurrence } from '@/api/events'

export function agenda(rows: Occurrence[], now = dayjs()) {
  return rows.filter(row => {
    if (row.status === 'cancelled') return false
    const end = row.endTime && !row.allDay ? dayjs(row.date + 'T' + row.endTime) : dayjs(row.date).endOf('day')
    return end.isAfter(now)
  }).sort((a,b) => (a.date + (a.startTime || '')).localeCompare(b.date + (b.startTime || '')))
}

export function celebrations(rows: Record<string, any>[], field: string, today = dayjs()) {
  const start = today.startOf('day')
  return rows.map(person => {
    const monthDay = String(person[field] ?? '').slice(5,10)
    const next = Array.from({ length: 31 }, (_, i) => start.add(i, 'day')).find(d => d.format('MM-DD') === monthDay)
    const days = next?.diff(start, 'day') ?? Infinity
    return { person, days, label: days === 0 ? tr('Today') : days === 1 ? tr('Tomorrow') :
      next ? tr('In {days} days · {date}', { days, date: next.locale(language.value).format('D MMM') }) : '' }
  }).sort((a,b) => a.days - b.days)
}

export function reorder<T>(all: T[], allowed: T[], from: number, to: number) {
  if (!allowed[from] || !allowed[to]) return all
  const sorted = [...allowed]
  sorted.splice(to, 0, ...sorted.splice(from, 1))
  let i = 0
  return all.map(item => allowed.includes(item) ? sorted[i++] : item)
}
