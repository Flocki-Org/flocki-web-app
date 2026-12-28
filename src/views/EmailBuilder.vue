<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, ref } from 'vue'
import { axios } from '@/axios'

type Fields = { name:string; subject:string; heading:string; body:string; button:string; footer:string; accent:string }
const props = defineProps<{ templates: (Fields & {id:number})[]; variables:string[] }>()
const emit = defineEmits<{ saved:[id:number|null] }>()
const blank = ():Fields => ({
  name:'', subject:'{{event.label}}', heading:'Hello {{recipient.firstName}}',
  body:'{{event.label}} on {{event.date}}', button:'Open in Flocki', footer:'', accent:'#075985'
})
const fields = ref(blank())
const selected = ref(0)
const opened = ref(false)
const mobile = ref(false)
const notice = ref('')
const history = ref<{id:number; createdAt:string; snapshot:Fields}[]>([])
const blocks = computed(()=>fields.value.body.split('\n'))
const dragging = ref(-1)
function move(from:number,to:number){
  const copy=[...blocks.value]
  if(from<0 || to<0 || to>=copy.length || from>=copy.length) return
  const row=copy.splice(from,1)[0]!
  copy.splice(to,0,row)
  fields.value.body=copy.join('\n')
  dragging.value=-1
}
function edit(index:number,value?:string){
  const copy=[...blocks.value]
  if(value===undefined) copy.splice(index,1)
  else copy[index]=value.replace(/[\r\n]/g,' ')
  fields.value.body=copy.join('\n')
}
function prefix(line:string){
  return line.startsWith('## ')?'## ':line.startsWith('> ')?'> ':''
}
async function test(){
  busy.value=true
  notice.value=error.value=''
  try{
    await axios.post('/notification-rules/templates/test',fields.value)
    notice.value=tr('Test accepted by the email provider.')
  }catch(e){
    const detail=(e as {response?:{data?:{detail?:unknown}}}).response?.data?.detail
    error.value=typeof detail==='string'?detail:tr('Could not send the test.')
  }finally{ busy.value=false }
}
const busy = ref(false)
const error = ref('')
const active = ref<HTMLInputElement|HTMLTextAreaElement>()
const sampleDetails = 'Service: Morning service\nWhen: Sun, 27 Dec 2026 · 09:00–10:30\nService leader: Alex Meyer\nSermon: Grace and truth\nPassage: John 1:14\nPreacher: Sam Jones'
const samples:Record<string,string> = {
  'recipient.firstName':'Alex','recipient.name':'Alex Meyer','recipient.email':'alex@example.org',
  'event.label':'Service plan marked final','event.date':'27 Dec 2026','event.details':sampleDetails,'service.summary':'Morning service · 20 Dec 2026',
  'calendar.summary':'Team meeting · 20 Dec 2026','person.name':'Sam Jones','flow.name':'Welcome team',
  'sermon.title':'Sample title','sermon.passage':'John 1','sermon.preacher':'Sam Jones'
}
function preview(value:string) {
  return value.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_,key:string)=>samples[key] ?? key)
}
const missingDetails = computed(() => {
  const existing = [fields.value.subject, fields.value.heading, fields.value.body, fields.value.footer].map(preview).join('\n')
  return sampleDetails.split('\n').filter(line => !existing.includes(line)).join('\n')
})
const unknown = computed(()=> {
  const {subject,heading,body,button,footer} = fields.value
  return [subject,heading,body,button,footer].some(v=>/[{}]/.test(v.replace(/\{\{\s*([\w.]+)\s*\}\}/g,
    (token,key:string)=>props.variables.includes(key)?'':token)))
})
async function choose(){
  history.value=[]
  notice.value=''
  const t = props.templates.find(row=>row.id===selected.value)
  fields.value = t ? {name:t.name,subject:t.subject,heading:t.heading,body:t.body,button:t.button,footer:t.footer,accent:t.accent} : blank()
  error.value=''
  if(t){
    try{
      const response=await axios.get('/notification-rules/templates/'+t.id+'/versions')
      if(selected.value===t.id) history.value=response.data
    }catch{ error.value=tr('Could not load version history.') }
  }
}
function insert(key:string){
  const input=active.value
  const token='{{'+key+'}}'
  if (!input?.isConnected || !['INPUT','TEXTAREA'].includes(input.tagName)) { fields.value.body += token; return }
  input.setRangeText(token,input.selectionStart??0,input.selectionEnd??0,'end')
  input.dispatchEvent(new Event('input',{bubbles:true}))
  input.focus()
}
async function save(remove=false){
  if(busy.value || (remove && !window.confirm(tr('Delete this template?')))) return
  busy.value=true
  error.value=''
  const url='/notification-rules/templates'
  try{
    const id=selected.value
    if(remove) {
      await axios.delete(url+'/'+id)
      emit('saved',null)
    } else {
      const response=id ? await axios.put(url+'/'+id,fields.value) : await axios.post(url,fields.value)
      emit('saved',response.data.id)
    }
    opened.value=false
  }catch(e){
    const detail=(e as {response?:{data?:{detail?:unknown}}}).response?.data?.detail
    error.value=typeof detail==='string'?detail:tr('Check the fields and try again.')
  }finally{ busy.value=false }
}
</script>
<template>
  <button type="button" class="app-link-btn" @click="opened=!opened">{{ tr('Email templates') }}</button>
  <form v-if="opened" class="rounded-xl border bg-white p-4" @submit.prevent="save()">
    <fieldset :disabled="busy" class="grid gap-5 lg:grid-cols-2">
      <div class="space-y-3">
        <label>{{ tr('Template') }}<select v-model="selected" class="app-field w-full" @change="choose">
          <option :value="0">{{ tr('New template') }}</option>
          <option v-for="t in templates" :key="t.id" :value="t.id">{{ t.name }}</option>
        </select></label>
        <label class="block">{{ tr('Name') }}<input v-model="fields.name" required maxlength="80" class="app-field w-full"></label>
        <div class="space-y-2" @focusin="['INPUT','TEXTAREA'].includes(($event.target as HTMLElement).tagName) && (active=$event.target as HTMLInputElement)">
          <label class="block">{{ tr('Subject') }}<input v-model="fields.subject" required maxlength="180" class="app-field w-full"></label>
          <label class="block">{{ tr('Heading') }}<input v-model="fields.heading" required maxlength="160" class="app-field w-full"></label>
          <div class="rounded-xl border bg-slate-50 p-3">
            <p class="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{{ tr('Content blocks') }}</p>
            <div v-for="(line,i) in blocks" :key="i" draggable="true" class="mb-2 flex items-center gap-1"
              @dragstart="dragging=i" @dragend="dragging=-1" @dragover.prevent @drop.prevent="move(dragging,i)">
              <span class="cursor-grab text-slate-400" :title="tr('Drag to reorder')">⠿</span>
              <hr v-if="line==='---'" class="flex-1 border-slate-300">
              <textarea v-else class="app-field min-w-0 flex-1" :class="{'font-bold':prefix(line)==='## ','bg-sky-50':prefix(line)==='> '}"
                :aria-label="tr('Block ')+(i+1)" rows="2" :value="line.slice(prefix(line).length)"
                @input="edit(i,prefix(line)+($event.target as HTMLTextAreaElement).value)"/>
              <button type="button" :aria-label="tr('Move up')" @click="move(i,i-1)">↑</button>
              <button type="button" :aria-label="tr('Move down')" @click="move(i,i+1)">↓</button>
              <button type="button" :aria-label="tr('Remove block')" @click="edit(i)">×</button>
            </div>
            <div class="flex flex-wrap gap-3 text-sm font-medium text-sky-800">
              <button v-for="(start,label) in {Paragraph:'Text',Heading:'## Heading',Highlight:'> Details',Divider:'---'}"
                :key="label" type="button" @click="edit(blocks.length,start)">+ {{label}}</button>
            </div>
          </div>
          <label class="block">{{ tr('Button label') }}<input v-model="fields.button" required maxlength="60" class="app-field w-full"></label>
          <label class="block">{{ tr('Footer') }}<input v-model="fields.footer" maxlength="300" class="app-field w-full"></label>
        </div>
        <label>{{ tr('Accent') }} <input v-model="fields.accent" type="color"></label>
        <p class="text-sm">{{ tr('Click a field, then insert a variable. Relevant activity details are included automatically when the recipient can view them.') }}</p>
        <button v-for="v in variables" :key="v" type="button" class="m-1 rounded bg-sky-50 px-2 py-1 text-xs text-sky-900" @click="insert(v)">{{v}}</button>
      </div>
      <aside class="min-w-0 break-words rounded-xl bg-slate-100 p-4">
        <div class="flex items-center justify-between"><p class="text-xs uppercase tracking-wide">{{ tr('Sample preview') }}</p>
          <button type="button" class="rounded-lg bg-white px-3 py-2 text-sm" @click="mobile=!mobile">{{mobile?tr('Desktop'):tr('Mobile')}} {{ tr('preview') }}</button>
        </div>
        <p class="my-4 font-medium">{{preview(fields.subject)}}</p>
        <div class="mx-auto rounded-xl border-t-4 bg-white p-6" :style="{borderColor:fields.accent,maxWidth:mobile?'320px':'100%'}">
          <h2 class="text-2xl font-bold">{{preview(fields.heading)}}</h2>
          <div class="my-5 space-y-3">
            <template v-for="(line,i) in blocks" :key="i">
              <hr v-if="line==='---'">
              <p v-else class="whitespace-pre-line" :class="{'text-xl font-semibold':prefix(line)==='## ','rounded bg-slate-100 p-3':prefix(line)==='> '}">{{preview(line.slice(prefix(line).length))}}</p>
            </template>
            <div v-if="missingDetails" class="space-y-2">
              <h3 class="text-xl font-semibold">{{ tr('Activity details') }}</h3>
              <p class="whitespace-pre-line">{{ missingDetails }}</p>
            </div>
          </div>
          <span class="inline-block rounded-md px-4 py-3 font-semibold text-white" :style="{backgroundColor:fields.accent}">{{preview(fields.button)}}</span>
          <p class="mt-6 border-t pt-4 text-sm text-slate-500">{{preview(fields.footer)}}</p>
          <p class="mt-5 text-center text-sm text-slate-600 underline">{{ tr('Manage email preferences or unsubscribe') }}</p>
        </div>
        <p v-if="selected" class="mt-4 text-sm">{{ tr('Saving updates all rules using this template.') }}</p>
        <p v-if="unknown || error" role="alert" class="mt-4 text-red-700">{{unknown?tr('Use a variable from the list with double braces.'):error}}</p>
        <div class="mt-4 flex flex-wrap gap-3">
          <button type="submit" class="rounded bg-sky-700 px-3 py-2 text-white disabled:opacity-50" :disabled="unknown">{{ tr('Save template') }}</button>
          <button type="button" class="text-sky-800" :disabled="unknown" @click="test">{{ tr('Send test to myself') }}</button>
          <button v-if="selected" type="button" @click="selected=0; history=[]; fields.name+=' copy'">{{ tr('Duplicate') }}</button>
          <button v-if="selected" type="button" class="text-red-700" @click="save(true)">{{ tr('Delete') }}</button>
        </div>
        <p v-if="notice" role="status">{{notice}}</p>
        <details v-if="history.length" class="mt-6 rounded-lg bg-white p-3">
          <summary class="cursor-pointer font-medium">{{ tr('Version history (') }}{{history.length}})</summary>
          <div v-for="v in history" :key="v.id" class="flex justify-between border-t py-3 text-sm">
            {{v.createdAt.slice(0,16).replace('T',' ')}} {{ tr('UTC') }}
            <button type="button" class="text-sky-800" @click="fields={...v.snapshot}; notice='Loaded into editor. Save to publish a new version.'">{{ tr('Restore draft') }}</button>
          </div>
        </details>
      </aside>
    </fieldset>
  </form>
</template>
