import { ref } from 'vue'
import type { Card, Flow } from '@/api/peopleFlows'
import type { TrelloTaskLink } from '@/trelloTaskStatus'

export type MinistryAssignment = {
  id: number
  title: string
  ministryId: number
  ministry: string
  column: string
  due: string | null
  trello?: TrelloTaskLink | null
}
export type Summary = { flows: Flow[]; flowTasks: Card[]; ministryTasks: MinistryAssignment[] }
export const taskCount = ref<number>()
export const dueGroups = ['Overdue', 'Due today', 'Upcoming', 'No due date'] as const
export function dueGroup(due: string | null | undefined, today: string) {
  if (!due) return 'No due date'
  if (due === today) return 'Due today'
  return due < today ? 'Overdue' : 'Upcoming'
}
