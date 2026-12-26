export type Column = { id: number; name: string; position: number; marksCompleted: boolean }
import type { TrelloTaskLink } from '@/trelloTaskStatus'

export type Card = {
  id: number
  columnId: number
  title: string
  description: string
  assigneePersonId: number | null
  assigneeName: string | null
  dueOn: string | null
  position: number
  version: number
  trello?: TrelloTaskLink | null
}
export type Person = { id: number; name: string }
export type TaskComment = { id: number; author: string; body: string; at: string }
export type Board = {
  ministryId: number
  name: string
  canManage: boolean
  canMove: boolean
  columns: Column[]
  cards: Card[]
  people: Person[]
}

export function messageOf(err: unknown, fallback: string) {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  return typeof detail === 'string' ? detail : fallback
}

export function showDialog(dialog: HTMLDialogElement) {
  if (dialog.showModal) dialog.showModal()
  else dialog.setAttribute('open', '')
}

export function closeDialog(dialog?: HTMLDialogElement) {
  if (dialog?.close) dialog.close()
  else dialog?.dispatchEvent(new Event('close'))
}
