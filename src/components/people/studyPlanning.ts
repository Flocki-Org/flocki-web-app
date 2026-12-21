export type Study = { id: number; name: string; size: number }
export type Point = { latitude: number; longitude: number }
export type Place = Point & { name: string; groupId: number | null; option: boolean }
export type Resident = {
  id: number
  name: string
  latitude: number | null
  longitude: number | null
  groupIds: number[]
  membership: string | null
  lifecycle: string | null
  attendance: 'present' | 'none' | 'unknown' | null
}
export type Plan = {
  groups: Study[]
  venues: Place[]
  missingVenues: string[]
  people: Resident[]
  attendanceAvailable: boolean
}
export const colours = ['#087f86', '#7551bc', '#cf5834', '#2367b4', '#54902a', '#b33881', '#985b25']
export function located<T extends { latitude: number | null; longitude: number | null }>(p: T): p is T & Point {
  return Number.isFinite(p.latitude) && Number.isFinite(p.longitude)
}
export function status(p: Resident) {
  if (p.membership === 'member' || p.lifecycle === 'member') return 'Member'
  if (p.membership === 'adherent') return 'Adherent'
  if (p.lifecycle === 'visitor') return 'Visitor'
  if (p.lifecycle === 'regular_attender' || p.lifecycle === 'regular_attendee') return 'Regular attendee'
  if (p.lifecycle === 'inactive') return 'Inactive'
  if (p.membership === 'former') return 'Former member'
  return p.lifecycle || 'Unspecified'
}

export function km(a: Point, b: Point) {
  const rad = Math.PI / 180
  const h = Math.sin((a.latitude - b.latitude) * rad / 2) ** 2 +
    Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) *
    Math.sin((a.longitude - b.longitude) * rad / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)))
}

// Prefer a scheduled site. A closer possible rotation host is not a confirmed destination.
export function compareStudies(person: Resident, plan: Plan) {
  const choices = plan.groups.flatMap(group => {
    if (!located(person)) return []
    const venues = plan.venues.filter(v => v.groupId === group.id)
      .map(venue => ({ venue, distance: km(person, venue) }))
      .sort((a, b) => Number(a.venue.option) - Number(b.venue.option) || a.distance - b.distance)
    return venues.length ? [{ group, ...venues[0], current: person.groupIds.includes(group.id) }] : []
  }).sort((a, b) => a.distance - b.distance)
  const confirmed = choices.filter(c => !c.venue.option)
  const nearest = confirmed[0]
  const current = confirmed.filter(c => c.current)
  const closer = nearest && !nearest.current && current.length && current.length === person.groupIds.length &&
    current[0].distance > nearest.distance ? nearest : undefined
  return { choices, closer, nearest, current: current[0] }
}

export function footprint(points: Point[]) {
  const sorted = [...new Map(points.map(p => [[p.latitude,p.longitude].join(','), p])).values()]
    .sort((a,b) => a.longitude - b.longitude || a.latitude - b.latitude)
  if (sorted.length < 3) return sorted
  const turn = (a: Point, b: Point, c: Point) =>
    (b.longitude-a.longitude)*(c.latitude-a.latitude) - (b.latitude-a.latitude)*(c.longitude-a.longitude)
  function half(list: Point[]) {
    const edge: Point[] = []
    for (const point of list) {
      while (edge.length > 1 && turn(edge[edge.length-2], edge[edge.length-1], point) <= 0) edge.pop()
      edge.push(point)
    }
    return edge.slice(0, -1)
  }
  return [...half(sorted), ...half(sorted.reverse())]
}

// Pick the largest set of unenrolled people within reach of a single centre.
// Candidate centres use mapped homes as reference points, without proposing a host.
export function potentialArea(people: Resident[], radius: number) {
  const homes = people.filter(located).filter(p => !p.groupIds.length)
  let best: typeof homes = []
  let centre: Point | undefined
  for (const home of homes) {
    const nearby = homes.filter(other => km(home, other) <= radius)
    if (nearby.length > best.length) {
      best = nearby
      centre = home
    }
  }
  return { people: best, centre }
}
