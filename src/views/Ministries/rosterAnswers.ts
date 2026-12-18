import type { RosterAnswer } from '@/api/rosters'

export const options = [
  { value: 'accepted', action: 'Accept', label: 'Accepted', tone: 'bg-emerald-50 text-emerald-800' },
  { value: 'tentative', action: 'Tentatively accept', label: 'Tentative', tone: 'bg-amber-50 text-amber-900' },
  { value: 'declined', action: 'Decline', label: 'Declined', tone: 'bg-rose-50 text-rose-800' },
] as const

export const answerLabel = (response?: string | null) =>
  options.find(o => o.value === response)?.label ?? (response === 'withdrawn' ? 'Withdrawn' : 'Awaiting reply')

export const answerTone = (response?: string | null) =>
  options.find(o => o.value === response)?.tone ?? 'bg-sky-50 text-sky-800'

export function isAnswer(value?: string): value is RosterAnswer {
  return options.some(o => o.value === value)
}

export function displayDate(value: string, weekday = false) {
  return new Date(value + 'T12:00:00').toLocaleDateString('en-ZA', {
    day: 'numeric', month: 'short', year: 'numeric', weekday: weekday ? 'long' : undefined,
  })
}
