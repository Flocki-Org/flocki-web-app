import { axios } from '@/axios'
import type { RosteredPreacher } from './events'

export interface SermonSeries {
  id: number
  name: string
  bibleBook?: string | null
  description?: string | null
}
export interface SermonService {
  date: string
  originalDate: string
  seriesId: number
  title: string
  startTime?: string | null
  cancelled: boolean
}
export interface SermonServiceOption extends SermonService { rosteredPreacher?: RosteredPreacher | null }
export interface SermonDraft {
  title: string
  passage?: string | null
  preacherId?: number | null
  preacherName?: string | null
  seriesId?: number | null
  serviceNotes?: string | null
  summary?: string | null
  youtubeUrl?: string | null
  revision?: number
}
export interface Sermon extends SermonDraft {
  id: number
  seriesName?: string | null
  hasImage: boolean
  shareReady: boolean
  canEdit: boolean
  canViewPrivate: boolean
  canEditPrivate: boolean
  canManageLink: boolean
  service?: SermonService | null
  rosteredPreacher?: RosteredPreacher | null
  revision: number
}
export interface SermonNotes {
  outline?: string | null
  manuscript?: string | null
}
interface SermonPage { items: Sermon[]; total: number; page: number }

export const sermonsApi = {
  list: (q: string, seriesId: number | null, missingRecording: boolean, page: number, signal: AbortSignal) =>
    axios.get<SermonPage>('/sermons', { params: { q, series_id: seriesId, missing_recording: missingRecording, page }, signal }).then(r => r.data),
  get: (id: number, signal?: AbortSignal) => axios.get<Sermon>(`/sermons/${id}`, { signal }).then(r => r.data),
  serviceOptions: (day: string, signal: AbortSignal) =>
    axios.get<SermonServiceOption[]>('/sermons/service-options', { params: { day }, signal }).then(r => r.data),
  save: (id: number | null, data: SermonDraft & { service?: { seriesId: number; originalDate: string } }) => (id
    ? axios.put<Sermon>(`/sermons/${id}`, data) : axios.post<Sermon>('/sermons', data)).then(r => r.data),
  series: () => axios.get<SermonSeries[]>('/sermons/series').then(r => r.data),
  saveSeries: (id: number | null, payload: Omit<SermonSeries, 'id'>) => (id
    ? axios.put<SermonSeries>(`/sermons/series/${id}`, payload) : axios.post<SermonSeries>('/sermons/series', payload)).then(r => r.data),
  link: (id: number, seriesId: number, originalDate: string) =>
    axios.put<Sermon>(`/sermons/${id}/service`, { seriesId, originalDate }).then(r => r.data),
  unlink: (id: number) => axios.delete<Sermon>(`/sermons/${id}/service`).then(r => r.data),
  notes: (id: number, signal?: AbortSignal) => axios.get<SermonNotes>(`/sermons/${id}/private-notes`, { signal }).then(r => r.data),
  saveNotes: (id: number, data: SermonNotes) => axios.put<SermonNotes>(`/sermons/${id}/private-notes`, data).then(r => r.data),
  image: (id: number, signal?: AbortSignal) => axios.get<Blob>(`/sermons/${id}/image`, { responseType: 'blob', signal }).then(r => r.data),
  saveImage: (id: number, file: File) => {
    const data = new FormData()
    data.append('file', file)
    return axios.put<Sermon>(`/sermons/${id}/image`, data).then(r => r.data)
  },
  removeImage: (id: number) => axios.delete<Sermon>(`/sermons/${id}/image`).then(r => r.data),
  sharingDefaults: () => axios.get<{ churchName?: string }>('/sermons/sharing-settings').then(r => r.data),
  shareStatus: (id: number, ready: boolean) => axios.put<Sermon>(`/sermons/${id}/share-status`, { ready }).then(r => r.data),
}
export function sermonError(error: unknown, fallback: string) {
  const detail = (error as { response?: { data?: { detail?: unknown } } }).response?.data?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail) && typeof detail[0]?.msg === 'string') return detail[0].msg.replace(/^Value error, /, '')
  return fallback
}
