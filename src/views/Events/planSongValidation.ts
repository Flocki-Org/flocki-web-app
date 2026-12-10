import type { PlanItem } from '@/api/events'

export function songNeedsTitle(item: PlanItem) {
  return item.itemType === 'song' && !item.songId && !item.title?.trim()
}

export function missingSongNumbers(items: readonly PlanItem[]) {
  return items.flatMap((item, index) => songNeedsTitle(item) ? [index + 1] : [])
}
