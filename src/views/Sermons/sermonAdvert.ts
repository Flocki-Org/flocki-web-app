import { language, tr } from '@/i18n'
import dayjs from 'dayjs'
import { formatTime } from '@/utils/events'
import type { Sermon } from '@/api/sermons'

export function serviceWhen(sermon: Sermon) {
  const service = sermon.service
  if (!service || service.cancelled) return ''
  return [dayjs(service.date).locale(language.value).format('dddd D MMMM YYYY'), formatTime(service.startTime)].filter(Boolean).join(' · ')
}

export function httpsUrl(value: string) {
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''
  } catch { return '' }
}

export function inviteCaption(sermon: Sermon, church: string, publicServiceLink: string) {
  return [
    church ? `Join us at ${church}` : 'Join us for this sermon',
    sermon.title?.trim(), sermon.passage?.trim(),
    sermon.preacherName && `Preacher: ${sermon.preacherName}`,
    serviceWhen(sermon), httpsUrl(publicServiceLink),
  ].filter(Boolean).join('\n')
}

function lines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const rows: string[] = []
  let row = ''
  for (const word of text.trim().split(/\s+/)) {
    const candidate = row ? `${row} ${word}` : word
    if (row && ctx.measureText(candidate).width > maxWidth) { rows.push(row); row = word }
    else row = candidate
  }
  if (row) rows.push(row)
  return rows
}

function place(ctx: CanvasRenderingContext2D, text: string, y: number, options: { size: number; minSize?: number; maxRows?: number; colour: string; weight?: number }) {
  let size = options.size
  const maxRows = options.maxRows ?? 1
  let rows: string[]
  do {
    ctx.font = `${options.weight ?? 600} ${size}px system-ui, sans-serif`
    rows = lines(ctx, text, 920)
    if (rows.length <= maxRows && rows.every(row => ctx.measureText(row).width <= 920)) break
    size -= 2
  } while (size >= (options.minSize ?? 24))
  rows.slice(0, maxRows).forEach((row, index) => {
    if (index === maxRows - 1 && rows.length > maxRows) row += '…'
    ctx.fillStyle = options.colour
    ctx.fillText(row, 80, y + index * (size * 1.15), 920)
  })
  return y + Math.min(maxRows, rows.length) * size * 1.15
}

export async function sermonAdvert(sermon: Sermon, church: string, imageUrl: string) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1080
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error(tr('Image export is not available here.'))
  const background = ctx.createLinearGradient(0, 0, 1080, 1080)
  background.addColorStop(0, '#25355f')
  background.addColorStop(1, '#101932')
  ctx.fillStyle = background
  ctx.fillRect(0, 0, 1080, 1080)
  if (imageUrl) {
    const image = new Image()
    image.src = imageUrl
    await image.decode()
    const scale = Math.max(1080 / image.width, 500 / image.height)
    const w = scale * image.width, h = scale * image.height
    ctx.save()
    ctx.beginPath(); ctx.rect(0, 0, 1080, 500); ctx.clip()
    ctx.drawImage(image, (1080 - w) / 2, (500 - h) / 2, w, h)
    ctx.restore()
    const shadow = ctx.createLinearGradient(0, 0, 0, 500)
    shadow.addColorStop(0, '#10193266'); shadow.addColorStop(1, '#182342')
    ctx.fillStyle = shadow; ctx.fillRect(0, 0, 1080, 500)
  }
  ctx.textBaseline = 'top'
  ctx.fillStyle = '#e9b866'; ctx.fillRect(80, 92, 56, 5)
  place(ctx, church || 'Sunday service', 114, { size: 33, colour: '#fff5dd' })
  const header = imageUrl ? 455 : 315
  const next = place(ctx, sermon.title?.trim() || 'Sermon', header, { size: 77, minSize: 36, maxRows: 4, weight: 750, colour: '#ffffff' })
  if (sermon.passage) place(ctx, sermon.passage, Math.min(next + 25, 820), { size: 40, maxRows: 2, colour: '#ffd798' })
  if (sermon.preacherName) place(ctx, sermon.preacherName, 905, { size: 32, colour: '#f3f4fc' })
  const when = serviceWhen(sermon)
  if (when) place(ctx, when, 963, { size: 32, colour: '#f3f4fc' })
  return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error(tr('Could not create image.'))), 'image/png'))
}
