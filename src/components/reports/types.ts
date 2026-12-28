import { formatLocale, tr } from '@/i18n'
export type Scalar = string | number | boolean
export type Condition = { field: string; op: string; value: Scalar | Scalar[] | null }
export type RelatedCondition = { relation:string; quantifier:'exists'|'none'; where:Group }
export type FilterNode = Condition | Group | RelatedCondition
export type Group = { logic: 'all' | 'any'; children: FilterNode[] }
export type AttendanceScope = {series_id:number;days:number;min_meetings:number;consecutive:number}
export type Report = { group_by?:string|null; attendance?: AttendanceScope|null; schema_version: 1; dataset: string; filters: Group; columns: string[]; sort: {field: string; direction: 'asc'|'desc'}[] }
export type Field = { key: string; label: string; type: 'text'|'number'|'boolean'|'date'|'datetime'|'multi'; operators: string[]; choices?: {value:Scalar;label:string}[]|null }
export type RelatedScope = { key:string;label:string;fields:Field[] }
export type Dataset = { key: string; label: string; grain: string; defaults: string[]; fields: Field[]; relations?:RelatedScope[] }
export type Template = {key: string; title: string; description: string; definition: Report}
export type Saved = {id: number; title: string; description: string; definition: Report|null; available: boolean; revision: number; favourite: boolean; updated_at: string}
export type Catalogue = { attendance_series?: {id:number;label:string}[]; datasets: Dataset[]; templates: Template[]; can_create: boolean; can_export: boolean }
export type AttendanceTrendPoint = {key:string;date:string;coverage:string;room_count:number|null;known_minimum:number|null}
export type Result = {run_token?:string;trend?:AttendanceTrendPoint[]|null;summary?: {field:Field;groups:{value:Scalar|null;count:number}[];truncated:boolean}|null;dataset: string; grain: string; as_of: string; columns: Field[]; rows: {key: number|string; cells: Record<string, Scalar|Scalar[]|null>; link: string|null}[]; next_offset: number|null; warnings: string[]}
export const operators: Record<string,string> = {eq:'is',ne:'is not',contains:'contains',starts_with:'starts with',gt:'greater than / after',gte:'at least / on or after',lt:'less than / before',lte:'at most / on or before',in:'is one of',any_of:'includes any of',all_of:'includes all of',none_of:'includes none of',is_set:'is set',not_set:'is not set'}
export const isGroup = (item: FilterNode): item is Group => 'children' in item
export const isRelation = (item: FilterNode): item is RelatedCondition => 'relation' in item
export const duplicate = <T>(value: T): T => JSON.parse(JSON.stringify(value))
export function format(value: Scalar|Scalar[]|null|undefined, field: Field): string {
  if (value == null) return tr('Not recorded')
  if (Array.isArray(value)) return value.map(item=>format(item,field)).join(', ') || tr('None')
  const choice=field.choices?.find(item=>item.value===value)
  if(choice)return choice.label
  if (typeof value === 'boolean') return value ? tr('Yes') : tr('No')
  if (typeof value === 'number') return new Intl.NumberFormat(formatLocale.value,{maximumFractionDigits:1}).format(value)
  if (field.type === 'datetime') return new Date(value).toLocaleString(formatLocale.value)
  return value
}
