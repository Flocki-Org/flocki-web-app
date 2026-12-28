import { tr } from '@/i18n'
import type { Template } from './types'

// Group by the question the template answers, not the dataset it queries.
// Explicit cross-dataset templates take precedence over the dataset fallback.
const categories = ['Pastoral care', 'Attendance', 'Ministry tasks', 'People & groups', 'Other reports'] as const
type Category = typeof categories[number]

const purposeOverrides: Record<string, Category> = {
  'first-time-visitors': 'Pastoral care',
  'combined-follow-up': 'Pastoral care',
  'people-waiting': 'Pastoral care',
}
const datasetCategories: Record<string, Category> = {
  flows: 'Pastoral care',
  visitors: 'Pastoral care',
  attendance: 'Attendance',
  meetings: 'Attendance',
  tasks: 'Ministry tasks',
  people: 'People & groups',
}

export function groupTemplates(templates: Template[], search: string) {
  const query = search.trim().toLocaleLowerCase()
  return categories.map(label => ({
    label: tr(label),
    templates: templates.filter(template => {
      const category = purposeOverrides[template.key] ?? datasetCategories[template.definition.dataset] ?? 'Other reports'
      return category === label && [template.title, template.description, tr(label)]
        .some(value => value.toLocaleLowerCase().includes(query))
    }),
  })).filter(group => group.templates.length > 0)
}

export const reportTypeHelp: Record<string, string> = {
  people: 'Find individual people using their profile and related information available to you.',
  flows: 'Find individual People Flow enrolments, including overdue follow-ups and people waiting at a step.',
  tasks: 'Find individual ministry tasks by status, assignee, due date or time in progress.',
  attendance: 'Find people based on their attendance at a selected recurring event.',
  meetings: 'Compare attendance totals across individual meetings of a selected event.',
  visitors: 'Find verified first-time visitors who may need follow-up.',
}
