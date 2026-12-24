// Stable IDs shared with the API's MinistryIcon type. Paths are app-provided, never user input.
export const ministryIcons = [
  { id: 'book-open', name: 'Open book', terms: 'bible scripture reading study', path: 'M12 6v15M3 4h4a5 5 0 0 1 5 3 5 5 0 0 1 5-3h4v14h-4a6 6 0 0 0-5 3 6 6 0 0 0-5-3H3z' },
  { id: 'bible', name: 'Bible', terms: 'study scripture reading book', path: 'M5 3h14v17H6a3 3 0 1 1 0-6h13M5 3v11m7-9v7m-3-5h6' },
  { id: 'heart', name: 'Heart', terms: 'care compassion love', path: 'M12 21s-9-5-9-12a4.75 4.75 0 0 1 9-2 4.75 4.75 0 0 1 9 2c0 7-9 12-9 12Z' },
  { id: 'music', name: 'Music', terms: 'worship music songs choir', path: 'M9 18V6l11-2v12M9 10l11-2M9 18c0 3-6 4-6 1s6-4 6-1Zm11-2c0 3-6 4-6 1s6-4 6-1Z' },
  { id: 'mic', name: 'Microphone', terms: 'preaching sound sermon', path: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 10v1a7 7 0 0 0 14 0v-1m-7 8v4m-3 0h6' },
  { id: 'headphones', name: 'Headphones', terms: 'sound audio av', path: 'M3 14v-2a9 9 0 0 1 18 0v2M3 13h4v7H5a2 2 0 0 1-2-2Zm18 0h-4v7h2a2 2 0 0 0 2-2Z' },
  { id: 'monitor', name: 'Screen', terms: 'av projection display computer', path: 'M3 4h18v13H3Zm9 13v4m-5 0h10' },
  { id: 'camera', name: 'Camera', terms: 'media photography video art', path: 'M3 7h4l2-3h6l2 3h4v13H3Z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z' },
  { id: 'people', name: 'People', terms: 'group family ministry members', path: 'M12 8a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m1-15a3 3 0 1 1 0 6m2 3a4 4 0 0 1 3 4v2' },
  { id: 'person', name: 'Person', terms: 'discipleship volunteer', path: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2' },
  { id: 'home', name: 'Home', terms: 'house household family', path: 'M3 11 12 3l9 8m-2-1v11h-5v-7h-4v7H5V10' },
  { id: 'coffee', name: 'Coffee', terms: 'hospitality welcome tea cafe', path: 'M4 8h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5Zm13 1h1a3 3 0 1 1 0 6h-2M3 21h18M8 3v2m5-2v2' },
  { id: 'hands', name: 'Helping hands', terms: 'prayer service care serving support', path: 'M3 16l4-5 3 2h4a2 2 0 1 1 0 4h-3m-8-1 3 5h6l7-4 2-4-3-1-2 3M8 5l4 4 4-4m-8 0 2-2 2 2 2-2 2 2' },
  { id: 'globe', name: 'Globe', terms: 'mission outreach world', path: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM3 12h18M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18Z' },
  { id: 'compass', name: 'Compass', terms: 'missions direction outreach', path: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM16 8l-2 6-6 2 2-6Z' },
  { id: 'flag', name: 'Flag', terms: 'missions team youth', path: 'M5 22V3m0 1 6-1 4 2 5-1v10l-5 1-4-2-6 1' },
  { id: 'calendar', name: 'Calendar', terms: 'schedule roster events', path: 'M3 6h18v15H3Zm0 5h18M8 3v6m8-6v6' },
  { id: 'clock', name: 'Clock', terms: 'schedule time', path: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l4 2' },
  { id: 'star', name: 'Star', terms: 'children youth celebration', path: 'm12 3 2.7 5.5 6.1.9-4.4 4.3 1 6-5.4-2.9-5.4 2.9 1-6-4.4-4.3 6.1-.9Z' },
  { id: 'sparkles', name: 'Sparkles', terms: 'children creative art', path: 'm12 3 2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3Zm6-1v4m-2-2h4M5 17v4m-2-2h4' },
  { id: 'gift', name: 'Gift', terms: 'giving generosity charity', path: 'M3 8h18v4H3Zm2 4v9h14v-9M12 8v13m0-13c-7 0-8-6-4-5 2 0 3 3 4 5Zm0 0c7 0 8-6 4-5-2 0-3 3-4 5Z' },
  { id: 'light', name: 'Light bulb', terms: 'teaching learning ideas', path: 'M8 17v-2a6 6 0 1 1 8 0v2Zm1 3h6m-4 2h2' },
  { id: 'leaf', name: 'Leaf', terms: 'garden growth creation', path: 'M4 20 17 7m-11 11C1 9 9 4 21 3c-1 12-6 20-15 15Z' },
  { id: 'tree', name: 'Tree', terms: 'growth family roots', path: 'M12 21V9m0 5 4-4m-4 1L9 8m-5 6a4 4 0 0 1 0-6 5 5 0 0 1 5-5 4 4 0 0 1 6 0 5 5 0 0 1 5 5 4 4 0 0 1 0 6c-2 3-14 3-16 0Z' },
  { id: 'shield', name: 'Shield', terms: 'security safety ushers', path: 'M12 3 4 6v6c0 4 3 7 8 9 5-2 8-5 8-9V6Zm-4 9 3 3 5-6' },
  { id: 'wrench', name: 'Tools', terms: 'maintenance facilities setup', path: 'M13 7a5 5 0 0 1 6-4l-3 3 2 2 3-3a5 5 0 0 1-7 6l-8 9a2 2 0 1 1-3-3l9-8Z' },
  { id: 'palette', name: 'Palette', terms: 'art creative design', path: 'M21 10c0 3-3 4-5 4s-3 1-2 2c3 4-2 6-7 3A9 9 0 1 1 21 10ZM7 10h.01M9 6h.01M14 6h.01M17 9h.01' },
  { id: 'megaphone', name: 'Megaphone', terms: 'communication outreach announcements', path: 'M3 10v5h5l11 5V5L8 10Zm5 5 2 6h3l-2-5m10-5h2' },
  { id: 'chat', name: 'Chat', terms: 'small group counselling conversation', path: 'M3 5h18v13H9l-6 4Zm4 5h10m-10 4h7' },
  { id: 'cross', name: 'Cross', terms: 'church faith prayer', path: 'M10 3h4v6h6v4h-6v8h-4v-8H4V9h6Z' },
  { id: 'key', name: 'Key', terms: 'facilities access welcome', path: 'M14 8a5 5 0 1 1-10 0 5 5 0 1 1 10 0Zm-1 4 8 8m-3-3 2-2m-5-1 2-2' },
  { id: 'graduation', name: 'Graduation cap', terms: 'teaching youth training education', path: 'm2 9 10-5 10 5-10 5Zm4 2v6c3 3 9 3 12 0v-6m4-2v7' },
] as const
export type MinistryIconKey = typeof ministryIcons[number]['id']
export function ministryIcon(key: string | null | undefined) {
  return ministryIcons.find(icon => icon.id === key)
}
// Defaults follow the stable ministry type, never its editable name.
const typeIcons: Readonly<Record<string, MinistryIconKey>> = {
  eldership: 'shield',
  diaconate: 'hands',
  'service-leading': 'calendar',
  'corporate-bible-reading': 'bible',
  preaching: 'mic',
  worship: 'music',
  hospitality: 'coffee',
  'bible-study': 'book-open',
  ushers: 'key',
  'childrens-ministry': 'sparkles',
  youth: 'flag',
  prayer: 'cross',
  outreach: 'globe',
  maintenance: 'wrench',
}
export function defaultMinistryIcon(type?: string | null): MinistryIconKey {
  return Object.hasOwn(typeIcons, type ?? '') ? typeIcons[type!]! : 'people'
}
export function effectiveMinistryIcon(icon?: string | null, type?: string | null): MinistryIconKey {
  return ministryIcon(icon)?.id ?? defaultMinistryIcon(type)
}
export const defaultMinistryPath = 'M12.1,18.55L12,18.65L11.89,18.55C7.14,14.24 4,11.39 4,8.5C4,6.5 5.5,5 7.5,5C9.04,5 10.54,6 11.07,7.36H12.93C13.46,6 14.96,5 16.5,5C18.5,5 20,6.5 20,8.5C20,11.39 16.86,14.24 12.1,18.55M16.5,3C14.76,3 13.09,3.81 12,5.08C10.91,3.81 9.24,3 7.5,3C4.42,3 2,5.41 2,8.5C2,12.27 5.4,15.36 10.55,20.03L12,21.35L13.45,20.03C18.6,15.36 22,12.27 22,8.5C22,5.41 19.58,3 16.5,3Z'
