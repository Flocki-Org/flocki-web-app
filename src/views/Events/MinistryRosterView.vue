<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ministryRosters, rosterError, type Roster, type RosterKind, type RosterPerson } from '@/api/ministryRosters'
import Button from '@/components/Forms/Button.vue'
import PersonSearch, { type PersonHit } from '@/components/people/PersonSearch.vue'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'

const props = defineProps<{ kind: RosterKind }>()
const isWorship = computed(() => props.kind === 'worship')
const heading = computed(() => isWorship.value ? 'Worship Group' : 'Service Leaders')
const roster = ref<Roster | null>(null)
const groups = ref<{ id: number; name: string }[]>([])
const existing = ref<number | ''>('')
const newName = ref('')
const pending = ref(true)
const saving = ref(false)
const changingGroup = ref(false)
const error = ref('')

async function load() {
  pending.value = true
  error.value = ''
  try {
    newName.value = heading.value
    roster.value = await ministryRosters.read(props.kind)
    if (!roster.value.groupId) groups.value = await ministryRosters.groups()
  } catch (err) {
    roster.value = null
    error.value = rosterError(err, "Couldn't load the group.")
  } finally {
    pending.value = false
  }
}

async function chooseExisting() {
  pending.value = true
  error.value = ''
  try {
    groups.value = await ministryRosters.groups()
    existing.value = roster.value?.groupId ?? ''
    changingGroup.value = true
  } catch (err) {
    error.value = rosterError(err, "Couldn't load the available groups.")
  } finally {
    pending.value = false
  }
}

async function configure(choice: { groupId: number } | { groupName: string }) {
  if (saving.value) return
  saving.value = true
  error.value = ''
  try {
    roster.value = await ministryRosters.configure(props.kind, choice)
    changingGroup.value = false
  } catch (err) {
    error.value = rosterError(err, "Couldn't set up the group.")
  } finally {
    saving.value = false
  }
}

async function editMembership(person: PersonHit | RosterPerson, add: boolean) {
  const groupId = roster.value?.groupId
  if (!groupId || saving.value) return
  if (!add && !window.confirm('Remove this member from the group?')) return
  saving.value = true
  error.value = ''
  try {
    if (add) await ministryRosters.add(groupId, person.id)
    else await ministryRosters.remove(groupId, person.id)
    roster.value = await ministryRosters.read(props.kind)
  } catch (err) {
    error.value = rosterError(err, "Couldn't update the membership.")
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="app-page">
    <div class="app-page-header">
      <router-link class="app-link-btn" :to="{ name: isWorship ? 'songs' : 'services' }">{{ isWorship ? 'Back to Worship' : 'Back to Services' }}</router-link>
      <h1 class="grow">{{ heading }}</h1>
      <router-link v-if="roster?.groupId" class="app-link-btn" :to="{ name: 'group', params: { id: roster.groupId } }">Open in Groups</router-link>
    </div>
    <div class="app-page-section mx-auto max-w-4xl space-y-4">
      <p class="text-sm text-slate-600">This is a normal Flocki group. Membership changes here and in Groups use the same list.</p>
      <div v-if="error" class="app-empty-state" role="alert">
        {{ error }} <button v-if="!roster" type="button" class="app-link-btn" @click="load">Try again</button>
      </div>
      <LoadingIndicator v-if="pending" label="Loading group…" />
      <template v-else-if="roster">
        <div v-if="!roster.groupId || changingGroup" class="app-panel space-y-4 p-4">
          <form class="flex flex-wrap items-end gap-3" @submit.prevent="existing && configure({ groupId: existing })">
            <label class="grow text-sm">Use an existing group
              <select v-model="existing" class="app-field mt-1">
                <option value="">Choose a group</option>
                <option v-for="group in groups" :key="group.id" :value="group.id">{{ group.name }}</option>
              </select>
            </label>
            <Button type="submit" :disabled="!existing || saving">Use group</Button>
            <Button v-if="changingGroup" :disabled="saving" @click="changingGroup = false">Cancel</Button>
          </form>
          <form v-if="!roster.groupId" class="flex flex-wrap items-end gap-3" @submit.prevent="configure({ groupName: newName.trim() })">
            <label class="grow text-sm">Or create a new group
              <input v-model="newName" maxlength="120" class="app-field mt-1" />
            </label>
            <Button type="submit" :disabled="!newName.trim() || saving">Create group</Button>
          </form>
        </div>
        <section v-else class="app-panel space-y-4 p-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="text-lg font-semibold">{{ roster.groupName }} members</h2>
            <Button :disabled="saving" @click="chooseExisting">Change group</Button>
          </div>
          <fieldset :disabled="saving">
            <legend class="mb-1 text-sm font-medium">Add a person</legend>
            <PersonSearch inline :exclude-ids="roster.members.map(member => member.id)" @select="editMembership($event, true)" />
          </fieldset>
          <p v-if="!roster.members.length" class="text-sm text-slate-600">No members yet.</p>
          <ul v-else class="divide-y divide-slate-200">
            <li v-for="member in roster.members" :key="member.id" class="flex items-center justify-between gap-2 py-2">
              <span>{{ member.name }}</span>
              <button type="button" class="app-link-btn" :disabled="saving" @click="editMembership(member, false)">Remove</button>
            </li>
          </ul>
        </section>
      </template>
    </div>
  </div>
</template>
