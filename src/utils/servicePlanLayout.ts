import type { PlanItem } from '@/api/events'
import { planItemLabel } from './events'

export const scheduledMinutes = (item: PlanItem) => item.duringItemKey ? 0 : Number(item.durationMinutes) || 0

export function durationBefore(rows: PlanItem[], index: number) {
  const key = rows[index]?.duringItemKey
  const anchor = key ? rows.findIndex(item => item.timingKey === key) : -1
  return rows.slice(0, anchor === -1 ? index : anchor).reduce((sum, item) => sum + scheduledMinutes(item), 0)
}

export function sectionStarts(rows: PlanItem[], index: number) {
  return Boolean(rows[index]?.sectionId && rows[index - 1]?.sectionId !== rows[index]?.sectionId)
}

export function timingLabel(rows: PlanItem[], item: PlanItem) {
  if (!item.duringItemKey) return ''
  const parent = rows.find(row => row.timingKey === item.duringItemKey)
  return parent ? 'During ' + (parent.title?.trim() || planItemLabel(parent.itemType).toLowerCase()) : ''
}

export function blockEnd(rows: PlanItem[], index: number) {
  const key = rows[index]?.timingKey
  if (!key) return index
  while (rows[index + 1]?.duringItemKey === key) index++
  return index
}

export function movePlanBlock<T extends PlanItem>(rows: T[], source: number, target: number): T[] {
  if (!rows[source] || !rows[target] || rows[source].duringItemKey) return rows
  const stop = blockEnd(rows, source)
  const targetKey = rows[target].duringItemKey
  const destination = targetKey ? rows.findIndex(row => row.timingKey === targetKey) : target
  if (destination < 0 || (destination >= source && destination <= stop)) return rows
  const next = [...rows]
  const moving = next.splice(source, stop - source + 1)
  const adjacent = rows[destination]
  const after = source < destination
  const relative = next.indexOf(adjacent)
  const insertion = after ? blockEnd(next, relative) + 1 : relative
  next.splice(insertion, 0, ...moving.map(item => ({
    ...item, sectionId: adjacent.sectionId ?? null, sectionTitle: adjacent.sectionTitle ?? null,
  })))
  return next
}
