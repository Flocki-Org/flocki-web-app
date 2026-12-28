import { formatLocale, tr } from '@/i18n'
import type { RosterAnswer } from '@/api/rosters'

export const options = [
  { value: 'accepted', get action() { return tr('Accept') }, get label() { return tr('Accepted') }, tone: 'bg-emerald-50 text-emerald-800' },
  { value: 'tentative', get action() { return tr('Tentatively accept') }, get label() { return tr('Tentative') }, tone: 'bg-amber-50 text-amber-900' },
  { value: 'declined', get action() { return tr('Decline') }, get label() { return tr('Declined') }, tone: 'bg-rose-50 text-rose-800' },
] as const

export const answerLabel = (response?: string | null) =>
  options.find(o => o.value === response)?.label ?? (response === 'withdrawn' ? tr('Withdrawn') : tr('Awaiting reply'))

export const answerTone = (response?: string | null) =>
  options.find(o => o.value === response)?.tone ?? 'bg-amber-50 text-amber-900'

export function confirmationSummary(confirmed: number, needed: number, optional = 0) {
  if (!optional) return tr('{confirmed} of {needed} confirmed', { confirmed, needed })
  if (optional === needed) return tr('Rostered · Reply optional')
  return tr('{confirmed} of {needed} confirmed · {optional} optional', { confirmed, needed: needed - optional, optional })
}

export function isAnswer(value?: string): value is RosterAnswer {
  return options.some(o => o.value === value)
}

export function displayDate(value: string, weekday = false) {
  return new Date(value + 'T12:00:00').toLocaleDateString(formatLocale.value, {
    day: 'numeric', month: 'short', year: 'numeric', weekday: weekday ? 'long' : undefined,
  })
}
