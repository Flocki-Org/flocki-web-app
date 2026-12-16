export type Page = {
  slug: string
  label: string
  enabled: boolean
  showInMenu?: boolean | null
  heading: string
  body: string
  image: number | null
  alt: string
  button: string
  link: string | null
}
export type Listing = {
  source: number
  kind: 'events' | 'services'
  title: string
  details: string
  link: string | null
  image: number | null
}
export type Sermon = {
  source: number
  title: string
  speaker: string
  passage: string
  series: string
  day: string | null
  summary: string
  video: string | null
}
export type Site = {
  name: string
  description: string
  theme: 'Grace' | 'Foundation' | 'Gather'
  layout?: 'single' | 'pages' | null
  heroStyle?: 'panoramic' | 'theme' | null
  primary: string
  accent: string
  font: string
  address: string
  email: string
  phone: string
  lockup?: boolean
  logo: number | null
  social: string[]
  pages: Page[]
}
export type Draft = Site & {
  mode: 'disabled' | 'hosted' | 'external'
  external: string | null
  eventWindowMonths: number
  listings: (Listing & { kind: 'services' })[]
  messages: Sermon[]
}
export type Schedule = { source: number; day: string; time: string }
export type RegularHours = {
  dayLabel: string
  startTime: string | null
  endTime: string | null
}
export type RegularService = RegularHours & Pick<Listing, 'title' | 'details' | 'link'>
export type RegularServiceOption = RegularHours & { source: number }
export type Data = {
  site: Site
  events: Omit<Listing & Schedule, 'source'>[]
  services: Omit<Listing & Schedule, 'source'>[]
  regularServices?: RegularService[]
  sermons: Omit<Sermon, 'source'>[]
}
export type EventPreview = Data['events'][number] & { minimumMonths: number }
export type Editor = {
  publicEvents: EventPreview[]
  draft: Draft
  revision: number
  mode: Draft['mode']
  external: string | null
  images: { id: number; name: string }[]
  schedule: Schedule[]
  regularServices?: RegularServiceOption[]
  events: {
    source: number
    title: string
    recurring: boolean
    start: string
  }[]
  sermons: Sermon[]
  history: { version: number; created: string }[]
}
export function preview(
  site: Draft,
  schedule: Schedule[],
  publicEvents: EventPreview[] = [],
  regularServiceOptions: RegularServiceOption[] = [],
) {
  const active = (slug: string) => site.pages.some((p) => p.enabled && p.slug === slug)
  const entries = schedule.flatMap((s) => {
    const item = site.listings.find((e) => e.source === s.source)
    return item ? [{ ...item, ...s }] : []
  })
  return {
    site,
    regularServices: active('visit')
      ? regularServiceOptions.flatMap(({ source, ...hours }) => {
          const item = site.listings.find((e) => e.source === source)
          return item ? [{ title: item.title, details: item.details, link: item.link, ...hours }] : []
        })
      : [],
    services: active('visit') ? entries.filter((e) => e.kind === 'services').slice(0, 12) : [],
    events: active('events') ? publicEvents.filter((e) => e.minimumMonths <= site.eventWindowMonths) : [],
    sermons: active('sermons')
      ? [...site.messages].sort((a, b) => (b.day || '').localeCompare(a.day || ''))
      : [],
  }
}
export function href(value?: string | null) {
  try {
    const url = new URL(value || '')
    if (/^https?:$/.test(url.protocol)) return url.href
  } catch {
    /* Incomplete URL while typing. */
  }
  return undefined
}
export function youtube(value: string) {
  if (!href(value)) return
  const url = new URL(value)
  const id =
    url.hostname === 'youtu.be'
      ? url.pathname.slice(1)
      : /^(www\.|m\.)?youtube\.com$/.test(url.hostname)
        ? url.searchParams.get('v') || url.pathname.match(/^\/(?:live|embed|shorts)\/([^/]+)/)?.[1]
        : ''
  return id && /^[\w-]{11}$/.test(id) ? 'https://www.youtube-nocookie.com/embed/' + id : undefined
}
export function ink(hex: string) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000' : '#fff'
}

export function visiblePages(data: Data) {
  return data.site.pages.filter((p) => {
    if (!p.enabled) return false
    if (p.heading || p.body || p.image || p.button) return true
    if (p.slug === 'events') return !!data.events.length
    if (p.slug === 'sermons') return !!data.sermons.length
    if (p.slug === 'visit') return !!(data.regularServices?.length || data.site.address)
    if (p.slug === 'contact')
      return !!(data.site.address || data.site.email || data.site.phone || data.site.social.length)
    return p.slug === 'home'
  })
}

export function singlePage(site: Site) {
  return site.layout ? site.layout === 'single' : site.theme === 'Grace'
}

export function menuState(page: Page, data: Data) {
  if (!page.enabled) return 'Hidden'
  if (!visiblePages(data).some((p) => p.slug === page.slug)) return 'Needs content'
  return page.showInMenu === false ? 'Not in menu' : 'In menu'
}

type PublicWireData = Omit<Data, 'site'> & {
  regular_services?: (Pick<RegularService, 'title' | 'details' | 'link'> & {
    day_label: string
    start_time: string | null
    end_time: string | null
  })[]
  site: Omit<Site, 'pages'> & {
    hero_style?: Site['heroStyle']
    pages: (Page & { show_in_menu?: Page['showInMenu'] })[]
  }
}

export function readPublicData(data: PublicWireData): Data {
  const { site } = data
  return {
    ...data,
    regularServices:
      data.regular_services?.map(({ day_label, start_time, end_time, ...service }) => ({
        ...service,
        dayLabel: day_label,
        startTime: start_time,
        endTime: end_time,
      })) ?? data.regularServices,
    site: {
      ...site,
      heroStyle: site.hero_style ?? site.heroStyle,
      pages: site.pages.map((page) => ({ ...page, showInMenu: page.show_in_menu ?? page.showInMenu })),
    },
  }
}
