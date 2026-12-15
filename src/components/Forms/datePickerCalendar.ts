export function parseCalendarDate(value: string | null | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const [year, month, day] = value.split('-').map(Number)
  if (!year || !month || !day) return null
  const date = calendarDate(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null
}

export function calendarDate(year: number, month: number, day: number): Date {
  const result = new Date(0)
  // Local noon avoids most timezone DST boundaries; setFullYear also handles years 1–99.
  result.setHours(12, 0, 0, 0)
  result.setFullYear(year, month, day)
  return result
}

export function calendarIso(date: Date): string {
  return [String(date.getFullYear()).padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')].join('-')
}

export function calendarDays(date: Date): Date[] {
  const start = calendarDate(date.getFullYear(), date.getMonth(), 1)
  const offset = (start.getDay() + 6) % 7
  // Fixed six-week grid keeps navigation in the same place as months change.
  return Array.from({ length: 42 }, (_, index) =>
    calendarDate(start.getFullYear(), start.getMonth(), 1 - offset + index))
}

export function changeCalendarMonth(date: Date, year: number, month: number): Date {
  const lastDay = calendarDate(year, month + 1, 0).getDate()
  return calendarDate(year, month, Math.min(date.getDate(), lastDay))
}
