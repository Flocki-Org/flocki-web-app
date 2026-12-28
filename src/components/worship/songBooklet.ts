import { tr } from '@/i18n'
import { isAxiosError } from 'axios'
import { axios } from '@/axios'
import type { SheetType } from './songSheets'

export type BookletRequest = { seriesId: number | string; date: string } | { songIds: number[] }

export class MissingBookletSheets extends Error {
  constructor(public missing: string[], public available: number) {
    super('Some songs have no matching sheet.')
  }
}

export async function requestBooklet(
  request: BookletRequest, type: SheetType, title: string, allowPartial: boolean, signal: AbortSignal,
): Promise<Blob> {
  try {
    if ('seriesId' in request) {
      const { data } = await axios.get<Blob>(`/events/occurrences/${request.seriesId}/${encodeURIComponent(request.date)}/booklets/${type}`, {
        params: { allow_partial: allowPartial }, responseType: 'blob', signal,
      })
      return data
    }
    const { data } = await axios.post<Blob>('/song-booklets', {
      title, songIds: request.songIds, type, allowPartial,
    }, { responseType: 'blob', signal })
    return data
  } catch (error) {
    if (!isAxiosError(error) || signal.aborted) throw error
    const data = error.response?.data
    if (data instanceof Blob) {
      let detail: unknown
      try { detail = JSON.parse(await data.text()).detail } catch { /* a proxy can return non-JSON */ }
      if (typeof detail === 'string') throw new Error(detail)
      if (detail && typeof detail === 'object' && 'missing' in detail && Array.isArray(detail.missing)) {
        throw new MissingBookletSheets(detail.missing.map(String), Number('available' in detail ? detail.available : 0))
      }
    }
    throw new Error(tr('Couldn\'t generate the booklet. Try again.'))
  }
}
