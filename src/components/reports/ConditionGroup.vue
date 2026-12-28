<script setup lang="ts">
import { tr } from '@/i18n'
import { isGroup, isRelation, operators, type Condition, type Field, type Group, type Scalar, type RelatedCondition, type RelatedScope } from './types'
const props = defineProps<{group:Group; fields:Field[]; depth:number; relations?:RelatedScope[]}>()
const arrayOps = ['in','any_of','all_of','none_of']
const field = (key:string) => props.fields.find(f=>f.key===key)
function defaultValue(f:Field|undefined,op:string): Scalar|Scalar[]|null {
  if (['is_set','not_set'].includes(op)) return null
  if (arrayOps.includes(op)) return []
  if (f?.choices) return null
  return f?.type==='boolean' ? true : f?.type==='number' ? 0 : ''
}
function changeField(condition:Condition,key:string) {
  condition.field=key; condition.op=field(key)?.operators[0] || 'eq'
  condition.value=defaultValue(field(key),condition.op)
}
function changeOp(condition:Condition,op:string) {
  condition.op=op; condition.value=defaultValue(field(condition.field),op)
}
function firstCondition(f:Field):Condition {
  const op=f.operators[0]||'eq'
  return {field:f.key,op,value:defaultValue(f,op)}
}
function add() {
  const f=props.fields[0]; if(f) props.group.children.push(firstCondition(f))
}
const relationFields=(key:string)=>props.relations?.find(r=>r.key===key)?.fields||[]
function addRelated() {
  const r=props.relations?.[0]
  if(r) props.group.children.push({relation:r.key,quantifier:'exists',where:{logic:'all',children:r.fields[0]?[firstCondition(r.fields[0])]:[]}})
}
function changeRelation(condition:RelatedCondition,key:string) {
  condition.relation=key
  const f=relationFields(key)[0]
  condition.where={logic:'all',children:f?[firstCondition(f)]:[]}
}
function changeValue(condition:Condition, raw:string) {
  const f=field(condition.field)
  if(arrayOps.includes(condition.op)) {
    condition.value=raw.split(',').map(v=>v.trim()).filter(Boolean).map(v=>f?.type==='number'?Number(v):v)
  } else if(f?.type==='number') condition.value=raw===''?null:Number(raw)
  else if(f?.type==='boolean') condition.value=raw==='true'
  else condition.value=raw
}
</script>
<template>
  <div class="report-condition-group" :class="{'nested-condition':depth>1}">
    <div class="flex flex-wrap items-center gap-2 mb-3">
      <label class="font-semibold text-sm text-slate-700">{{ tr('Match') }} <select v-model="group.logic" class="report-input compact" :aria-label="tr('Match all or any')"><option value="all">{{ tr('all') }}</option><option value="any">{{ tr('any') }}</option></select> {{ tr('conditions') }}</label>
    </div>
    <div v-for="(item,index) in group.children" :key="index" class="condition-wrapper">
      <div v-if="isGroup(item)" class="relative">
        <ConditionGroup :group="item" :fields="fields" :depth="depth+1" :relations="relations"/>
        <button class="remove-group" type="button" :aria-label="tr('Remove filter group')" @click="group.children.splice(index,1)">{{ tr('Remove group') }}</button>
      </div>
      <div v-else-if="isRelation(item)" class="report-related">
        <div class="report-related-head">
          <label class="report-label">{{ tr('Related records') }}<select class="report-input" :aria-label="tr('Related records')" :value="item.relation" @change="changeRelation(item,($event.target as HTMLSelectElement).value)"><option v-for="relation in relations||[]" :key="relation.key" :value="relation.key">{{relation.label}}</option></select></label>
          <label class="report-label">{{ tr('Match') }}<select v-model="item.quantifier" class="report-input" :aria-label="tr('Related match')"><option value="exists">{{ tr('At least one matching record') }}</option><option value="none">{{ tr('No matching records') }}</option></select></label>
        </div>
        <p class="text-xs text-slate-500 mb-2">{{item.quantifier==='exists'?tr('Conditions below must match the same related record.'):tr('Exclude people with any one related record matching these conditions.')}}</p>
        <ConditionGroup :group="item.where" :fields="relationFields(item.relation)" :depth="depth+1"/>
        <button class="remove-group" type="button" :aria-label="tr('Remove related condition')" @click="group.children.splice(index,1)">{{ tr('Remove related condition') }}</button>
      </div>
      <div v-else class="condition-line">
        <select :value="item.field" class="report-input" :aria-label="tr('Filter field')" @change="changeField(item,($event.target as HTMLSelectElement).value)">
          <option v-for="f in fields" :key="f.key" :value="f.key">{{ f.label }}</option>
        </select>
        <select :value="item.op" class="report-input" :aria-label="tr('Comparison')" @change="changeOp(item,($event.target as HTMLSelectElement).value)">
          <option v-for="op in field(item.field)?.operators || []" :key="op" :value="op">{{ tr(operators[op]) }}</option>
        </select>
        <template v-if="!['is_set','not_set'].includes(item.op)">
          <select v-if="field(item.field)?.choices && arrayOps.includes(item.op)" multiple class="report-input" :aria-label="tr('Filter values')" :value="Array.isArray(item.value)?item.value.map(String):[]" @change="item.value=Array.from(($event.target as HTMLSelectElement).selectedOptions).map(option=>field(item.field)?.type==='number'?Number(option.value):option.value)"><option v-for="choice in field(item.field)?.choices" :key="String(choice.value)" :value="String(choice.value)">{{choice.label}}</option></select>
          <select v-else-if="field(item.field)?.choices" :value="item.value===null?'':String(item.value)" class="report-input" :aria-label="tr('Filter value')" @change="changeValue(item,($event.target as HTMLSelectElement).value)"><option value="" disabled>{{ tr('Choose value') }}</option><option v-for="choice in field(item.field)?.choices" :key="String(choice.value)" :value="String(choice.value)">{{choice.label}}</option></select>
          <select v-else-if="field(item.field)?.type==='boolean'" :value="String(item.value)" class="report-input" :aria-label="tr('Filter value')" @change="changeValue(item,($event.target as HTMLSelectElement).value)"><option value="true">{{ tr('Yes') }}</option><option value="false">{{ tr('No') }}</option></select>
          <input v-else :value="Array.isArray(item.value)?item.value.join(', '):item.value ?? ''" :type="arrayOps.includes(item.op)?'text':field(item.field)?.type==='number'?'number':field(item.field)?.type==='date'?'date':field(item.field)?.type==='datetime'?'datetime-local':'text'" :placeholder="arrayOps.includes(item.op)?tr('Comma-separated values'):tr('Value')" class="report-input" :aria-label="tr('Filter value')" @change="changeValue(item,($event.target as HTMLInputElement).value)"/>
        </template>
        <button type="button" class="report-remove" :aria-label="tr('Remove condition')" @click="group.children.splice(index,1)">×</button>
      </div>
    </div>
    <p v-if="!group.children.length" class="text-sm text-slate-500 mb-3">{{ tr('No conditions — show all accessible records.') }}</p>
    <div class="flex flex-wrap gap-2">
      <button type="button" class="app-action-secondary" :disabled="group.children.length>=30" @click="add">{{ tr('+ Condition') }}</button>
      <button v-if="depth<3" type="button" class="app-action-secondary" :disabled="group.children.length>=30" @click="group.children.push({logic:'all',children:[]})">{{ tr('+ Group') }}</button>
      <button v-if="depth<3 && relations?.length" type="button" class="app-action-secondary" :disabled="group.children.length>=30" @click="addRelated">{{ tr('+ Related condition') }}</button>
    </div>
  </div>
</template>
