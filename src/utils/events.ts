import { language, tr } from '@/i18n'
import dayjs, { type Dayjs } from 'dayjs'
import type { Occurrence, PlanItemType, Recurrence, Weekday } from '@/api/events'

export const WEEKDAYS: { code: Weekday; label: string; short: string }[] = [
  { code: 'MO', get label() { return tr('Monday') }, get short() { return tr('Mon') } },
  { code: 'TU', get label() { return tr('Tuesday') }, get short() { return tr('Tue') } },
  { code: 'WE', get label() { return tr('Wednesday') }, get short() { return tr('Wed') } },
  { code: 'TH', get label() { return tr('Thursday') }, get short() { return tr('Thu') } },
  { code: 'FR', get label() { return tr('Friday') }, get short() { return tr('Fri') } },
  { code: 'SA', get label() { return tr('Saturday') }, get short() { return tr('Sat') } },
  { code: 'SU', get label() { return tr('Sunday') }, get short() { return tr('Sun') } },
]

export const POSITIONS: { value: number; label: string }[] = [
  { value: 1, get label() { return tr('1st') } },
  { value: 2, get label() { return tr('2nd') } },
  { value: 3, get label() { return tr('3rd') } },
  { value: 4, get label() { return tr('4th') } },
  { value: 5, get label() { return tr('5th') } },
  { value: -1, get label() { return tr('Last') } },
]

export const PLAN_ITEM_TYPES: { value: PlanItemType; label: string; defaultMinutes: number }[] = [
  { value: 'song', get label() { return tr('Song') }, defaultMinutes: 4 },
  { value: 'reading', get label() { return tr('Reading') }, defaultMinutes: 3 },
  { value: 'call_to_worship_reading', get label() { return tr('Call To Worship Scripture Reading') }, defaultMinutes: 3 },
  { value: 'corporate_reading', get label() { return tr('Corporate Bible Reading') }, defaultMinutes: 3 },
  { value: 'sermon', get label() { return tr('Sermon') }, defaultMinutes: 30 },
  { value: 'prayer', get label() { return tr('Prayer') }, defaultMinutes: 5 },
  { value: 'communion', get label() { return tr('Communion') }, defaultMinutes: 10 },
  { value: 'offering', get label() { return tr('Offering') }, defaultMinutes: 5 },
  { value: 'notices', get label() { return tr('Notices') }, defaultMinutes: 5 },
  { value: 'baptism', get label() { return tr('Baptism / dedication') }, defaultMinutes: 10 },
  { value: 'ministry_slot', get label() { return tr('Ministry slot') }, defaultMinutes: 5 },
  { value: 'testimony', get label() { return tr('Testimony') }, defaultMinutes: 5 },
  { value: 'custom', get label() { return tr('Other item') }, defaultMinutes: 5 },
]

export const planItemLabel = (type: PlanItemType) =>
  PLAN_ITEM_TYPES.find((entry) => entry.value === type)?.label ?? type

export const isoDate = (value: Dayjs | Date | string) => dayjs(value).format('YYYY-MM-DD')

/** Monday-based weekday code of a date. */
export const weekdayCode = (value: Dayjs | string): Weekday => WEEKDAYS[(dayjs(value).day() + 6) % 7].code

export const weekdayLabel = (code: Weekday) => WEEKDAYS.find((day) => day.code === code)?.label ?? code

/** The nth weekday position of a date in its month: 1 to 5, or -1 when it is also the last. */
export function monthPosition(value: Dayjs | string) {
  const day = dayjs(value)
  const nth = Math.ceil(day.date() / 7)
  const isLast = day.add(7, 'day').month() !== day.month()
  return { nth, isLast }
}

export function formatTime(value?: string | null) {
  if (!value) return ''
  const [hours, minutes] = value.split(':').map(Number)
  if (language.value !== 'en') return value.slice(0, 5)
  const suffix = hours >= 12 ? 'pm' : 'am'
  const hour = hours % 12 || 12
  return `${hour}:${String(minutes).padStart(2, '0')}${suffix}`
}

export function timeRange(event: Pick<Occurrence, 'allDay' | 'startTime' | 'endTime'>) {
  if (event.allDay) return tr('All day')
  if (!event.startTime) return ''
  return event.endTime ? `${formatTime(event.startTime)} – ${formatTime(event.endTime)}` : formatTime(event.startTime)
}

export const ordinal = (n: number) => {
  if (language.value === 'de') return n + '.'
  if (language.value === 'es') return n + '.º'
  const tens = n % 100
  if (tens >= 11 && tens <= 13) return `${n}th`
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`
}

const joinWords = (words: string[]) =>
  language.value !== 'en' ? new Intl.ListFormat(language.value).format(words) : words.length <= 1 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`

/** Mirrors the API's schedule label so the editor can preview a rule before it is saved. */
export function describeRecurrence(startDate: string, recurrence: Recurrence | null) {
  if (!recurrence) return tr('Once-off')
  const interval = recurrence.interval || 1
  const start = dayjs(startDate)
  let label: string
  if (recurrence.frequency === 'weekly') {
    const days = recurrence.weekdays.length ? recurrence.weekdays : [weekdayCode(start)]
    const ordered = WEEKDAYS.filter((day) => days.includes(day.code)).map((day) => day.label)
    label = tr(interval === 1 ? 'Weekly on {days}' : 'Every {n} weeks on {days}', { n: interval, days: joinWords(ordered) })
  } else if (recurrence.frequency === 'monthly') {
    const every = tr(interval === 1 ? 'every month' : 'every {n} months', { n: interval })
    if (recurrence.weekdays.length) {
      const positions = [...recurrence.positions]
        .sort((a, b) => (a === -1 ? 99 : a) - (b === -1 ? 99 : b))
        .map((value) => (value === -1 ? tr('last') : ordinal(value)))
      const days = WEEKDAYS.filter((day) => recurrence.weekdays.includes(day.code)).map((day) => day.label)
      const positionText = joinWords(positions)
      label = tr('{positions} {days} of {every}', { positions: positionText.charAt(0).toUpperCase() + positionText.slice(1), days: joinWords(days), every })
    } else {
      label = tr(interval === 1 ? 'Monthly on the {day}' : 'Every {n} months on the {day}', { n: interval, day: language.value === 'es' ? start.date() : ordinal(start.date()) })
    }
  } else {
    label = tr(interval === 1 ? 'Yearly on {date}' : 'Every {n} years on {date}', { n: interval, date: start.locale(language.value).format('D MMMM') })
  }
  if (recurrence.until) label += tr(', until {date}', { date: dayjs(recurrence.until).locale(language.value).format('D MMM YYYY') })
  return label
}

/** The Monday-first weeks that cover a month. */
export function monthGrid(month: Dayjs) {
  const first = month.startOf('month')
  const last = month.endOf('month')
  const weeks: Dayjs[][] = []
  let cursor = first.subtract((first.day() + 6) % 7, 'day')
  while (!cursor.isAfter(last, 'day')) {
    weeks.push(Array.from({ length: 7 }, (_, index) => cursor.add(index, 'day')))
    cursor = cursor.add(7, 'day')
  }
  return weeks
}

export const startOfWeek = (value: Dayjs) => value.subtract((value.day() + 6) % 7, 'day').startOf('day')

export function groupByDate<T extends { date: string }>(items: T[]) {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const list = groups.get(item.date) ?? []
    list.push(item)
    groups.set(item.date, list)
  }
  return groups
}

export function locationLine(location?: Occurrence['location'] | null, venue?: Occurrence['venue']) {
  if (venue) return [venue.name, venue.address].filter(Boolean).join(' · ')
  if (!location) return ''
  const address = location.address
  const addressText = address
    ? [[address.streetNumber, address.street].filter(Boolean).join(' '), address.suburb, address.city]
        .filter(Boolean)
        .join(', ')
    : ''
  const parts = [location.venue, location.useChurchAddress ? addressText || 'Church' : addressText]
  return parts.filter(Boolean).join(' · ')
}

export const typeColour = (colour?: string | null) => colour || '#0284c7'

export const occurrenceRoute = (occurrence: Pick<Occurrence, 'seriesId' | 'originalDate'>) => ({
  name: 'event-occurrence',
  params: { seriesId: occurrence.seriesId, date: occurrence.originalDate },
})

export const planRoute = (occurrence: Pick<Occurrence, 'seriesId' | 'originalDate'>) => ({
  name: 'service-plan',
  params: { seriesId: occurrence.seriesId, date: occurrence.originalDate },
})
