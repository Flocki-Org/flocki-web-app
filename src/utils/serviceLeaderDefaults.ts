import type { PlanItem } from '@/api/events'

const LEADER_ITEM_TYPES = new Set(['reading', 'call_to_worship_reading', 'prayer', 'notices', 'communion', 'offering'])

export function defaultsToServiceLeader(item: Pick<PlanItem, 'itemType'>) {
  if (item.itemType === 'corporate_reading') return false
  return LEADER_ITEM_TYPES.has(item.itemType)
}

export function itemUnassigned(item: Pick<PlanItem, 'personId' | 'personName' | 'assignedGroupId'>) {
  return !item.personId && !(item.personName ?? '').trim() && !item.assignedGroupId
}

export function skipServiceLeaderDefault(item: PlanItem) {
  if (defaultsToServiceLeader(item)) item.skipLeaderDefault = true
}

export function applyServiceLeaderDefaults<T extends PlanItem>(
  items: T[],
  leader: { id: number; name: string } | null | undefined,
) {
  if (!leader?.id) return items
  for (const item of items) {
    if (item.skipLeaderDefault) continue
    if (!defaultsToServiceLeader(item) || !itemUnassigned(item)) continue
    item.personId = leader.id
    item.personName = ''
    item.personDisplayName = leader.name
  }
  return items
}
