<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, ref, watch } from 'vue'
import { axios } from '@/axios'
import { accessIdentity, hasPermission } from '@/accessSession'
import Button from '@/components/Forms/Button.vue'
import Dialog from '@/components/Widgets/Dialog.vue'
import type { Venue, VenueSource } from '@/api/venues'

const props = defineProps<{ venue?: Venue; groupId?: number }>()
const emit = defineEmits<{ close: []; saved: [Venue] }>()
const name = ref(props.venue?.name ?? '')
const source = ref<VenueSource>(props.venue?.addressSource ?? 'manual')
const address = ref(props.venue?.addressSource === 'manual' ? (props.venue.address ?? '') : '')
const personId = ref<number | undefined>(props.venue?.personId ?? undefined)
const personName = ref(props.venue?.personId ? 'Linked household' : '')
const preview = ref(props.venue?.addressSource === 'person' ? (props.venue.address ?? '') : '')
const error = ref('')
const saving = ref(false)
const saved = ref<Venue>()
const query = ref('')
type Host = { id: number; name: string; address: string; lastName?: string | null }
const results = ref<Host[]>([])
const searching = ref(false)
const searched = ref(false)
const searchFailed = ref(false)
const picture = ref<File>()
const pictureInvalid = ref(false)
const canChooseHome = computed(
  () =>
    hasPermission('addresses.view') ||
    Boolean(props.groupId && accessIdentity.value?.ledStudyIds?.includes(props.groupId)),
)
const groupParams = () => (props.groupId == null ? {} : { group_id: props.groupId })
watch([query, source], ([q, type], _previous, onCleanup) => {
  results.value = []
  searching.value = false
  searched.value = false
  searchFailed.value = false
  if (type !== 'person' || !canChooseHome.value || q.trim().length < 2) return
  const request = new AbortController()
  const timer = setTimeout(async () => {
    searching.value = true
    try {
      const { data } = await axios.get<Host[]>('/venues/people', {
        params: { ...groupParams(), search: q.trim() },
        signal: request.signal,
      })
      if (!request.signal.aborted) {
        results.value = data
        searched.value = true
      }
    } catch {
      if (!request.signal.aborted) searchFailed.value = true
    } finally {
      if (!request.signal.aborted) searching.value = false
    }
  }, 250)
  onCleanup(() => {
    clearTimeout(timer)
    request.abort()
  })
})
function changeSource() {
  error.value = ''
  query.value = ''
}
function choosePerson(person: Host) {
  personName.value = person.name
  personId.value = person.id
  preview.value = person.address
  query.value = ''
  error.value = ''
  if (!name.value.trim())
    name.value = person.lastName ? `The ${person.lastName} home` : `${person.name}’s home`
}
function choosePicture(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  picture.value = undefined
  pictureInvalid.value = false
  error.value = ''
  if (!file) return
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 4 * 1024 * 1024) {
    pictureInvalid.value = true
    error.value = tr('Choose a PNG, JPEG or WebP picture up to 4 MB.')
    return
  }
  picture.value = file
}
function close() {
  if (saving.value) return
  if (saved.value) emit('saved', saved.value)
  else emit('close')
}
async function save() {
  if (saving.value || pictureInvalid.value) return
  error.value = ''
  if (!name.value.trim()) {
    error.value = tr('Enter a venue name.')
    return
  }
  if (source.value === 'manual' && !address.value.trim()) {
    error.value = tr('Enter an address.')
    return
  }
  if (source.value === 'person' && (!canChooseHome.value || !personId.value)) {
    error.value = tr('Choose a person with a home address.')
    return
  }
  const payload = {
    name: name.value.trim(),
    addressSource: source.value,
    address: source.value === 'manual' ? address.value.trim() : null,
    personId: source.value === 'person' ? personId.value : null,
  }
  saving.value = true
  try {
    if (!saved.value) {
      const { data } = props.venue
        ? await axios.put<Venue>(`/venues/${props.venue.id}`, payload)
        : await axios.post<Venue>('/venues', payload, { params: groupParams() })
      saved.value = data
    }
    if (picture.value) {
      const data = new FormData()
      data.append('file', picture.value)
      const result = await axios.post<Venue>(`/venues/${saved.value.id}/image`, data, {
        params: groupParams(),
      })
      saved.value = result.data
    }
    emit('saved', saved.value)
  } catch (err) {
    const detail = (err as { response?: { data?: { detail?: unknown } } }).response?.data?.detail
    error.value = saved.value
      ? tr('Venue saved, but the picture did not upload. Retry or finish without it.')
      : typeof detail === 'string'
        ? detail
        : tr('Could not save this venue. Please try again.')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Dialog
    show
    :title="venue ? tr('Edit venue') : groupId ? tr('Create a venue for this group') : tr('Add venue')"
    is-form
    @close="close"
    @submit="save"
  >
    <fieldset class="space-y-4" :disabled="saving || !!saved">
      <label class="block"
        ><span class="app-label">{{ tr('Address source') }}</span>
        <select v-model="source" class="app-field" @change="changeSource">
          <option value="church">{{ tr('Use church address') }}</option>
          <option v-if="canChooseHome" value="person">{{ tr('Use someone’s home address') }}</option>
          <option value="manual">{{ tr('Enter an address') }}</option>
        </select>
      </label>
      <label class="block"
        ><span class="app-label">{{ tr('Venue name') }}</span
        ><input v-model="name" class="app-field" maxlength="120" :placeholder="tr('e.g. The Nkosi home')"
      /></label>
      <label v-if="source === 'manual'" class="block"
        ><span class="app-label">{{ tr('Street address') }}</span
        ><textarea
          v-model="address"
          rows="2"
          maxlength="500"
          :placeholder="tr('Street, suburb, city')"
          class="app-field"
        />
      </label>
      <p v-else-if="source === 'church'" class="rounded-lg bg-sky-50 p-3 text-sm text-sky-950">
        {{ tr('Uses the current address in Church details.') }}
      </p>
      <div v-else class="space-y-2">
        <label class="block"
          ><span class="app-label">{{ tr('Find the host') }}</span>
          <input
            v-model="query"
            type="search"
            class="app-field"
            autocomplete="off"
            :placeholder="tr('Search by name')"
          />
        </label>
        <p v-if="searching" role="status" class="text-sm text-slate-600">{{ tr('Searching…') }}</p>
        <p v-else-if="searchFailed" role="alert" class="text-sm text-rose-700">
          {{ tr('Could not search for home addresses. Change the search to try again.') }}
        </p>
        <ul
          v-else-if="results.length"
          class="max-h-44 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200"
        >
          <li v-for="person in results" :key="person.id">
            <button
              type="button"
              class="w-full px-3 py-2 text-left hover:bg-sky-50"
              @click="choosePerson(person)"
            >
              <span class="block text-sm font-medium">{{ person.name }}</span>
              <span class="block text-xs text-slate-600">{{ person.address }}</span>
            </button>
          </li>
        </ul>
        <p v-else-if="searched" class="text-sm text-slate-600">{{ tr('No matching people with a home address.') }}</p>
        <div v-if="personId" class="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950">
          <p class="font-semibold">{{ personName }}</p>
          <p v-if="preview">{{ preview }}</p>
          <p class="mt-1 text-xs">{{ tr('Linked to this person\'s address. Not shown on the public website.') }}</p>
        </div>
      </div>
    </fieldset>
    <div class="mt-4 space-y-2">
      <label class="block"
        ><span class="app-label">{{ tr('Venue picture (optional)') }}</span>
        <input
          class="app-field"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          :disabled="saving"
          @change="choosePicture"
        />
      </label>
      <p v-if="picture" class="text-xs text-slate-600">
        {{ picture.name }} {{ tr('· saved for future use, not published.') }}
      </p>
      <p v-else-if="venue?.hasImage" class="text-xs text-slate-600">
        {{ tr('This venue already has a picture. Choose a file to replace it.') }}
      </p>
    </div>
    <p v-if="error" class="mt-3 text-sm text-rose-700" role="alert">{{ error }}</p>
    <template #controls>
      <div class="flex justify-between gap-4">
        <Button stealth @click="close">{{ saved ? tr('Finish without picture') : tr('Cancel') }}</Button
        ><Button type="submit" :show-loader="saving" :disabled="saving">{{
          saved ? tr('Retry picture') : tr('Save venue')
        }}</Button>
      </div>
    </template>
  </Dialog>
</template>
