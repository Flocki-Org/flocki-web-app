<script setup lang="ts">
import { formatLocale, tr } from '@/i18n'
import { computed, onMounted, onUnmounted, ref, watch, nextTick } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { axios } from '@/axios'
import { hasPermission } from '@/accessSession'
import { currentTenant } from '@/tenantBootstrap'
import { tenantBrowserOrigin } from '@/tenantHost'
import ChurchSite from './ChurchSite.vue'
import { menuState, preview, singlePage, type Draft, type Editor } from './site'

const state = ref<Editor>()
const draft = computed(() => state.value?.draft)
const before = ref('')
const dirty = computed(() => !!draft.value && before.value !== JSON.stringify(draft.value))
const busy = ref(false),
  error = ref(''),
  notice = ref(''),
  mobile = ref(false),
  large = ref(false)
const tabs = ['Settings', 'Design', 'Pages', 'Calendar', 'Sermons', 'Media', 'History']
const tab = ref(tabs[0])
const themeOptions = [
  {
    name: 'Grace',
    style: 'Warm · understated',
    primary: '#193550',
    accent: '#d8eaff',
  },
  {
    name: 'Foundation',
    style: 'Editorial · serif',
    primary: '#202e3b',
    accent: '#e8e2d5',
  },
  {
    name: 'Gather',
    style: 'Modern · rounded',
    primary: '#162e45',
    accent: '#b9def8',
  },
] as const
const selected = ref('home'),
  target = ref('home')
const page = computed(() => draft.value?.pages.find((p) => p.slug === selected.value))
const panel = ref<HTMLElement>()
const serviceId = ref(0),
  sermonId = ref(0)
const eventsPage = computed(() => draft.value?.pages.find((p) => p.slug === 'events'))
const assets = ref<Record<number, string>>({})
const image = (id: number) => assets.value[id]
const canPublish = computed(() => hasPermission('website.publish'))
const example = computed(() => {
  const data = preview(
    draft.value,
    state.value.schedule,
    state.value.publicEvents,
    state.value.regularServices,
  )
  if (hasPermission('sermons.view'))
    data.sermons = data.sermons.filter((s) => state.value.sermons.some((m) => m.source === s.source))
  return data
})
const live = computed(() =>
  state.value.mode === 'hosted'
    ? tenantBrowserOrigin(currentTenant()?.slug) + '/web'
    : state.value.mode === 'external'
      ? state.value.external
      : null,
)
const services = computed(() =>
  state.value.events.filter((e) => !draft.value.listings.some((x) => x.source === e.source)),
)
const sermons = computed(() =>
  state.value.sermons.filter((e) => !draft.value.messages.some((x) => x.source === e.source)),
)
const pending = new Set<number>()
let disposed = false
async function loadImage(id: number) {
  if (!id || image(id) || pending.has(id)) return
  pending.add(id)
  try {
    const res = await axios.get('/website/images/' + id, {
      responseType: 'blob',
    })
    if (!disposed) assets.value[id] = URL.createObjectURL(res.data)
  } catch {
    error.value = tr('An image could not be loaded.')
  } finally {
    pending.delete(id)
  }
}
watch(
  () =>
    draft.value
      ? [
          draft.value.logo,
          ...draft.value.pages.map((p) => p.image),
          ...draft.value.listings.map((e) => e.image),
        ]
      : [],
  (ids) => ids.forEach((id) => void loadImage(id)),
)
function prevent(e: BeforeUnloadEvent) {
  if (dirty.value) e.preventDefault()
}
onUnmounted(() => {
  disposed = true
  window.removeEventListener('beforeunload', prevent)
  Object.values(assets.value).forEach((url) => URL.revokeObjectURL(url))
})
onBeforeRouteLeave(() => !dirty.value || confirm(tr('Discard your unsaved website edits?')))

async function run(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    await action()
  } catch (err) {
    const detail = (
      err as {
        response?: {
          data?: { detail?: string | { loc: string[]; msg: string }[] }
        }
      }
    ).response?.data?.detail
    error.value = Array.isArray(detail)
      ? detail.map((e) => e.loc.slice(1).join(' ') + ' – ' + e.msg).join('. ')
      : detail || tr('Could not reach the website editor. Please retry.')
  } finally {
    busy.value = false
  }
}
async function load() {
  const { data } = await axios.get<Editor>('/website')
  state.value = data
  before.value = JSON.stringify(data.draft)
}
onMounted(() => {
  window.addEventListener('beforeunload', prevent)
  void run(load)
})
async function save() {
  const payload = JSON.parse(JSON.stringify(draft.value)) as Draft
  payload.external ||= null
  payload.pages.forEach((p) => (p.link ||= null))
  payload.listings.forEach((e) => (e.link ||= null))
  payload.messages.forEach((m) => {
    m.video ||= null
    m.day ||= null
  })
  payload.social = payload.social.filter(Boolean)
  const { data } = await axios.put('/website', payload, {
    params: { revision: state.value.revision },
  })
  state.value.revision = data.revision
  before.value = JSON.stringify(draft.value)
  notice.value = tr('Draft saved. Your live site is unchanged.')
}
function publish(disable = false) {
  if (
    !confirm(
      disable
        ? tr('Remove the live website link and take the hosted site offline? Your draft will be kept.')
        : draft.value.mode === 'external'
          ? tr('Use this external link and take any hosted site offline?')
          : tr('Publish the visible pages, selected listings and images for everyone?'),
    )
  )
    return
  void run(async () => {
    if (!disable || draft.value.mode === 'disabled') await save()
    const { data } = await axios.post('/website/' + (disable ? 'unpublish' : 'publish'), null, {
      params: { revision: state.value.revision },
    })
    state.value.revision = data.revision
    state.value.mode = disable ? 'disabled' : draft.value.mode
    state.value.external = draft.value.external
    if (!dirty.value) await load()
    notice.value = disable ? tr('Website offline.') : tr('Website published.')
  })
}
async function navigate(slug: string) {
  target.value = slug
  await nextTick()
  const el = panel.value?.querySelector<HTMLElement>('section[id="' + slug + '"]')
  if (panel.value)
    panel.value.scrollTop = el
      ? el.getBoundingClientRect().top - panel.value.getBoundingClientRect().top + panel.value.scrollTop
      : 0
  if (slug === 'home' && panel.value) panel.value.scrollTop = 0
}
function enable(slug: string) {
  draft.value.pages.find((p) => p.slug === slug)!.enabled = true
  void navigate(slug)
}
function move(i: number, offset: number) {
  const list = draft.value.pages
  list.splice(i + offset, 0, ...list.splice(i, 1))
}
function addService() {
  const e = services.value.find((x) => x.source === serviceId.value)
  if (!e) return
  draft.value.listings.push({
    source: e.source,
    title: e.title,
    kind: 'services',
    details: '',
    link: null,
    image: null,
  })
  enable('visit')
  serviceId.value = 0
}
function addSermon() {
  const m = sermons.value.find((x) => x.source === sermonId.value)
  if (!m) return
  draft.value.messages.unshift({ ...m })
  sermonId.value = 0
  enable('sermons')
}
function upload(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const body = new FormData()
  body.append('file', file)
  input.value = ''
  void run(async () => {
    const { data } = await axios.post('/website/images', body)
    state.value.images.unshift(data)
    await loadImage(data.id)
    if (tab.value === 'Pages') {
      page.value.image = data.id
      if (page.value.slug === 'home') draft.value.heroStyle ??= 'panoramic'
    }
    if (tab.value === 'Design') draft.value.logo = data.id
    notice.value = tr('Image added to website media.')
  })
}
function restore(version: number) {
  if (dirty.value && !confirm(tr('Replace unsaved edits with this version?'))) return
  void run(async () => {
    state.value.draft = (await axios.get('/website/history/' + version)).data
    selected.value = target.value = 'home'
    tab.value = 'Settings'
    notice.value = tr('Loaded a previous version into the editor. Save or publish when ready.')
  })
}
function applyTheme(t: (typeof themeOptions)[number]) {
  draft.value.layout ??= singlePage(draft.value) ? 'single' : 'pages'
  Object.assign(draft.value, {
    theme: t.name,
    primary: t.primary,
    accent: t.accent,
    font: 'Theme',
  })
  navigate('home')
}
function changeLayout(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (value !== 'single' && value !== 'pages') return
  draft.value.layout = value
  void navigate('home')
}
function selectPage(p: Draft['pages'][number]) {
  selected.value = p.slug
  navigate(p.enabled ? p.slug : 'home')
}
</script>
<template>
  <main class="app-page px-main-lr builder">
    <div class="row top">
      <div>
        <h1>{{ tr('Website') }}</h1>
        <a v-if="state && live" :href="live" target="_blank" rel="noopener">{{ live }} ↗</a
        ><span v-else-if="state">{{ tr('Offline') }}</span>
      </div>
      <div v-if="draft" class="row">
        <small v-if="dirty">{{ tr('Unsaved edits') }}</small>
        <button :disabled="busy" @click="run(save)">{{ tr('Save draft') }}</button>
        <button
          v-if="canPublish && live && draft.mode !== 'disabled'"
          :disabled="busy"
          @click="publish(true)"
        >
          {{ tr('Unpublish') }}
        </button>
        <button v-if="canPublish" class="solid" :disabled="busy" @click="publish(draft.mode === 'disabled')">
          {{
            draft.mode === 'disabled'
              ? tr('Disable website')
              : draft.mode === 'external'
                ? tr('Use external link')
                : tr('Publish')
          }}
        </button>
      </div>
    </div>
    <p v-if="error" role="alert">{{ error }} <button v-if="!draft" @click="run(load)">{{ tr('Retry') }}</button></p>
    <p v-else-if="busy || notice" role="status">
      {{ busy ? tr('Working…') : notice }}
    </p>
    <div v-if="draft" class="work" :class="{ wide: large || draft.mode !== 'hosted' }">
      <fieldset v-show="!large" :disabled="busy" class="settings">
        <div class="row tabs">
          <button
            v-for="item in tabs.filter((t) => draft.mode === 'hosted' || ['Settings', 'History'].includes(t))"
            :key="item"
            :aria-pressed="item === tab"
            @click="tab = item"
          >
            {{ tr(item) }}
          </button>
        </div>
        <template v-if="tab === 'Settings'">
          <h2>{{ tr('Church website') }}</h2>
          <label
            >{{ tr('Website type') }}<select v-model="draft.mode">
              <option value="disabled">{{ tr('No website') }}</option>
              <option value="external">{{ tr('Use an existing website') }}</option>
              <option value="hosted">{{ tr('Build with Flocki') }}</option>
            </select></label
          >
          <label v-if="draft.mode === 'external'"
            >{{ tr('Website URL') }}<input v-model="draft.external" type="url" placeholder="https://example.org"
          /></label>
          <p v-if="draft.mode !== 'hosted'">
            {{ tr('Your Flocki pages and images will be kept. Saving a draft does not change the live website.') }}
          </p>
          <template v-else>
            <label>{{ tr('Church name') }}<input v-model="draft.name" maxlength="180" /></label>
            <label>{{ tr('Search description') }}<textarea v-model="draft.description" maxlength="180" /></label>
            <label>{{ tr('Public address · Visit and Contact') }}<input v-model="draft.address" /></label>
            <label>{{ tr('Public phone') }}<input v-model="draft.phone" /></label>
            <label>{{ tr('Public email') }}<input v-model="draft.email" type="email" /></label>
            <label v-for="(_, i) in draft.social" :key="i"
              >{{ tr('Social link') }} {{ i + 1 }}<input v-model="draft.social[i]" placeholder="https://…"
            /></label>
            <button v-if="draft.social.length < 6" @click="draft.social.push('')">{{ tr('Add social link') }}</button>
            <p>{{ tr('Only share contact details intended for everyone. Empty pages are hidden automatically.') }}</p>
          </template></template
        >
        <template v-if="tab === 'Design'">
          <h2>{{ tr('Choose a theme') }}</h2>
          <button
            v-for="t in themeOptions"
            :key="t.name"
            class="theme"
            :aria-pressed="draft.theme === t.name"
            @click="applyTheme(t)"
          >
            <i :style="{ background: t.primary, borderColor: t.accent }" /><b>{{ t.name }}</b>
            {{ t.style }}
          </button>
          <div class="row">
            <label>{{ tr('Primary') }}<input v-model="draft.primary" type="color" /></label
            ><label>{{ tr('Accent') }}<input v-model="draft.accent" type="color" /></label>
          </div>
          <label
            >{{ tr('Heading font') }}<select v-model="draft.font">
              <option
                v-for="f in [
                  'Theme',
                  'Manrope',
                  'DM Sans',
                  'Newsreader',
                  'Plus Jakarta Sans',
                  'Georgia',
                  'Arial',
                  'Verdana',
                ]"
                :key="f"
              >
                {{ f }}
              </option>
            </select></label
          >
          <label
            >{{ tr('Logo and favicon') }}<select v-model="draft.logo">
              <option :value="null">{{ tr('No logo') }}</option>
              <option v-for="img in state.images" :key="img.id" :value="img.id">
                {{ img.name }}
              </option>
            </select></label
          >
          <label v-if="draft.logo"
            ><input type="checkbox" v-model="draft.lockup" /> {{ tr('Logo already includes the church name') }}</label
          >
        </template>
        <template v-if="tab === 'Pages'">
          <h2>{{ tr('Pages and navigation') }}</h2>
          <p>{{ tr('Choose what visitors can see and what appears in the top menu. Use the arrows to reorder.') }}</p>
          <label
            >{{ tr('Site structure') }}
            <select :value="singlePage(draft) ? 'single' : 'pages'" @change="changeLayout">
              <option value="single">{{ tr('One page (menu jumps to sections)') }}</option>
              <option value="pages">{{ tr('Multiple pages (menu opens separate pages)') }}</option>
            </select>
          </label>
          <div v-for="(p, i) in draft.pages" :key="p.slug" class="row order">
            <input
              v-model="p.enabled"
              :aria-label="tr('Show ') + p.label"
              type="checkbox"
              :disabled="!i"
              @change="navigate(p.enabled ? p.slug : 'home')"
            />
            <button :aria-pressed="selected === p.slug" @click="selectPage(p)">
              <span>{{ p.label || p.slug }}</span>
              <small>{{ menuState(p, example) }}</small>
            </button>
            <button v-if="i" :disabled="i === 1" :aria-label="tr('Move ') + p.label + tr(' up')" @click="move(i, -1)">
              ↑
            </button>
            <button
              v-if="i"
              :disabled="i === draft.pages.length - 1"
              :aria-label="tr('Move ') + p.label + tr(' down')"
              @click="move(i, 1)"
            >
              ↓
            </button>
          </div>
          <h2>{{ page.label || page.slug }}</h2>
          <label>
            <input
              type="checkbox"
              :checked="page.showInMenu !== false"
              :disabled="!page.enabled"
              @change="page.showInMenu = ($event.target as HTMLInputElement).checked"
            />
            {{ tr('Show in top menu') }}
          </label>
          <p v-if="page.enabled && page.showInMenu === false">
            {{ tr('Visitors can still reach this') }}
            {{ singlePage(draft) ? 'section' : 'page' }} {{ tr('through other links.') }}
          </p>
          <p v-if="menuState(page, example) === 'Needs content'">
            {{ tr('Add content or an approved feed before this page can appear.') }}
          </p>
          <label>{{ tr('Menu label') }}<input v-model="page.label" /></label
          ><label>{{ tr('Heading') }}<input v-model="page.heading" /></label>
          <label>{{ tr('Text') }}<textarea v-model="page.body" rows="6" maxlength="10000" /></label>
          <label>{{ tr('Button text') }}<input v-model="page.button" /></label
          ><label>{{ tr('Button URL') }}<input v-model="page.link" placeholder="https://…" /></label>
          <label
            >{{ page.slug === 'home' ? tr('Header image') : tr('Page image')
            }}<select v-model="page.image">
              <option :value="null">{{ tr('No image') }}</option>
              <option v-for="img in state.images" :key="img.id" :value="img.id">
                {{ img.name }}
              </option>
            </select></label
          >
          <template v-if="page.slug === 'home'">
            <label
              >{{ tr('Header layout') }}
              <select
                :value="draft.heroStyle || 'theme'"
                @change="draft.heroStyle = ($event.target as HTMLSelectElement).value as Draft['heroStyle']"
              >
                <option value="theme">{{ tr('Theme default') }}</option>
                <option value="panoramic">{{ tr('Full-width panoramic') }}</option>
              </select>
            </label>
            <p v-if="draft.heroStyle === 'panoramic'">
              {{ tr('Use a wide photo with space around the subject. Check the mobile crop in Preview.') }}
            </p>
          </template>
          <label v-if="page.image">{{ tr('Image description') }}<input v-model="page.alt" /></label>
        </template>
        <template v-if="tab === 'Calendar'">
          <h2>{{ tr('Upcoming events') }}</h2>
          <label v-if="eventsPage"
            ><input v-model="eventsPage.enabled" type="checkbox" /> {{ tr('Show Events page') }}</label
          >
          <label
            >{{ tr('Show events for the next') }}
            <select v-model.number="draft.eventWindowMonths">
              <option v-for="months in 12" :key="months" :value="months">
                {{ months }} {{ months === 1 ? 'month' : 'months' }}
              </option>
            </select>
          </label>
          <p>
            {{ tr('Mark events as public in the event editor. The next date of each series appears automatically. Events marked “Show immediately” also appear beyond this range.') }}
          </p>
          <button v-if="eventsPage?.enabled && example.events.length" @click="navigate('events')">
            {{ tr('Preview events (') }}{{ example.events.length }})
          </button>
          <p v-else-if="eventsPage?.enabled">{{ tr('No public events to show yet.') }}</p>
          <h2>{{ tr('Visit page · regular service times') }}</h2>
          <p>{{ tr('Recurring services show their usual days and times on Visit, not a list of dates.') }}</p>
          <label
            >{{ tr('Service series') }}
            <select v-model="serviceId">
              <option :value="0">{{ tr('Choose a service') }}</option>
              <option v-for="e in services" :key="e.source" :value="e.source">
                {{ e.title }} · {{ e.start }} {{ e.recurring ? '↻' : '' }}
              </option>
            </select>
          </label>
          <button :disabled="!serviceId" @click="addService">{{ tr('Add to Visit page') }}</button>
          <details v-for="(e, i) in draft.listings" :key="e.source">
            <summary>{{ e.title }} · {{ e.kind }}</summary>
            <label>{{ tr('Public title') }}<input v-model="e.title" /></label
            ><label>{{ tr('Public details') }}<textarea v-model="e.details" /></label>
            <label>{{ tr('More information URL') }}<input v-model="e.link" /></label>
            <button @click="draft.listings.splice(i, 1)">{{ tr('Remove listing') }}</button>
          </details>
        </template>
        <template v-if="tab === 'Sermons'">
          <h2>{{ tr('Sermon archive') }}</h2>
          <p>
            {{ tr('Choose a sermon marked ready to share. Review the public copy before publishing. Moving it back to draft in the library hides it automatically.') }}
          </p>
          <label
            >{{ tr('Ready to share') }}<select v-model="sermonId">
              <option :value="0">{{ tr('Choose a sermon') }}</option>
              <option v-for="s in sermons" :key="s.source" :value="s.source">
                {{ s.title }} · {{ s.day || s.speaker }}
              </option>
            </select></label
          >
          <button :disabled="!sermonId" @click="addSermon">{{ tr('Add to draft and show page') }}</button>
          <details v-for="(m, i) in draft.messages" :key="m.source">
            <summary>{{ m.title }}</summary>
            <label>{{ tr('Title') }}<input v-model="m.title" /></label
            ><label>{{ tr('Preacher') }}<input v-model="m.speaker" /></label>
            <label>{{ tr('Passage') }}<input v-model="m.passage" /></label
            ><label>{{ tr('Series') }}<input v-model="m.series" /></label>
            <label>{{ tr('Date') }}<input v-model="m.day" type="date" /></label
            ><label>{{ tr('Summary') }}<textarea v-model="m.summary" /></label>
            <label>{{ tr('Video URL') }}<input v-model="m.video" /></label
            ><button @click="draft.messages.splice(i, 1)">{{ tr('Remove sermon') }}</button>
          </details>
        </template>
        <template v-if="['Media', 'Design', 'Pages'].includes(tab)">
          <label
            >{{ tr('Upload') }} {{ tab === 'Design' ? 'logo' : tab === 'Pages' ? tr('page image') : 'image'
            }}<input type="file" accept="image/jpeg,image/png,image/webp" @change="upload"
          /></label>
          <p>{{ tr('JPEG, PNG or WebP · up to 6 MB. Only use images cleared for publication.') }}</p>
          <div v-if="tab === 'Media'" class="row">
            <button v-for="img in state.images" :key="img.id" class="thumb" @click="loadImage(img.id)">
              <img v-if="image(img.id)" :src="image(img.id)" alt="" />{{ img.name }}
            </button>
          </div>
        </template>
        <template v-if="tab === 'History'"
          ><h2>{{ tr('Published versions') }}</h2>
          <p v-if="!state.history.length">{{ tr('No publications yet.') }}</p>
          <button v-for="v in state.history" :key="v.version" class="theme" @click="restore(v.version)">
            {{ tr('Restore') }} {{ new Date(v.created + 'Z').toLocaleString(formatLocale) }}
          </button></template
        >
      </fieldset>
      <div v-if="draft.mode === 'hosted'" class="stage">
        <div class="row tools">
          <b>{{ tr('Preview') }}</b
          ><button :aria-pressed="mobile" @click="mobile = !mobile">
            {{ mobile ? tr('Desktop') : tr('Mobile') }}</button
          ><button @click="large = !large">
            {{ large ? tr('Edit') : tr('Expand') }}
          </button>
        </div>
        <div ref="panel" class="screen" :class="{ mobile }">
          <ChurchSite :data="example" :image="image" :slug="target" previewing @navigate="navigate" />
        </div>
      </div>
    </div>
  </main>
</template>
<style scoped>
.builder {
  color: #23344b;
  font-size: 14px;
}
.row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.top {
  justify-content: space-between;
  margin-bottom: 16px;
}
h1 {
  font-size: 26px;
  font-weight: 700;
}
h2 {
  font-weight: 650;
  font-size: 18px;
  margin: 16px 0 10px;
}
.top a {
  color: #056394;
  text-decoration: underline;
}
.work {
  display: grid;
  grid-template-columns: minmax(310px, 360px) minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}
.work.wide {
  grid-template-columns: 1fr;
}
.settings,
.stage {
  background: white;
  border: 1px solid #dbe1ea;
  border-radius: 14px;
  padding: 18px;
  min-width: 0;
}
.settings {
  max-width: 720px;
  width: 100%;
}
.stage {
  position: sticky;
  top: 78px;
  background: #e7edf3;
  padding: 12px;
}
.tools {
  margin-bottom: 12px;
  justify-content: flex-end;
}
.tools b {
  margin-right: auto;
}
.screen {
  height: calc(100dvh - 240px);
  min-height: 390px;
  overflow: auto;
  background: white;
  margin: auto;
  border-radius: 6px;
}
.mobile {
  max-width: 390px;
}
.builder :is(.settings, .tools, .top, [role='alert']) button {
  border: 1px solid #ced9e6;
  font-weight: 550;
  color: #334662;
  background: white;
  border-radius: 8px;
  padding: 7px 11px;
  cursor: pointer;
}
.builder :is(.settings, .tools, .top) button:is(:hover, [aria-pressed='true'], .solid) {
  background: #145e83;
  color: white;
}
.builder button:disabled {
  opacity: 0.45;
  cursor: default;
}
label {
  display: block;
  font-weight: 600;
  margin: 12px 0;
}
.settings :is(input:not([type='checkbox']), select, textarea) {
  display: block;
  border: 1px solid #cdd7e1;
  padding: 9px;
  border-radius: 7px;
  width: 100%;
  margin-top: 4px;
  font: inherit;
  font-weight: 400;
}
.settings input[type='color'] {
  height: 48px;
  min-width: 105px;
}
.settings p,
[role] {
  margin: 10px 0;
  color: #53647a;
}
[role='alert'] {
  color: #a52a22;
}
.tabs,
.order {
  gap: 4px;
  margin-bottom: 4px;
}
.order button:first-of-type {
  flex: 1;
  text-align: left;
  overflow-wrap: anywhere;
}
.order button:first-of-type small {
  display: block;
  color: inherit;
  opacity: 0.83;
  margin-top: 2px;
}
.order input {
  width: 18px;
  height: 18px;
  margin-right: 6px;
}
.theme {
  display: block;
  width: 100%;
  text-align: left;
  margin-bottom: 6px;
}
.theme i {
  display: inline-block;
  vertical-align: middle;
  width: 24px;
  height: 24px;
  border-bottom: 6px solid;
  margin-right: 6px;
  border-radius: 4px;
}
.thumb {
  width: 46%;
  overflow-wrap: anywhere;
}
details {
  margin: 14px 0;
  border-top: 1px solid #ddd;
  padding-top: 10px;
}
summary {
  cursor: pointer;
  font-weight: bold;
}
@media (max-width: 950px) {
  .work {
    grid-template-columns: 1fr;
  }
  .stage {
    position: static;
  }
  .settings {
    max-width: none;
  }
}
</style>
