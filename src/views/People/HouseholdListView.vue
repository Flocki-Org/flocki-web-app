<script setup lang="ts">
import { tr } from '@/i18n'
import { ref,shallowRef,computed,inject } from 'vue'
import { useRouter } from 'vue-router'
import type { AxiosInstance } from 'axios'
import type Household from '@/models/Household'
import { hasPermission } from '@/accessSession'
import { getHouseholdImageUrl } from '@/imageUtils'
import AvatarBadge from '@/components/AvatarBadge.vue'
import CachedImage from '@/components/CachedImage.vue'
import PersonAvatar from '@/components/people/PersonAvatar.vue'
import PersonSearch, {type PersonHit} from '@/components/people/PersonSearch.vue'
import AddressEntry from '@/components/AddressEntry.vue'
import {addressProblem,emptyAddress} from '@/addressForm'
import Dialog from '@/components/Widgets/Dialog.vue'
import Button from '@/components/Forms/Button.vue'
import Paginator from '@/components/Paginator.vue'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'

const api = inject<AxiosInstance>('axios')!
const router = useRouter()
const area = computed(()=>hasPermission('addresses.view'))
const profiles = computed(()=>hasPermission('people.view'))
const canCreate = computed(()=>profiles.value && area.value && hasPermission('households.create') &&
  hasPermission('addresses.create') && hasPermission('addresses.edit'))
const rows = shallowRef<Household[]>([])
const search = ref('')
const size = ref('')
const applied = ref({search:'',size:''})
const filtered = computed(()=>!!(applied.value.search || applied.value.size))
const page = ref(1)
const total = ref(0)
const loading = ref(true)
const failed = ref(false)
const expanded = ref<number[]>([])
let sequence = 0
async function load(current:number) {
  const request = ++sequence
  loading.value = true
  failed.value = false
  page.value = current
  const filters = applied.value
  try {
    const {data} = await api.get('/households',{params:{
      page:current,page_size:10,
      ...(filters.search ? {search:filters.search} : {}),
      ...(filters.size ? {member_count:Number(filters.size)} : {}),
    }})
    if(request !== sequence) return
    rows.value = data.items
    total.value = data.total
    expanded.value = []
  } catch {
    if(request === sequence) failed.value = true
  } finally {
    if(request === sequence) loading.value = false
  }
}
void load(1)
function apply() {
  applied.value = {search:search.value.trim(),size:size.value}
  void load(1)
}
function clear() {
  search.value = size.value = ''
  apply()
}
function toggle(id:number) {
  expanded.value = expanded.value.includes(id) ? expanded.value.filter(i=>i!==id) : [...expanded.value,id]
}
const title = (h:Household)=>h.name?.trim() || (h.leader?.lastName ? h.leader.lastName+' household' : 'Household #'+h.id)
const fullName = (p:{firstName?:string;lastName?:string})=>[p.firstName,p.lastName].filter(Boolean).join(' ')
const place = (h:Household)=>[...new Set([h.address?.suburb,h.address?.city].filter(Boolean))].join(', ')

const adding = ref(false)
const saving = ref(false)
const leader = ref<PersonHit>()
const others = ref<PersonHit[]>([])
const ids = computed(()=>[...(leader.value?[leader.value.id]:[]),...others.value.map(p=>p.id)])
const address = ref(emptyAddress())
const name = ref('')
const error = ref('')
let saved: {key:string;id:number}|undefined
function start() {
  saved = undefined
  leader.value = undefined
  others.value = []
  name.value = error.value = ''
  address.value = emptyAddress()
  adding.value = true
}
async function create() {
  if(!canCreate.value || !leader.value || saving.value) return
  error.value = addressProblem(address.value)
  if(error.value) return
  saving.value = true
  const key = JSON.stringify(address.value)
  const payload = {leader_id:leader.value.id,people_ids:ids.value,name:name.value.trim() || null}
  try {
    if(saved?.key !== key) {
      let id:number
      try {
        id = (await api.post('/addresses',address.value)).data.id
      } catch(e) {
        const r = (e as {response?:{status:number;data?:{id?:number}}}).response
        if(r?.status!==409 || !r.data?.id) throw e
        id = r.data.id
      }
      if(!id) throw Error(tr('Missing address'))
      saved = {key,id}
    }
    const {data} = await api.post('/households',{...payload,address_id:saved.id})
    adding.value = false
    void router.push({name:'household',params:{id:data.id}})
  } catch {
    error.value = saved?.key === key ? tr('Could not create the household. Check the members and try again.') : tr('Could not save the address. Check the details and try again.')
  } finally {saving.value = false}
}
</script>

<template>
<main class="app-page">
  <header class="app-page-header">
    <h1 class="grow">{{ tr('Households') }} <span v-if="!loading && !failed" class="rounded-full px-2 py-1 text-sm align-middle bg-sky-100 text-sky-800">{{ total }}</span></h1>
    <Button v-if="canCreate" @click="start">{{ tr('+ Add household') }}</Button>
  </header>
  <div class="app-page-section">
    <div class="app-panel directory">
      <form role="search" @submit.prevent="apply">
        <input type="search" class="app-field grow" maxlength="150" v-model="search" :aria-label="tr('Search households and members')" :placeholder="tr('Search by household or member name')">
        <select class="app-field" v-model="size" :aria-label="tr('Household size')" @change="apply">
          <option value="">{{ tr('All household sizes') }}</option>
          <option v-for="n in 5" :key="n" :value="String(n)">{{ n===5?tr('5+ people'):n===1?tr('1 person'):n+tr(' people') }}</option>
        </select>
        <button class="app-action-secondary">{{ tr('Search') }}</button>
        <button v-if="filtered" type="button" class="app-link-btn" @click="clear">{{ tr('Clear filters') }}</button>
      </form>
      <LoadingIndicator v-if="loading" :label="tr('Loading households…')" />
      <p v-else-if="failed" role="alert" class="p-6">{{ tr('Couldn’t load households.') }} <button class="app-link-btn" @click="load(page)">{{ tr('Retry') }}</button></p>
      <p v-else-if="!rows.length" class="p-8 text-center">{{ filtered?tr('No households match these filters.'):tr('No households yet.') }}</p>
      <template v-else>
        <div class="layout heading" :class="{restricted:!area}" aria-hidden="true">
          <span>{{ tr('Household') }}</span><span v-if="area">{{ tr('Suburb / city') }}</span><span>{{ tr('Members') }}</span>
        </div>
        <ul :aria-label="tr('Households')">
          <li v-for="h in rows" :key="h.id">
            <div class="layout" :class="{restricted:!area}">
              <RouterLink class="home" :to="{name:'household',params:{id:h.id}}">
                <AvatarBadge class="size-10 shrink-0 text-xs" :name="title(h)" :identity="'household:'+h.id">
                  <CachedImage v-if="getHouseholdImageUrl(h)" class="absolute inset-0 size-full object-cover" :src="getHouseholdImageUrl(h)" alt=""/>
                </AvatarBadge>
                <div><h2>{{ title(h) }}</h2><p v-if="h.leader">{{ tr('Led by') }} {{ fullName(h.leader) }}</p></div>
              </RouterLink>
              <div v-if="area" class="place">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
                {{ place(h) || tr('No area listed') }}
              </div>
              <button v-if="h.people?.length" class="members" :aria-expanded="expanded.includes(h.id!)" :aria-label="tr('Members of ')+title(h)" @click="toggle(h.id!)">
                <span class="avatars" aria-hidden="true"><PersonAvatar v-for="p in h.people.slice(0,4)" :key="p.id" :person="p"/></span>
                {{ h.people.length }} {{ h.people.length===1?'person':'people' }}
                <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m5 8 5 5 5-5"/></svg>
              </button>
              <span v-else>{{ tr('No members') }}</span>
              <RouterLink class="open" :aria-label="tr('Open ')+title(h)" :to="{name:'household',params:{id:h.id}}">›</RouterLink>
            </div>
            <div v-if="expanded.includes(h.id!)" class="roster">
              <template v-for="p in h.people" :key="p.id">
                <RouterLink v-if="profiles" :to="{name:'person',params:{id:p.id}}"><PersonAvatar :person="p"/>{{ fullName(p) }}</RouterLink>
                <span v-else><PersonAvatar :person="p"/>{{ fullName(p) }}</span>
              </template>
            </div>
          </li>
        </ul>
        <Paginator v-if="total>10" :page="page" :total-pages="Math.ceil(total/10)" :items-per-page="10" :load-page="load"/>
      </template>
    </div>
  </div>
  <Dialog v-if="adding" :show="true" is-form size="lg" :title="tr('Add household')" @close="!saving && (adding=false)" @submit="create">
    <fieldset :disabled="saving" class="min-w-0 space-y-4 text-sm">
      <label class="block"><span class="app-label">{{ tr('Household name (optional)') }}</span>
        <input class="app-field w-full" v-model="name" :placeholder="tr('Defaults to the leader’s surname')">
      </label>
      <div>
        <h3 class="app-label">{{ tr('Household leader') }}</h3>
        <div v-if="leader" class="selected"><PersonAvatar :person="leader"/>{{ fullName(leader) }}
          <button type="button" class="app-link-btn ml-auto" @click="leader=undefined">{{ tr('Change') }}</button>
        </div>
        <PersonSearch v-else inline :exclude-ids="ids" @select="leader=$event"/>
      </div>
      <div v-if="leader">
        <h3 class="app-label">{{ tr('Other members (optional)') }}</h3>
        <div class="selected" v-for="p in others" :key="p.id"><PersonAvatar :person="p"/>{{ fullName(p) }}
          <button type="button" class="app-link-btn ml-auto" @click="others=others.filter(other=>other.id!==p.id)">{{ tr('Remove') }}</button>
        </div>
        <PersonSearch inline :exclude-ids="ids" @select="others.push($event)"/>
      </div>
      <h3 class="font-semibold">{{ tr('Home address') }}</h3>
      <AddressEntry v-model="address"/>
      <p v-if="error" role="alert" class="text-rose-700">{{ error }}</p>
    </fieldset>
    <template #controls><div class="flex justify-between">
      <Button stealth :disabled="saving" @click="adding=false">{{ tr('Cancel') }}</Button>
      <Button type="submit" :disabled="!leader || saving" :show-loader="saving">{{ tr('Create household') }}</Button>
    </div></template>
  </Dialog>
</main>
</template>

<style scoped>
.directory {container-type:inline-size;font-size:14px;color:#1b3046;overflow-wrap:anywhere}
form,.home,.place,.members,.avatars,.roster,.roster > *,.selected,.open {display:flex;align-items:center;gap:10px}
form {padding:16px 20px;flex-wrap:wrap;border-bottom:1px solid #e9eef4}
form input {flex:1;min-width:0}
form select {width:auto}
form .app-action-secondary {background:#edf7ff;color:#075985;border-color:#d6eaf9}
.layout {display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr) minmax(215px,.8fr) 32px;align-items:center;gap:16px;padding:13px 22px}
.layout.restricted {grid-template-columns:1fr minmax(215px,.8fr) 32px}
.heading {background:#f7f9fc;font-size:12px;font-weight:600;color:#53667c;padding-block:11px}
.directory li {border-top:1px solid #ecf0f5}
.directory li:hover {background:#fafcfe}
.home,.open {color:inherit;text-decoration:none}
.home:hover h2,.roster a:hover {color:#076b98;text-decoration:underline}
h2 {font-size:15px;font-weight:600}
.home p {font-size:13px;color:#61758b;margin-top:3px}
.place {color:#41576e;gap:6px}
.place svg,.open {color:#7189a1;flex:none}
.members {justify-self:start;min-height:40px;font-size:13px;font-weight:500;cursor:pointer}
.members:hover,.members[aria-expanded=true] {color:#03668e}
.members[aria-expanded=true] svg {transform:rotate(180deg)}
.avatars {gap:0}
.avatars > * {box-shadow:0 0 0 2px white}
.avatars > * + * {margin-left:-7px}
.open {justify-content:center;height:36px;border-radius:8px;font-size:23px}
.open:hover {background:#e6f3fe}
.roster {padding:12px 22px;flex-wrap:wrap;background:#f5f9fd;border-top:1px solid #ebf1f7}
.roster > * {background:white;border:1px solid #dfebf3;border-radius:10px;padding:6px 12px 6px 7px;font-size:13px;text-decoration:none}
.selected {margin-bottom:6px;padding:6px 10px;background:#f6f9fc;border-radius:8px}
@container (max-width:760px) {
  .heading {display:none}
  .directory li .layout {grid-template-columns:minmax(0,1fr) 32px;gap:5px;padding:14px}
  .open {grid-column:2;grid-row:1}
  .place,.members {grid-column:1/-1;margin-left:50px;font-size:13px}
  .roster,form {padding:12px}
  form input {flex-basis:100%}
  form select {flex:1;min-width:0}
}
</style>
