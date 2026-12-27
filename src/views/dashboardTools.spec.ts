import { expect, it } from 'vitest'
import dayjs from 'dayjs'
import { agenda, celebrations, reorder } from './dashboardTools'
import type { Occurrence } from '@/api/events'

it('drops completed and cancelled events but retains ongoing events and all-day entries', () => {
  const today = dayjs('2026-12-27T10:00')
  const event = { date:'2026-12-27', startTime:'09:00', endTime:'11:00' } as Occurrence
  const allDay = { ...event, allDay:true, startTime:null }
  expect(agenda([event,{...event,endTime:'10:00'},allDay,{...event,status:'cancelled'}],today)).toEqual([allDay,event])
})

it('orders celebrations over a year boundary', () => {
  const rows = celebrations([{day:'1989-01-01'}, {day:'1992-12-31'}], 'day', dayjs('2026-12-31'))
  expect(rows.map(row=>row.label)).toEqual(['Today','Tomorrow'])
})

it('moves across multiple cards without shifting inaccessible positions', () => {
  expect(reorder(['a','private','b','c'],['a','b','c'],2,0)).toEqual(['c','private','a','b'])
})
