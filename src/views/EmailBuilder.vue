<script setup lang="ts">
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
const busy = ref(false)
const error = ref('')
const active = ref<HTMLInputElement|HTMLTextAreaElement>()
const samples:Record<string,string> = {
  'recipient.firstName':'Alex','recipient.name':'Alex Meyer','recipient.email':'alex@example.org',
  'event.label':'Service plan marked final','event.date':'20 Dec 2026','service.summary':'Morning service · 20 Dec 2026',
  'calendar.summary':'Team meeting · 20 Dec 2026','person.name':'Sam Jones','flow.name':'Welcome team',
  'sermon.title':'Sample title','sermon.passage':'John 1','sermon.preacher':'Sam Jones'
}
function preview(value:string) {
  return value.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_,key:string)=>samples[key] ?? key)
}
const unknown = computed(()=> {
  const {subject,heading,body,button,footer} = fields.value
  return [subject,heading,body,button,footer].some(v=>/[{}]/.test(v.replace(/\{\{\s*([\w.]+)\s*\}\}/g,
    (token,key:string)=>props.variables.includes(key)?'':token)))
})
function choose(){
  const t = props.templates.find(row=>row.id===selected.value)
  fields.value = t ? {name:t.name,subject:t.subject,heading:t.heading,body:t.body,button:t.button,footer:t.footer,accent:t.accent} : blank()
  error.value=''
}
function insert(key:string){
  const input=active.value
  const token='{{'+key+'}}'
  if (!input) { fields.value.body += token; return }
  input.setRangeText(token,input.selectionStart??0,input.selectionEnd??0,'end')
  input.dispatchEvent(new Event('input',{bubbles:true}))
  input.focus()
}
async function save(remove=false){
  if(busy.value || (remove && !window.confirm('Delete this template?'))) return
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
    error.value=typeof detail==='string'?detail:'Check the fields and try again.'
  }finally{ busy.value=false }
}
</script>
<template>
  <button type="button" class="app-link-btn" @click="opened=!opened">Email templates</button>
  <form v-if="opened" class="rounded-xl border bg-white p-4" @submit.prevent="save()">
    <fieldset :disabled="busy" class="grid gap-5 lg:grid-cols-2">
      <div class="space-y-3">
        <label>Template<select v-model="selected" class="app-field w-full" @change="choose">
          <option :value="0">New template</option>
          <option v-for="t in templates" :key="t.id" :value="t.id">{{ t.name }}</option>
        </select></label>
        <label class="block">Name<input v-model="fields.name" required maxlength="80" class="app-field w-full"></label>
        <div class="space-y-2" @focusin="active=$event.target as HTMLInputElement">
          <label class="block">Subject<input v-model="fields.subject" required maxlength="180" class="app-field w-full"></label>
          <label class="block">Heading<input v-model="fields.heading" required maxlength="160" class="app-field w-full"></label>
          <label class="block">Message<textarea v-model="fields.body" required maxlength="6000" rows="5" class="app-field w-full"/></label>
          <label class="block">Button label<input v-model="fields.button" required maxlength="60" class="app-field w-full"></label>
          <label class="block">Footer<input v-model="fields.footer" maxlength="300" class="app-field w-full"></label>
        </div>
        <label>Accent <input v-model="fields.accent" type="color"></label>
        <p class="text-sm">Click a field, then insert a variable</p>
        <button v-for="v in variables" :key="v" type="button" class="m-1 rounded bg-sky-50 px-2 py-1 text-xs text-sky-900" @click="insert(v)">{{v}}</button>
      </div>
      <aside class="min-w-0 break-words rounded-xl bg-slate-100 p-4">
        <p class="text-xs uppercase tracking-wide">Sample preview</p>
        <p class="my-4 font-medium">{{preview(fields.subject)}}</p>
        <div class="rounded-xl border-t-4 bg-white p-6" :style="{borderColor:fields.accent}">
          <h2 class="text-2xl font-bold">{{preview(fields.heading)}}</h2>
          <p class="my-5 whitespace-pre-wrap">{{preview(fields.body)}}</p>
          <span class="inline-block rounded-md px-4 py-3 font-semibold text-white" :style="{backgroundColor:fields.accent}">{{preview(fields.button)}}</span>
          <p class="mt-6 border-t pt-4 text-sm text-slate-500">{{preview(fields.footer)}}</p>
        </div>
        <p v-if="selected" class="mt-4 text-sm">Saving updates all rules using this template.</p>
        <p v-if="unknown || error" role="alert" class="mt-4 text-red-700">{{unknown?'Use a variable from the list with double braces.':error}}</p>
        <div class="mt-4 flex flex-wrap gap-3">
          <button type="submit" class="rounded bg-sky-700 px-3 py-2 text-white disabled:opacity-50" :disabled="unknown">Save template</button>
          <button v-if="selected" type="button" @click="selected=0; fields.name+=' copy'">Duplicate</button>
          <button v-if="selected" type="button" class="text-red-700" @click="save(true)">Delete</button>
        </div>
      </aside>
    </fieldset>
  </form>
</template>
