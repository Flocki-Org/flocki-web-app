<script setup lang="ts">
import { formatLocale, language, tr } from '@/i18n'
import { routerKey } from 'vue-router'
import { computed, inject, onMounted, ref, watch } from 'vue'
import type { AxiosInstance } from 'axios'
import { axios as defaultAxios } from '@/axios'
import ConditionGroup from '@/components/reports/ConditionGroup.vue'
import { duplicate, format, isGroup, isRelation, type Group, type Catalogue, type Report, type Result, type Saved, type Template } from '@/components/reports/types'
import { groupTemplates, reportTypeHelp } from '@/components/reports/presentation'
const router=inject(routerKey,null)
const api=inject<AxiosInstance>('axios',defaultAxios)
const catalogue=ref<Catalogue|null>(null), saved=ref<Saved[]>([]), loading=ref(true), busy=ref(false)
const error=ref(''), notice=ref(''), query=ref(''), tab=ref<'saved'|'templates'>('saved')
const templateQuery=ref('')
const editing=ref(false), id=ref<number|null>(null), revision=ref<number|null>(null), title=ref(''), description=ref(''), favourite=ref(false)
const definition=ref<Report|null>(null), result=ref<Result|null>(null), offset=ref(0)
const dataset=computed(()=>catalogue.value?.datasets.find(d=>d.key===definition.value?.dataset))
const filtered=computed(()=>saved.value.filter(r=>[r.title,r.description].some(v=>v.toLowerCase().includes(query.value.toLowerCase()))))
const templateGroups=computed(()=>groupTemplates(catalogue.value?.templates??[],templateQuery.value))
const datasetHelp=computed(()=>dataset.value ? tr(reportTypeHelp[dataset.value.key] ?? dataset.value.grain) : '')
const fieldPicker=ref('')
const trendMax=computed(()=>Math.max(1,...(result.value?.trend||[]).flatMap(point=>[point.room_count??0,point.known_minimum??0])))
const dayLabel=(day:string)=>new Intl.DateTimeFormat(formatLocale.value,{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(day+'T00:00:00Z'))
const trendHeight=(value:number|null)=>value===null?'0%':(value/trendMax.value*100)+'%'

const needsAttendance=computed(()=>{
  const d=definition.value
  if(!d)return false
  const has=(g:Group):boolean=>g.children.some(c=>isGroup(c)?has(c):isRelation(c)?has(c.where):c.field.startsWith('attendance.'))
  return ['attendance','meetings','visitors'].includes(d.dataset)||d.columns.some(c=>c.startsWith('attendance.'))||d.sort.some(s=>s.field.startsWith('attendance.'))||d.group_by?.startsWith("attendance.")||has(d.filters)
})
const scopeMissing=computed(()=>needsAttendance.value&&!definition.value?.attendance)
function completeFilters(g:Group,nested=false):boolean {
  return (!nested||g.children.length>0) && g.children.every(c=>isGroup(c)?completeFilters(c,true):isRelation(c)?completeFilters(c.where,true):
    ['is_set','not_set'].includes(c.op)||c.value!==null&&(!Array.isArray(c.value)||c.value.length>0))
}
const filtersIncomplete=computed(()=>!!definition.value&&!completeFilters(definition.value.filters))
const exportableField=(key:string)=>key.startsWith('person.')&&!key.startsWith('person.custom.')
const exportableFilters=(g:Group):boolean=>g.children.every(c=>isGroup(c)?exportableFilters(c):!isRelation(c)&&exportableField(c.field))
const canExport=computed(()=>catalogue.value?.can_export && definition.value?.dataset==='people' && !definition.value.attendance && !definition.value.group_by && definition.value.columns.every(exportableField) && definition.value.sort.every(s=>exportableField(s.field)) && exportableFilters(definition.value.filters))
function selectSeries(raw:string){
  if(!definition.value)return
  const series_id=Number(raw)
  definition.value.attendance=series_id?{days:42,min_meetings:4,consecutive:3,...(definition.value.attendance||{}),series_id}:null
}
async function indexAttendance(){
  if(busy.value)return
  busy.value=true; error.value='';notice.value=''
  try{const {data}=await api.post('/reports/attendance/backfill')
    notice.value=data.may_have_more?(tr('Prepared ')+data.processed+' registers. Continue preparing history.'):tr('Available attendance history indexed. Run the report again.')
  }catch(e){error.value=safeError(e)}finally{busy.value=false}
}
const safeError=(e:unknown)=> {
  const status=(e as {response?:{status?:number}})?.response?.status
  return status===403?tr('You do not have access to this report.'):status===409?tr('This report changed. Return to the library and reopen it.'):status===422?tr('Check the selected fields, filter values and report limits.'):status===429?tr('Reports are busy. Try again shortly.'):tr('The report could not be loaded. Please try again.')
}
async function load() {
  loading.value=true; error.value=''
  try {
    const [c,r]=await Promise.all([api.get<Catalogue>('/reports/catalogue'),api.get<Saved[]>('/reports')])
    catalogue.value=c.data; saved.value=r.data
    const reportId = router?.currentRoute.value.query.report
    const requested = saved.value.find(r => r.available && String(r.id) === reportId)
    if (requested) {
      open(requested)
      await run()
    }
    if(!saved.value.length) tab.value='templates'
  } catch(e){error.value=safeError(e)} finally{loading.value=false}
}
onMounted(load)
watch(definition,()=>{result.value=null;offset.value=0},{deep:true})
function open(report?:Saved|Template, copy=false){
  if(report && !report.definition) return
  const first=catalogue.value?.datasets[0]; if (!first) return
  editing.value=true;error.value='';notice.value='';result.value=null;offset.value=0
  const previous=report && 'id' in report ? report : null
  id.value=copy?null:previous?.id??null; revision.value=copy?null:previous?.revision??null
  title.value=report ? report.title+(copy?' (copy)':'') : ''
  description.value=report?.description??'';favourite.value=!copy && (previous?.favourite??false)
  definition.value=report?.definition?duplicate(report.definition):{schema_version:1,dataset:first.key,columns:[...first.defaults],filters:{logic:'all',children:[]},sort:[]}
}
function changeDataset(event:Event){
  const select=event.target as HTMLSelectElement
  const key=select.value
  const d=catalogue.value?.datasets.find(d=>d.key===key)
  if(!d||!definition.value||key===definition.value.dataset)return
  if(!window.confirm(tr('Change report type? Existing conditions and columns will be replaced.'))){
    select.value=definition.value.dataset
    return
  }
  definition.value={schema_version:1,dataset:key,columns:[...d.defaults],filters:{logic:'all',children:[]},sort:[]}
}
function addColumn(){if(definition.value && fieldPicker.value && !definition.value.columns.includes(fieldPicker.value)){definition.value.columns.push(fieldPicker.value);fieldPicker.value=''}}
function moveColumn(i:number,delta:number){const cols=definition.value?.columns;if(!cols)return;const other=i+delta;if(other<0||other>=cols.length)return;[cols[i],cols[other]]=[cols[other]!,cols[i]!]}
async function run(at=0,sameRun=false){
  if(!definition.value||busy.value||scopeMissing.value||filtersIncomplete.value)return
  const token=sameRun?result.value?.run_token:undefined
  busy.value=true;error.value='';notice.value='';result.value=null
  try{result.value=(await api.post<Result>('/reports/run',{definition:duplicate(definition.value),offset:at,limit:50,...(token?{run_token:token}:{})})).data;offset.value=at}
  catch(e){error.value=safeError(e)}finally{busy.value=false}
}
async function save(){
  if(!definition.value||!title.value.trim()||busy.value||scopeMissing.value||filtersIncomplete.value)return
  busy.value=true;error.value=''
  try{
    const payload={title:title.value,description:description.value,definition:duplicate(definition.value),favourite:favourite.value,revision:revision.value}
    const response=id.value?await api.put<Saved>('/reports/'+id.value,payload):await api.post<Saved>('/reports',payload)
    id.value=response.data.id;revision.value=response.data.revision
    saved.value=[response.data,...saved.value.filter(r=>r.id!==id.value)];notice.value=tr('Report saved')
  }catch(e){error.value=safeError(e)}finally{busy.value=false}
}
async function remove(report:Saved){
  if(!window.confirm(tr('Delete this saved report?'))||busy.value)return
  busy.value=true;error.value=''
  try{await api.delete('/reports/'+report.id);saved.value=saved.value.filter(r=>r.id!==report.id)}catch(e){error.value=safeError(e)}finally{busy.value=false}
}
async function exportCsv(translated = false){
  if(!definition.value||busy.value||!canExport.value)return
  busy.value=true;error.value=''
  try{const response=await api.post(translated ? '/reports/export?translated=true' : '/reports/export',duplicate(definition.value),{responseType:'blob'})
    const url=URL.createObjectURL(response.data);const a=document.createElement('a');a.href=url;a.download='flocki-report.csv';a.click();URL.revokeObjectURL(url)
  }catch(e){error.value=safeError(e)}finally{busy.value=false}
}
function back(){editing.value=false;definition.value=null;result.value=null;error.value='';notice.value='';tab.value='saved'}
</script>
<template>
  <main class="app-page reporting-page">
    <header class="app-page-header">
      <div class="min-w-0">
        <button v-if="editing" class="text-sm text-sky-700 font-medium mb-2" type="button" :disabled="busy" @click="back">{{ tr('← Reports') }}</button>
        <h1>{{ editing ? (title || tr('New report')) : tr('Reports') }}</h1>
        <p class="text-sm text-slate-500 mt-2">{{ editing ? dataset?.grain : tr('Explore your church data, find follow-ups and save reusable reports.') }}</p>
      </div>
      <div class="flex gap-2 flex-wrap">
        <button v-if="!editing && catalogue" type="button" class="app-action-primary" @click="open()">{{ tr('+ New report') }}</button>
        <template v-if="editing">
          <button v-if="catalogue?.can_create" class="app-action-secondary" type="button" :disabled="busy||scopeMissing||filtersIncomplete||!title.trim()||!definition?.columns.length" @click="save">{{ id?tr('Save changes'):tr('Save report') }}</button>
          <button class="app-action-primary" type="button" :disabled="busy||scopeMissing||filtersIncomplete||!definition?.columns.length" @click="run()">{{ busy?tr('Working…'):tr('Run report') }}</button>
        </template>
      </div>
    </header>
    <div class="app-page-section">
      <p v-if="error" class="rounded-lg bg-red-50 p-3 text-sm text-red-800 mb-4" role="alert">{{ error }} <button v-if="!catalogue" class="underline" @click="load">{{ tr('Retry') }}</button></p>
      <p v-if="notice" class="rounded-lg bg-green-50 p-3 text-sm text-green-800 mb-4" role="status">{{ notice }}</p>
      <p v-if="loading" role="status" class="text-slate-500">{{ tr('Loading reports…') }}</p>
      <template v-else-if="catalogue && !editing">
        <div class="flex flex-wrap gap-2 items-center mb-5">
          <button type="button" class="report-tab" :class="{selected:tab==='saved'}" @click="tab='saved'">{{ tr('My reports') }} <span>{{ saved.length }}</span></button>
          <button type="button" class="report-tab" :class="{selected:tab==='templates'}" @click="tab='templates'">{{ tr('Templates') }}</button>
          <input v-if="tab==='saved'" v-model="query" class="report-input ml-auto" :aria-label="tr('Search saved reports')" :placeholder="tr('Search reports')"/>
          <input v-else v-model="templateQuery" type="search" class="report-input report-template-search ml-auto" :aria-label="tr('Search templates')" :placeholder="tr('Search templates')"/>
        </div>
        <div v-if="tab==='templates'" class="report-panel report-template-list">
          <p v-if="!templateGroups.length" class="text-center py-8 text-slate-500" role="status">{{templateQuery.trim()?tr('No templates match your search.'):tr('No report templates are available.')}}</p>
          <section v-for="group in templateGroups" :key="group.label" class="report-template-group">
            <h2 class="report-template-heading">{{group.label}}</h2>
            <button v-for="template in group.templates" :key="template.key" class="report-template-row" type="button" :aria-label="template.title" :aria-describedby="'template-description-'+template.key" @click="open(template)">
              <svg class="report-template-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h7l5 5v13H5V3h2zm7 0v6h5M9 17v-3m3 3v-5m3 5v-2"/></svg>
              <span class="report-template-text">
                <span class="report-template-title">{{template.title}}</span>
                <span :id="'template-description-'+template.key" class="report-template-description">{{template.description}}</span>
              </span>
              <svg class="report-template-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
            </button>
          </section>
        </div>
        <div v-else class="report-panel">
          <div v-if="!filtered.length" class="text-center py-8 text-slate-500"><p>{{ query?tr('No matching reports.'):tr('You have no saved reports yet.') }}</p><button v-if="!query" class="app-action-secondary mt-3" @click="tab='templates'">{{ tr('Browse templates') }}</button></div>
          <div v-for="report in filtered" :key="report.id" class="saved-row">
            <div class="min-w-0"><h2 class="font-semibold">{{ report.favourite?'★ ':'' }}{{ report.title }}</h2><p class="text-sm text-slate-500">{{ report.available?report.description||catalogue.datasets.find(d=>d.key===report.definition?.dataset)?.label:tr('Needs review — source fields or permissions changed') }}</p></div>
            <div class="flex gap-2 flex-wrap"><button class="app-action-secondary" :disabled="!report.available" @click="open(report)">{{ tr('Open') }}</button><button v-if="catalogue.can_create" class="app-action-secondary" :disabled="!report.available" @click="open(report,true)">{{ tr('Duplicate') }}</button><button v-if="catalogue.can_create" class="app-action-secondary" :disabled="busy" @click="remove(report)">{{ tr('Delete') }}</button></div>
          </div>
        </div>
      </template>
      <template v-else-if="definition && dataset">
        <div class="report-builder">
          <fieldset class="report-config" :disabled="busy">
            <section class="report-panel space-y-3">
              <h2 class="font-semibold text-slate-800">{{ tr('Report details') }}</h2>
              <label class="report-label">{{ tr('Report name') }}<input v-model="title" class="report-input" maxlength="120" :placeholder="tr('e.g. People needing follow-up')"/></label>
              <label class="report-label">{{ tr('Description') }}<textarea v-model="description" class="report-input" rows="2" maxlength="500" /></label>
              <div class="report-label">
                <label for="report-type">{{ tr('Report type') }}</label>
                <select id="report-type" :value="definition.dataset" class="report-input" aria-describedby="report-type-help" @change="changeDataset"><option v-for="d in catalogue?.datasets" :key="d.key" :value="d.key">{{d.label}}</option></select>
                <p id="report-type-help" class="report-type-help">{{datasetHelp}}</p>
              </div>
              <label class="text-sm flex items-center gap-2"><input v-model="favourite" type="checkbox"/> {{ tr('Favourite') }}</label>
            </section>
            <section v-if="catalogue?.attendance_series?.length && ['people','attendance','meetings','visitors'].includes(definition.dataset)" class="report-panel space-y-3">
              <h2 class="font-semibold text-slate-800">{{ tr('Attendance scope') }}</h2>
              <p class="text-sm text-slate-500">{{ tr('Choose the actual event series and time window. Person-level absence reports use the eligible population for that series.') }}</p>
              <label class="report-label">{{ tr('Event series') }}<select class="report-input" :value="definition.attendance?.series_id||''" @change="selectSeries(($event.target as HTMLSelectElement).value)"><option value="">{{ tr('Choose event series') }}</option><option v-for="series in catalogue.attendance_series" :key="series.id" :value="series.id">{{series.label}}</option></select></label>
              <div v-if="definition.attendance" class="grid grid-cols-2 gap-2">
                <label class="report-label">{{ tr('Last days') }}<input v-model.number="definition.attendance.days" type="number" min="1" max="365" class="report-input"/></label>
                <label v-if="!['meetings','visitors'].includes(definition.dataset)" class="report-label">{{ tr('Minimum named registers') }}<input v-model.number="definition.attendance.min_meetings" type="number" min="1" max="52" class="report-input"/></label>
                <label v-if="!['meetings','visitors'].includes(definition.dataset)" class="report-label">{{ tr('Recent meeting count') }}<input v-model.number="definition.attendance.consecutive" type="number" min="1" max="12" class="report-input"/></label>
              </div>
              <p v-if="scopeMissing" class="text-sm font-medium text-amber-800">{{ tr('Select a series to run attendance conditions.') }}</p>
              <button v-if="catalogue.can_create" class="app-action-secondary" type="button" :disabled="busy" @click="indexAttendance">{{ tr('Prepare attendance history') }}</button>
            </section>
            <section class="report-panel"><h2 class="font-semibold text-slate-800 mb-3">{{ tr('Filters') }}</h2><ConditionGroup :group="definition.filters" :fields="dataset.fields" :depth="1" :relations="dataset.relations"/><p v-if="filtersIncomplete" class="text-sm text-amber-800 mt-3" role="status">{{ tr('Choose a value for each condition and complete empty filter groups.') }}</p></section>
            <section class="report-panel space-y-3">
              <h2 class="font-semibold text-slate-800">{{ tr('Columns and sorting') }}</h2>
              <div v-for="(key,i) in definition.columns" :key="key" class="report-column"><span>{{dataset.fields.find(f=>f.key===key)?.label||key}}</span><div class="flex gap-1"><button class="report-small" :disabled="i===0" @click="moveColumn(i,-1)" :aria-label="tr('Move column up')">↑</button><button class="report-small" :disabled="i===definition.columns.length-1" @click="moveColumn(i,1)" :aria-label="tr('Move column down')">↓</button><button class="report-small" :disabled="definition.columns.length===1" @click="definition.columns.splice(i,1)" :aria-label="tr('Remove column')">×</button></div></div>
              <div class="flex gap-2"><select v-model="fieldPicker" class="report-input flex-1 min-w-0" :aria-label="tr('Add result column')"><option value="">{{ tr('Choose field') }}</option><option v-for="f in dataset.fields.filter(f=>!definition!.columns.includes(f.key))" :key="f.key" :value="f.key">{{ f.label }}</option></select><button class="app-action-secondary" :disabled="!fieldPicker||definition.columns.length>=20" @click="addColumn">{{ tr('Add') }}</button></div>
              <div v-for="(sort,i) in definition.sort" :key="i" class="flex gap-2"><select v-model="sort.field" class="report-input flex-1 min-w-0" :aria-label="tr('Sort field')"><option v-for="f in dataset.fields.filter(f=>f.type!=='multi')" :key="f.key" :value="f.key">{{ f.label }}</option></select><select v-model="sort.direction" class="report-input" :aria-label="tr('Sort direction')"><option value="asc">{{ tr('Ascending') }}</option><option value="desc">{{ tr('Descending') }}</option></select><button class="report-small" @click="definition.sort.splice(i,1)" :aria-label="tr('Remove sort')">×</button></div>
              <button v-if="definition.sort.length<3" class="app-action-secondary" @click="definition.sort.push({field:dataset.fields.find(f=>f.type!=='multi')!.key,direction:'asc'})">{{ tr('+ Sort') }}</button>
              <label class="report-label">{{ tr('Summarize by') }}<select v-model="definition.group_by" class="report-input"><option :value="null">{{ tr('No grouping') }}</option><option v-for="f in dataset.fields.filter(f=>f.type!=='multi')" :key="f.key" :value="f.key">{{f.label}}</option></select></label>
            </section>
          </fieldset>
          <section class="report-panel result-panel">
            <div class="flex flex-wrap gap-3 items-center justify-between mb-4"><div><h2 class="font-semibold text-slate-800">{{ tr('Results') }}</h2><p v-if="result" class="text-xs text-slate-500 mt-1">{{ tr('Updated') }} {{ new Date(result.as_of).toLocaleTimeString(formatLocale) }} · {{result.grain}}</p></div><button v-if="canExport" class="app-action-secondary" :disabled="busy||!result" @click="exportCsv()">{{ tr('Export CSV') }}</button>
              <button v-if="canExport && language !== 'en'" class="app-action-secondary" :disabled="busy||!result" @click="exportCsv(true)">{{ tr('Translated CSV') }}</button></div>
            <div v-if="busy" role="status" class="text-slate-500 p-6">{{ tr('Working…') }}</div>
            <div v-else-if="!result" class="empty-preview"><h3 class="font-semibold">{{ tr('Preview your report') }}</h3><p class="text-sm text-slate-500">{{ tr('Set the conditions and columns, then run the report.') }}</p><button class="app-action-primary" :disabled="scopeMissing||filtersIncomplete" @click="run()">{{ tr('Run report') }}</button></div>
            <template v-else>
              <p v-for="warning in result.warnings" :key="warning" class="rounded-lg p-3 mb-3 bg-amber-50 text-amber-900 text-sm">{{warning}}</p>
              <div v-if="result.trend?.length" class="report-trend mb-5">
                <h3 class="font-semibold text-sm">{{ tr('Attendance by meeting') }}</h3>
                <p class="text-xs text-slate-500 mt-1">{{ tr('Room headcount and recorded minimum are separate measures, not added together. Unknown values are shown as —.') }}</p>
                <div class="trend-legend" :aria-label="tr('Chart legend')"><span><i class="trend-room"></i> {{ tr('Room headcount') }}</span><span><i class="trend-minimum"></i> {{ tr('Known minimum') }}</span></div>
                <div class="trend-scroll" tabindex="0" :aria-label="tr('Attendance chart, scroll to view meetings')">
                  <div class="trend-plot" :style="{minWidth:Math.max(290,result.trend.length*76)+'px'}">
                    <div v-for="point in result.trend" :key="point.key" class="trend-meeting" :title="point.date+' · '+point.coverage">
                      <div class="trend-bars">
                        <div v-for="metric in ([{key:'room_count',label:'Room headcount',css:'trend-room'},{key:'known_minimum',label:'Known minimum',css:'trend-minimum'}] as const)" :key="metric.key" class="trend-bar-slot">
                          <div v-if="point[metric.key]!==null && point[metric.key]!==undefined" :class="['trend-bar',metric.css,{'trend-zero':point[metric.key]===0}]" :style="{height:trendHeight(point[metric.key])}" :aria-label="metric.label+': '+point[metric.key]"></div>
                          <span v-else class="trend-unknown" :aria-label="metric.label+tr(' not recorded')">—</span>
                          <span v-if="point[metric.key]!==null && point[metric.key]!==undefined" class="trend-value">{{point[metric.key]}}</span>
                        </div>
                      </div>
                      <span class="trend-date">{{dayLabel(point.date)}}</span>
                      <span v-if="point.coverage!=='published'" class="trend-status">{{point.coverage}}</span>
                    </div>
                  </div>
                </div>
              </div>
              <div v-if="result.summary?.groups.length" class="report-summary mb-5">
                <h3 class="font-medium text-sm mb-3">{{ tr('Count by') }} {{result.summary.field.label}}</h3>
                <div v-for="item in result.summary.groups" :key="String(item.value)" class="summary-row"><span class="summary-label">{{format(item.value,result.summary.field)}}</span><div class="summary-bar"><div :style="{width:(item.count / Math.max(...result.summary.groups.map(x=>x.count))*100)+'%'}"></div></div><span class="text-sm text-slate-600">{{item.count}}</span></div>
                <p v-if="result.summary.truncated" class="text-xs text-slate-500 mt-2">{{ tr('Showing the 20 largest groups.') }}</p>
              </div>
              <p v-if="!result.rows.length" class="py-8 text-center text-slate-500">{{ tr('No accessible records match these conditions.') }}</p>
              <template v-else>
                <div class="report-table-wrap"><table class="report-table"><thead><tr><th v-for="col in result.columns" :key="col.key">{{col.label}}</th><th v-if="result.rows.some(r=>r.link)"><span class="sr-only">{{ tr('Open') }}</span></th></tr></thead><tbody><tr v-for="row in result.rows" :key="row.key"><td v-for="col in result.columns" :key="col.key">{{format(row.cells[col.key],col)}}</td><td v-if="row.link"><RouterLink class="text-sky-700 font-medium" :to="row.link">{{ tr('Open') }}</RouterLink></td></tr></tbody></table></div>
                <div class="flex flex-wrap items-center gap-3 justify-between mt-4 text-sm"><span class="text-slate-500">{{ tr('Showing') }} {{offset+1}}–{{offset+result.rows.length}}<span v-if="result.next_offset!==null"> {{ tr('· more results') }}</span></span><div class="flex gap-2"><button class="app-action-secondary" :disabled="offset===0" @click="run(Math.max(0,offset-50),true)">{{ tr('Previous') }}</button><button class="app-action-secondary" :disabled="result.next_offset===null" @click="run(result.next_offset!,true)">{{ tr('Next') }}</button></div></div>
              </template>
            </template>
          </section>
        </div>
      </template>
    </div>
  </main>
</template>
<style src="./reporting.css"></style>
