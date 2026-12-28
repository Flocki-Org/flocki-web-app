import { language, tr } from '@/i18n'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'

dayjs.extend(relativeTime)

type DateInput = string | number | Date

export function humanize(date: DateInput) {
  return dayjs(date).locale(language.value).fromNow(true)
}

export function shortDateTime(date: DateInput) {
  return dayjs(date).locale(language.value).format("D MMM 'YY, hh:mma")
}

export function fullDateTime(date: DateInput) {
  return dayjs(date).locale(language.value).format('D MMMM YYYY, hh:mma')
}

export function humanDate(date: DateInput) {
  return dayjs(date).locale(language.value).format('D MMMM YYYY')
}

export function durationInYearsOrMonths(date: DateInput) {
  const then = dayjs(date)
  const months = dayjs().diff(then, 'month')
  const years = dayjs().diff(then, 'year')

  if (months < 12) {
    return tr(months === 1 ? '{n} month' : '{n} months', { n: months })
  }

  return tr(years === 1 ? '{n} year' : '{n} years', { n: years })
}

export const filters = {
  humanize,
  shortDateTime,
  fullDateTime,
  humanDate,
  durationInYearsOrMonths,
}

export type DateFilters = typeof filters
