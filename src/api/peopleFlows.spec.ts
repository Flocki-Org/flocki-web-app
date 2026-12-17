import {describe,it,expect} from 'vitest'
import {actionLabel,definition,initials,nextStep,type Flow,type Card} from './peopleFlows'

const f={steps:[1,2,3,4].map(id=>({id,name:'Class '+id,audience:['group'],actions:[],instructions:''}))} as Flow
const c={step:2,credits:[1]} as Card
describe('People Flows',()=>{
 it('requires explicit completion on the last step',()=>{
 expect(actionLabel(f,{step:4,credits:[1,2,3]} as Card)).toBe('Complete flow')
 })
 it('skips later classes already credited',()=>{
 expect(nextStep(f,{...c,credits:[1,3]})?.id).toBe(4)
 expect(actionLabel(f,c)).toBe('Complete Class 2 and move to Class 3')
 })
 it('keeps audience previews out of writes',()=>{
 expect(definition(f).steps[0]).not.toHaveProperty('audience')
 })
 it('uses initials in place of missing photos',()=>expect(initials('Anne   Smith')).toBe('AS'))
})

it('preserves same-day deadlines and clears removed defaults', () => {
  const step = { ...f.steps[0], owner: 'group:2', dueDays: 0 }
  expect(definition({...f, steps:[step]}).steps[0]).toMatchObject({ owner:'group:2', dueDays:0 })
  expect(definition({...f, steps:[{...step, owner:null, dueDays:""}]}).steps[0])
    .toMatchObject({owner:null, dueDays:null})
})
