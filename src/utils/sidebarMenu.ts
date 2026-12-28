import { tr } from '@/i18n'
import { defaultMinistryPath } from '@/utils/ministryIcons'

export type MenuLink = {
  name: string
  key?: string
  to: { name: string; params?: Record<string, number> }
  openForPath?: string
  subMenu?: MenuLink[]
  ministryIcon?: string
  ministryId?: number
}
export type MenuSection = Omit<MenuLink, 'to'> & {
  to?: MenuLink['to']
  svgIcon: string
  ministryIcon?: string
  subMenu?: MenuLink[]
  shortcut?: boolean
}

export const defaultMenu: MenuSection[] = [
  {
    get name() { return tr('Dashboard') },
    to: {
      name: 'dashboard'
    },
    svgIcon: "M9 17H7V10H9V17M13 17H11V7H13V17M17 17H15V13H17V17M19 19H5V5H19V19.1M19 3H5C3.9 3 3 3.9 3 5V19C3 20.1 3.9 21 5 21H19C20.1 21 21 20.1 21 19V5C21 3.9 20.1 3 19 3Z"
  },
  {
    get name() { return tr('My Tasks') },
    to: { name: 'my-tasks' },
    svgIcon: "M3 5l2 2 4-4 1.4 1.4L5 10 1.6 6.4zM12 5h10v2H12zM3 15l2 2 4-4 1.4 1.4L5 20l-3.4-3.6zM12 15h10v2H12z",
  },
  {
    get name() { return tr('My Assignments') },
    to: { name: 'my-assignments' },
    svgIcon: "M7 2h2v2h6V2h2v2h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h3zm13 8H4v10h16zM4 8h16V6H4zm6.5 10-3.3-3.3 1.4-1.4 1.9 1.9 4.9-4.9 1.4 1.4z",
  },
  {
    get name() { return tr('Attendance') },
    to: { name: 'attendance' },
    svgIcon: "M5 3h4V1h6v2h4v19H5zm2 2v15h10V5h-2v2H9V5zm1 9 2-2 2 2 3-4 2 1-5 6z"
  },
  {
    get name() { return tr('Reports') },
    to: { name: "reports" },
    svgIcon: "M4 3h16v18H4zM7 6v12h10v-2H9v-3h2v-2H9V8h8V6z",
  },
  {
    get name() { return tr('People') },
    to: {
      name: 'people'
    },
    svgIcon: "M13.07 10.41A5 5 0 0 0 13.07 4.59A3.39 3.39 0 0 1 15 4A3.5 3.5 0 0 1 15 11A3.39 3.39 0 0 1 13.07 10.41M5.5 7.5A3.5 3.5 0 1 1 9 11A3.5 3.5 0 0 1 5.5 7.5M7.5 7.5A1.5 1.5 0 1 0 9 6A1.5 1.5 0 0 0 7.5 7.5M16 17V19H2V17S2 13 9 13 16 17 16 17M14 17C13.86 16.22 12.67 15 9 15S4.07 16.31 4 17M15.95 13A5.32 5.32 0 0 1 18 17V19H22V17S22 13.37 15.94 13Z",
    subMenu: [
      {
        get name() { return tr('All people') },
        to: {
          name: 'people'
        },
        openForPath: '/people',
      },
      { get name() { return tr('People Flows') }, to: { name: 'people-flows' } },
      { get name() { return tr('Address map') }, to: { name: 'people-address-map' } },
      {
        get name() { return tr('Households') },
        to: {
          name: 'households'
        },
        openForPath: '/households',
      },
    ]
  },
  {
    get name() { return tr('Worship') },
    to: {
      name: 'songs'
    },
    svgIcon: "M12,3V12.26C11.5,12.09 11,12 10.5,12C8,12 6,14 6,16.5C6,19 8,21 10.5,21C13,21 15,19 15,16.5V6H19V3H12Z",
    subMenu: [
      {
        get name() { return tr('Song library') },
        to: { name: 'songs' },
        openForPath: '/worship',
      },
      {
        get name() { return tr('Booklet builder') },
        to: { name: 'song-booklet-builder' },
      },
      {
        get name() { return tr('CCLI report') },
        to: { name: 'ccli-report' },
      },
    ]
  },
  {
    get name() { return tr('Ministries') },
    to: {
      name: 'ministries'
    },
    svgIcon: defaultMinistryPath,
    subMenu: [
      {
        get name() { return tr('Rosters') },
        to: { name: 'ministry-rosters' },
        openForPath: '/ministry-rosters',
      },
      {
        get name() { return tr('All ministries') },
        to: { name: 'ministries' },
        openForPath: '/ministries',
      },
      {
        get name() { return tr('Groups') },
        to: { name: 'groups' },
        openForPath: '/groups',
      },
    ]
  },
  {
    get name() { return tr('Events') },
    to: {
      name: 'events'
    },
    svgIcon: "M19,19H5V8H19M16,1V3H8V1H6V3H5C3.89,3 3,3.89 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V5C21,3.89 20.1,3 19,3H18V1M17,12H12V17H17V12Z",
    subMenu: [
      {
        get name() { return tr('Calendar') },
        to: { name: 'events' },
        openForPath: '/events',
      },
      { get name() { return tr('Event list') }, to: { name: 'event-list' } },
      { get name() { return tr('Venues') }, to: { name: 'venue-settings' }, openForPath: '/settings/venues' },
      {
        get name() { return tr('Event types') },
        to: { name: 'event-types' },
      },
    ]
  },
  {
    get name() { return tr('Services') },
    to: { name: 'services' },
    svgIcon: "M4,3H20V5H4V3M4,8H20V10H4V8M4,13H20V15H4V13M4,18H15V20H4V18Z",
    subMenu: [
      { get name() { return tr('All Services') }, to: { name: 'services' }, openForPath: '/services' },
      { get name() { return tr('Service templates') }, to: { name: 'named-service-templates' }, openForPath: '/services/templates' },
    ],
  },
  {
    get name() { return tr('Settings') },
    key: "settings",
    to: { name: 'menu-order' },
    svgIcon: "M12 3L3.5 7V12C3.5 16.7 7.1 20.4 12 22C16.9 20.4 20.5 16.7 20.5 12V7L12 3ZM8 12L10.8 14.8L16 9.6L17.1 10.7L10.8 17L6.9 13.1L8 12Z",
    subMenu: [
      { get name() { return tr('Church details') }, to: { name: 'church-settings' }, openForPath: '/settings/church' },
      { get name() { return tr('Notification rules') }, to: { name: 'notification-rules' }, openForPath: '/settings/notifications' },
      { get name() { return tr('Integrations') }, key: "slack-settings", to: { name: "integrations" }, openForPath: "/settings/integrations" },
      { get name() { return tr('People custom fields') }, to: { name: 'people-settings' }, openForPath: '/people/settings' },
      { get name() { return tr('Flow defaults') }, to: { name: 'flow-settings' }, openForPath: '/settings/people-flows' },
      { get name() { return tr('Menu order') }, to: { name: 'menu-order' }, openForPath: '/settings/menu' },
      { get name() { return tr('Users & Access') }, to: { name: 'users-and-access' }, openForPath: '/settings/access' },
    ]
  },
  {
    get name() { return tr('Website') },
    to: {
      name: 'website'
    },
    svgIcon: "M22,17H18V10H22M23,8H17A1,1 0 0,0 16,9V19A1,1 0 0,0 17,20H23A1,1 0 0,0 24,19V9A1,1 0 0,0 23,8M4,6H22V4H4A2,2 0 0,0 2,6V17H0V20H14V17H4V6Z"
  }
]

export const sectionKey = (section: MenuSection) => section.key ?? section.to!.name
export const linkKey = (link: MenuLink) => link.key ?? link.to.name
export type SectionOrder = { key: string; links: string[]; pinned?: boolean }

export function orderByKeys<T>(items: T[], keys: string[], keyOf: (item: T) => string): T[] {
  const remaining = new Map(items.map(item => [keyOf(item), item]))
  const sorted: T[] = []
  for (const key of keys) {
    const item = remaining.get(key)
    if (item !== undefined) {
      sorted.push(item)
      remaining.delete(key)
    }
  }
  return [...sorted, ...remaining.values()]
}

export function arrangeMenu(menu: MenuSection[], order: SectionOrder[]) {
  const bySection = new Map(order.map(({ key, links }) => [key, links]))
  const keys = [...bySection.keys()]
  if (keys.includes('dashboard') && !keys.includes('my-tasks')) keys.splice(keys.indexOf('dashboard') + 1, 0, 'my-tasks')
  const nested = (links: MenuLink[], key: string): MenuLink[] => orderByKeys(links, bySection.get(key) ?? [], linkKey).map(link => ({
    ...link, subMenu: link.subMenu && nested(link.subMenu, linkKey(link)),
  }))
  return orderByKeys(menu, keys, sectionKey).map(section => ({
    ...section, subMenu: section.subMenu && nested(section.subMenu, sectionKey(section)),
  }))
}

export function moveMenuItem<T>(items: T[], index: number, step: -1 | 1) {
  const next = index + step
  if (index < 0 || index >= items.length || next < 0 || next >= items.length) return items
  const updated = [...items]
  ;[updated[index], updated[next]] = [updated[next]!, updated[index]!]
  return updated
}

// Keep saved positions for links unavailable right now (e.g. an unpinned
// ministry or a temporary permission change). These keys never grant access.
function retainHidden(saved: string[], visible: string[]) {
  const known = new Set(visible)
  let index = 0
  return [...saved.map(key => known.has(key) ? visible[index++]! : key), ...visible.slice(index)]
}

export function mergeMenuOrder(saved: SectionOrder[], visible: MenuSection[]): SectionOrder[] {
  const old = new Map(saved.map(section => [section.key, section]))
  const current = new Map<string, string[]>()
  function visit(key: string, links: MenuLink[] = []) {
    current.set(key, links.map(linkKey))
    links.filter(link => link.subMenu).forEach(link => visit(linkKey(link), link.subMenu))
  }
  // A pinned shortcut shares its canonical ministry's link order.
  visible.filter(section => !section.shortcut).forEach(section => visit(sectionKey(section), section.subMenu))
  const top = retainHidden([...old.keys()], visible.map(sectionKey))
  for (const key of current.keys()) if (!top.includes(key)) top.push(key)
  return top.map(key => ({
    key,
    links: retainHidden(old.get(key)?.links ?? [], current.get(key) ?? []),
    ...(old.get(key)?.pinned !== undefined ? { pinned: old.get(key)!.pinned } : {}),
  }))
}

function sidebarLabel(item: MenuSection) {
  switch (sectionKey(item)) {
    case 'dashboard':
    case 'my-tasks':
    case 'my-assignments':
      return 'Personal'
    case 'settings':
    case 'website':
      return 'Administration'
    default:
      return 'Church'
  }
}

const sidebarGroupOrder = ['Personal', 'Church', 'Administration'] as const

// Always show Personal, then Church, then Administration. Saved order and pins
// still decide the order of links inside each of those sections.
export function groupSidebarItems(items: MenuSection[]) {
  return sidebarGroupOrder.flatMap(label => {
    const grouped = items.filter(item => sidebarLabel(item) === label)
    return grouped.length ? [{ id: 'sidebar-' + label.toLowerCase(), label, items: grouped }] : []
  })
}
