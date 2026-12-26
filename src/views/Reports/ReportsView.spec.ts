import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import ReportsView from './ReportsView.vue'
import type { Catalogue, Report } from '@/components/reports/types'
const definition:Report={schema_version:1,dataset:'flows',columns:['flow.name','flow.age'],sort:[],filters:{logic:'all',children:[{field:'flow.age',op:'gt',value:14}]}}
const catalogue:Catalogue={
  datasets:[{key:'flows',label:'People Flows',grain:'One row per enrollment',defaults:['flow.name','flow.age'],fields:[
    {key:'flow.name',label:'Flow',type:'text',operators:['eq','contains']},
    {key:'flow.age',label:'Days in step',type:'number',operators:['gt','lt']},
  ]}],
  templates:[{key:'follow-up',title:'People waiting for follow-up',description:'Active flow enrollments',definition}],can_create:true,can_export:false
}
it('runs an editable template, changes a typed filter and saves its definition',async()=>{
  const get=vi.fn(async(path:string)=>({data:path==='/reports/catalogue'?catalogue:[]}))
  const post=vi.fn(async(path:string,payload:unknown)=>({data:path==='/reports/run'?{
    dataset:'flows',grain:'One row per enrollment',as_of:'2026-12-26T12:00:00Z',
    columns:catalogue.datasets[0]!.fields,rows:[{key:1,cells:{'flow.name':'Visitors','flow.age':20},link:null}],next_offset:null,warnings:[]
  }:{id:1,title:'People waiting for follow-up',definition,description:'',revision:1,favourite:false,available:true,payload}}))
  const wrapper=mount(ReportsView,{global:{provide:{axios:{get,post}},stubs:{RouterLink:true}}})
  await flushPromises()
  await wrapper.get('.report-template-row').trigger('click')
  await wrapper.get('input[aria-label="Filter value"]').setValue(18)
  await wrapper.findAll('button').find(b=>b.text()==='Run report')!.trigger('click')
  await flushPromises()
  expect(post).toHaveBeenCalledWith('/reports/run',expect.objectContaining({definition:expect.objectContaining({filters:{logic:'all',children:[{field:'flow.age',op:'gt',value:18}]}})}))
  expect(wrapper.text()).toContain('Visitors')
  await wrapper.findAll('button').find(b=>b.text()==='Save report')!.trigger('click')
  await flushPromises()
  expect(post).toHaveBeenCalledWith('/reports',expect.objectContaining({title:'People waiting for follow-up'}))
  expect(wrapper.text()).toContain('Report saved')
})
it('requires explicit attendance scope instead of silently guessing a series',async()=>{
  const attendance:Report={...definition,dataset:'attendance',columns:['attendance.present'],filters:{logic:'all',children:[]}}
  const mock:Catalogue={...catalogue,attendance_series:[{id:7,label:'Sunday Service'}],
    datasets:[{key:'attendance',label:'Attendance',grain:'People',defaults:['attendance.present'],fields:[{key:'attendance.present',label:'Recorded presences',type:'number',operators:['gt']}]}],
    templates:[{key:'attendance',title:'Attendance follow-up',description:'Choose a series',definition:attendance}]}
  const get=vi.fn(async(path:string)=>({data:path==='/reports/catalogue'?mock:[]}))
  const wrapper=mount(ReportsView,{global:{provide:{axios:{get,post:vi.fn()}},stubs:{RouterLink:true}}})
  await flushPromises()
  await wrapper.get('.report-template-row').trigger('click')
  const run=wrapper.findAll('button').find(b=>b.text()==='Run report')!
  expect(run.attributes('disabled')).toBeDefined()
  const picker=wrapper.findAll('select').find(s=>s.text().includes('Sunday Service'))!
  await picker.setValue('7')
  expect(run.attributes('disabled')).toBeUndefined()
})

it('supports multi-select custom fields, labels and grouped results',async()=>{
  const custom={key:'person.custom.7',label:'Training topics',type:'multi' as const,operators:['any_of','all_of','none_of'],choices:[{value:'a',label:'Discipleship'},{value:'b',label:'Hospitality'}]}
  const report:Report={...definition,dataset:'people',columns:['person.name',custom.key],filters:{logic:'all',children:[{field:custom.key,op:'all_of',value:['a']}]},group_by:'person.name'}
  const fields=[{key:'person.name',label:'Name',type:'text' as const,operators:['eq']},custom]
  const mock:Catalogue={...catalogue,datasets:[{key:'people',label:'People',grain:'People',defaults:report.columns,fields}],templates:[{key:'custom',title:'Training report',description:'Training interests',definition:report}]}
  const get=vi.fn(async(path:string)=>({data:path==='/reports/catalogue'?mock:[]}))
  const post=vi.fn(async()=>({data:{dataset:'people',grain:'People',as_of:'2026-12-26T12:00:00Z',columns:fields,
    rows:[{key:1,cells:{'person.name':'Demo Person',[custom.key]:['a','b']},link:null}],summary:{field:fields[0],groups:[{value:'Demo Person',count:1}],truncated:false},next_offset:null,warnings:[]}}))
  const wrapper=mount(ReportsView,{global:{provide:{axios:{get,post}},stubs:{RouterLink:true}}})
  await flushPromises()
  await wrapper.get('.report-template-row').trigger('click')
  await wrapper.get('select[aria-label="Filter values"]').setValue(['a','b'])
  await wrapper.findAll('button').find(b=>b.text()==='Run report')!.trigger('click')
  await flushPromises()
  expect(post).toHaveBeenCalledWith('/reports/run',expect.objectContaining({definition:expect.objectContaining({filters:{logic:'all',children:[{field:custom.key,op:'all_of',value:['a','b']}]},group_by:'person.name'})}))
  expect(wrapper.text()).toContain('Discipleship, Hospitality')
  expect(wrapper.find('.summary-bar').exists()).toBe(true)
})

it('builds a related same-record filter and sends it without offering bulk export',async()=>{
  const relation={key:'active_flow',label:'Active published People Flow',fields:[
    {key:'flow.id',label:'Flow',type:'number' as const,operators:['eq'],choices:[{value:7,label:'Visitors'}]},
    {key:'flow.age',label:'Days in current step',type:'number' as const,operators:['gt']}
  ]}
  const fields=[{key:'person.name',label:'Name',type:'text' as const,operators:['eq']}]
  const mock:Catalogue={...catalogue,can_export:true,datasets:[{key:'people',label:'People',grain:'People',defaults:['person.name'],fields,relations:[relation]}],templates:[]}
  const get=vi.fn(async(path:string)=>({data:path==='/reports/catalogue'?mock:[]}))
  const post=vi.fn(async()=>({data:{dataset:'people',grain:'People',as_of:'2026-12-26T12:00:00Z',columns:fields,rows:[{key:1,cells:{'person.name':'Demo Person'},link:null}],next_offset:null,warnings:[]}}))
  const w=mount(ReportsView,{global:{provide:{axios:{get,post}},stubs:{RouterLink:true}}})
  await flushPromises()
  await w.findAll('button').find(b=>b.text()==='+ New report')!.trigger('click')
  await w.findAll('button').find(b=>b.text()==='+ Related condition')!.trigger('click')
  {
    expect(w.text()).toContain('same related record')
    await w.get('select[aria-label="Filter value"]').setValue('7')
    await w.get('.report-related').findAll('button').find(b=>b.text()==='+ Condition')!.trigger('click')
    const f=w.get('.report-related').findAll('select[aria-label="Filter field"]').at(1)!
    await f.setValue('flow.age')
    await w.get('input[aria-label="Filter value"]').setValue(14)
  }
  await w.findAll('button').find(b=>b.text()==='Run report')!.trigger('click')
  await flushPromises()
  expect(post).toHaveBeenCalledWith('/reports/run',expect.objectContaining({definition:expect.objectContaining({filters:{logic:'all',children:[
    {relation:'active_flow',quantifier:'exists',where:{logic:'all',children:[{field:'flow.id',op:'eq',value:7},{field:'flow.age',op:'gt',value:14}]}}
  ]}})}))
  expect(w.text()).toContain('Demo Person')
  expect(w.text()).not.toContain('Export CSV')
})

it('shows attendance trend across pages, keeping recorded zero distinct from missing values',async()=>{
  const def:Report={...definition,dataset:'meetings',columns:['meeting.date'],filters:{logic:'all',children:[]},attendance:{series_id:7,days:42,min_meetings:4,consecutive:3}}
  const fields=[{key:'meeting.date',label:'Meeting date',type:'date' as const,operators:['eq']}]
  const mock:Catalogue={...catalogue,attendance_series:[{id:7,label:'Sunday'}],datasets:[{key:'meetings',label:'Meetings',grain:'Meetings',defaults:def.columns,fields}],templates:[{key:'trend',title:'Attendance trends',description:'Actual meetings',definition:def}]}
  const get=vi.fn(async(path:string)=>({data:path==='/reports/catalogue'?mock:[]}))
  const post=vi.fn(async()=>({data:{dataset:'meetings',grain:'Meetings',as_of:'2026-12-26T12:00:00Z',columns:fields,rows:[{key:'a',cells:{'meeting.date':'2026-12-07'},link:null}],next_offset:50,warnings:[],trend:[
    {key:'a',date:'2026-12-07',coverage:'published',room_count:0,known_minimum:0},
    {key:'b',date:'2026-12-14',coverage:'draft or missing',room_count:null,known_minimum:null}
  ]}}))
  const w=mount(ReportsView,{global:{provide:{axios:{get,post}},stubs:{RouterLink:true}}})
  await flushPromises()
  await w.get('.report-template-row').trigger('click')
  await w.findAll('button').find(b=>b.text()==='Run report')!.trigger('click')
  await flushPromises()
  expect(w.findAll('.trend-meeting')).toHaveLength(2)
  expect(w.findAll('.trend-zero')).toHaveLength(2)
  expect(w.findAll('.trend-unknown')).toHaveLength(2)
})

it('groups available templates by purpose, searches titles and descriptions, and keeps saved-report search independent',async()=>{
  const mock:Catalogue={...catalogue,templates:[
    ...catalogue.templates,
    {key:'first-time-visitors',title:'First-time visitors needing follow-up',description:'Verified first visits',definition:{...definition,dataset:'visitors'}},
    {key:'sunday-follow-up',title:'Sunday attendance follow-up',description:'Missing named attendance',definition:{...definition,dataset:'attendance'}},
    {key:'stuck-task',title:'Tasks stuck in progress',description:'Open tasks more than 14 days old',definition:{...definition,dataset:'tasks'}},
    {key:'directory',title:'People directory',description:'Choose profile fields',definition:{...definition,dataset:'people'}},
    {key:'future-report',title:'Future report',description:'A newly introduced report',definition:{...definition,dataset:'future'}},
  ]}
  const get=vi.fn(async(path:string)=>({data:path==='/reports/catalogue'?mock:[{id:1,title:'Saved flow report',description:'Saved report',definition,available:true,revision:1,favourite:false,updated_at:'2026-12-26'}]}))
  const w=mount(ReportsView,{global:{provide:{axios:{get}},stubs:{RouterLink:true}}})
  await flushPromises()
  await w.get('input[aria-label="Search saved reports"]').setValue('missing')
  await w.findAll('button').find(b=>b.text()==='Templates')!.trigger('click')
  expect(w.findAll('.report-template-heading').map(h=>h.text())).toEqual(['Pastoral care','Attendance','Ministry tasks','People & groups','Other reports'])
  expect(w.findAll('.report-template-row')).toHaveLength(6)
  expect(w.get('.report-template-group').text()).toContain('First-time visitors needing follow-up')
  expect(w.text()).not.toContain('Use template')
  const search=w.get('input[aria-label="Search templates"]')
  await search.setValue('  NAMED attendance  ')
  expect(w.findAll('.report-template-row').map(b=>b.attributes('aria-label'))).toEqual(['Sunday attendance follow-up'])
  await search.setValue('stuck in progress')
  expect(w.findAll('.report-template-row').map(b=>b.attributes('aria-label'))).toEqual(['Tasks stuck in progress'])
  await search.setValue('pastoral care')
  expect(w.findAll('.report-template-row')).toHaveLength(2)
  await search.setValue('nothing matched')
  expect(w.findAll('.report-template-row')).toHaveLength(0)
  expect(w.text()).toContain('No templates match your search.')
  await w.findAll('button').find(b=>b.text().startsWith('My reports'))!.trigger('click')
  expect((w.get('input[aria-label="Search saved reports"]').element as HTMLInputElement).value).toBe('missing')
  expect(w.text()).toContain('No matching reports.')
  w.unmount()
})

it('explains the report type, updates its help on change and restores the selection if cancelled',async()=>{
  const people={key:'people',label:'People',grain:'One row per person',defaults:['person.name'],fields:[
    {key:'person.name',label:'Name',type:'text' as const,operators:['eq']},
  ]}
  const mock:Catalogue={...catalogue,datasets:[...catalogue.datasets,people]}
  const get=vi.fn(async(path:string)=>({data:path==='/reports/catalogue'?mock:[]}))
  const confirm=vi.spyOn(window,'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  const w=mount(ReportsView,{global:{provide:{axios:{get}},stubs:{RouterLink:true}}})
  try{
    await flushPromises()
    await w.get('button[aria-label="People waiting for follow-up"]').trigger('click')
    const select=w.get('#report-type')
    expect(w.get('label[for="report-type"]').text()).toBe('Report type')
    expect(select.attributes('aria-describedby')).toBe('report-type-help')
    expect(w.get('#report-type-help').text()).toContain('People Flow enrolments')
    await select.setValue('people')
    expect((select.element as HTMLSelectElement).value).toBe('flows')
    expect(w.get('#report-type-help').text()).toContain('People Flow enrolments')
    await select.setValue('people')
    expect((select.element as HTMLSelectElement).value).toBe('people')
    expect(w.get('#report-type-help').text()).toContain('Find individual people')
    expect(w.text()).toContain('Name')
  }finally{confirm.mockRestore();w.unmount()}
})
