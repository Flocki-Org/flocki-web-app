import type { PlanItem } from '@/api/events'

const LEADER_ITEM_TYPES = new Set(['reading', 'prayer', 'notices', 'communion', 'offering'])
const LEADER_ITEM_TITLES = new Set(['call to worship'])

function normalisedTitle(title?: string | null) {
  return (title ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
}

export function defaultsToServiceLeader(item: Pick<PlanItem, 'itemType' | 'title'>) {
  if (item.itemType === 'corporate_reading') return false
  if (LEADER_ITEM_TYPES.has(item.itemType)) return true
  return LEADER_ITEM_TITLES.has(normalisedTitle(item.title))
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
