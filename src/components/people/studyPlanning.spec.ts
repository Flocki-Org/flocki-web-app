import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { axios } from '@/axios'
import StudyPlanner from './StudyPlanner.vue'
import { compareStudies, footprint, km, potentialArea, status, type Plan, type Resident } from './studyPlanning'

vi.mock('@/axios', () => ({axios:{get:vi.fn()}}))
const person: Resident = {id:1,name:'Jo',latitude:0,longitude:0,groupIds:[1],membership:'member',lifecycle:null,attendance:'none'}
const plan: Plan = {
  people:[person,{...person,id:2,name:'Ali',groupIds:[],attendance:'present',lifecycle:'visitor',membership:null},
    {...person,id:3,name:'Bea',groupIds:[],latitude:null,attendance:'unknown',membership:null}],
  groups:[{id:1,name:'North',size:16},{id:2,name:'South',size:9}],
  venues:[{name:'Hall',latitude:.1,longitude:0,groupId:1,option:false},
    {name:'School',latitude:0,longitude:.01,groupId:2,option:false},
    {name:'Home',latitude:0,longitude:.001,groupId:1,option:true}],
  attendanceAvailable:true,missingVenues:[],
}

afterEach(() => {vi.resetAllMocks(); vi.unstubAllGlobals()})
it('ranks scheduled venues by great-circle distance and excludes uncertain comparisons', () => {
  expect(km(person as {latitude:number;longitude:number},plan.venues[0])).toBeCloseTo(11.12,2)
  const result = compareStudies(person, plan)
  expect(result.closer?.group.id).toBe(2)
  expect(result.current?.venue.name).toBe('Hall')
  expect(compareStudies({...person,groupIds:[1,2]},plan).closer).toBeUndefined()
  expect(compareStudies({...person,latitude:null},plan).choices).toEqual([])
  expect(compareStudies(person,{...plan,venues:plan.venues.slice(1)}).closer).toBeUndefined()
  expect(compareStudies({...person,groupIds:[]},plan).closer).toBeUndefined()
})
it('preserves unspecified status and drops duplicate and interior homes from areas', () => {
  expect(plan.people.map(status)).toEqual(['Member','Visitor','Unspecified'])
  const points = [[0,0],[0,1],[1,1],[1,0],[.5,.5],[1,0]].map(([latitude,longitude])=>({latitude,longitude}))
  expect(footprint(points)).toHaveLength(4)
  expect(footprint([points[0],points[0]])).toHaveLength(1)
})
it('filters invitations separately from attendance and preserves the map between modes', { timeout: 20000 }, async () => {
  vi.stubGlobal('ResizeObserver',class { observe(){} disconnect(){} })
  vi.mocked(axios.get).mockResolvedValue({data:plan})
  const view = mount(StudyPlanner,{props:{path:'ministries/7'}})
  try {
    await flushPromises()
    const tiles = view.get('.leaflet-tile-pane').element
    const buttons = view.findAll('nav button')
    await buttons[1].trigger('click')
    expect(view.findAll('.person')).toHaveLength(2)
    await view.get('[aria-label="Enrolment and attendance"]').setValue('Visited')
    expect(view.get('.person').text()).toContain('Ali')
    await view.get('.person').trigger('click')
    expect(view.get('.comparison').text()).toContain('School')
    await view.get('[aria-label="Enrolment and attendance"]').setValue('No recorded attendance')
    expect(view.get('.person').text()).toContain('Jo')
    await view.get('[aria-label="Attendance period"]').setValue('90')
    expect(axios.get).toHaveBeenLastCalledWith('/member-maps/ministries/7/study-planning',expect.objectContaining({params:{period:90}}))
    await buttons[2].trigger('click')
    expect(view.findAll('.person')).toHaveLength(1)
    expect(view.get('.person').text()).toContain('km closer')
    expect(view.get('.leaflet-tile-pane').element).toBe(tiles)
  } finally { view.unmount() }
})

it('finds the largest nearby unenrolled cluster without counting missing addresses or members', () => {
  const homes = [0, .002, .5].map((longitude,i) => ({...person, id:i+10, longitude, groupIds:[]}))
  const area = potentialArea([...homes, person, plan.people[2]],1)
  expect(area.people.map(p=>p.id)).toEqual([10,11])
  expect(potentialArea([],5).centre).toBeUndefined()
})
