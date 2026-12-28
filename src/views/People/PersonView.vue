<script setup lang="ts">
import { tr } from '@/i18n'
import './profile.css'
import MemberActions from './MemberActions.vue'
import PeopleFlows from './PeopleFlows.vue'
import CustomFieldProfile from '@/components/people/CustomFieldProfile.vue'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import MapPreference from '@/components/people/MapPreference.vue'
import TelegramPersonLink from '@/components/people/TelegramPersonLink.vue'
import SlackPersonLink from '@/components/people/SlackPersonLink.vue'
import { accessIdentity, hasPermission } from '@/accessSession'

import type { AxiosInstance } from 'axios'
import { computed, ref, inject, watch } from 'vue'
import { useRoute, useRouter, onBeforeRouteUpdate } from 'vue-router'
import { useRepo } from 'pinia-orm'
import Toaster from '@/components/Widgets/Toaster.vue'
import Person from '@/models/Person'
import ImageCropperUploader from '../../components/ImageCropperUploader.vue';
import { getPersonImageUrl, getHouseholdImageUrl } from '@/imageUtils';
import CachedImage from '@/components/CachedImage.vue'
import PersonAvatar from '@/components/people/PersonAvatar.vue'
import AddressEntry from '@/components/AddressEntry.vue'
import { addressProblem, emptyAddress } from '@/addressForm'
import AddressDisplay from '../../components/AddressDisplay.vue';
import UserProfilePopup from '../../components/people/UserProfilePopup.vue';
import PersonEditor from '@/components/people/PersonEditor.vue'
import PersonSearch, { type PersonHit } from '@/components/people/PersonSearch.vue'
import Button from '@/components/Forms/Button.vue'
import Dialog from '@/components/Widgets/Dialog.vue'


const axios = inject<AxiosInstance>('axios')

const route = useRoute()
const router = useRouter()

const isLoadingPerson = ref(true)
const person = ref<Person | null>(null)
const ministryLinks = ref<{ departmentId: number; name: string; responsibilities: string[] }[]>([])


const dropdownVisible = ref(false);
const profileImageFailed = ref(false)
const profileImageViewVisible = ref(false)
const uploadProfileImage = ref(false)
const householdCropUrl = ref('')
const croppedImage = ref<string | null>(null);
const uploadProfileImageFailed = ref(false);
const profileImageError = ref('Uploading of image failed');
const uploadProfileImageSuccess = ref(false);
const editSection = ref<'basic' | 'church' | 'address' | 'emergency' | null>(null)
const menuOpen = ref(false)
const savedNotice = ref(false)
const actionError = ref('')
const addingMember = ref(false)
const savingMember = ref(false)
const memberError = ref('')
const pickedMember = ref<PersonHit | null>(null)
const householdAddress = ref(emptyAddress())

function closeHeaderMenus(event: FocusEvent) {
  if (event.relatedTarget && !(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node)) {
    dropdownVisible.value = false
    menuOpen.value = false
  }
}

const toggleDropdown = () => {
  dropdownVisible.value = !dropdownVisible.value;
};

const handleCroppedImage = (dataUrl) => {
  croppedImage.value = dataUrl;
};

const labelize = (value) => {
  if (!value) return ''
  return tr(String(value).replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()))
}

const formatCustomValue = (value) => {
  if (Array.isArray(value)) return value.join(', ')
  if (value === true) return tr('Yes')
  if (value === false) return tr('No')
  if (value === null || value === undefined || value === '') return ''
  return String(value)
}

const personImageSrc = computed(() => getPersonImageUrl(person.value))
const householdImageSrc = computed(() => getHouseholdImageUrl(person.value?.households?.[0]))

const onProfileImageError = () => {
  profileImageFailed.value = true
}

watch(personImageSrc, () => {
  profileImageFailed.value = false
})

const unavailable = ref<string[]>([])
let personRequest = 0
const loadPerson = (id) => {
  const request = ++personRequest
  unavailable.value = []
  menuOpen.value = false
  dropdownVisible.value = false
  function missing(name: string) {
    if (request === personRequest) unavailable.value.push(name)
    return { data: [] }
  }
  isLoadingPerson.value = true
  Promise.all([
    axios.get('/people/' + id),
    axios.get(`/people/${id}/groups`).catch(() => missing('groups')),
    axios.get(`/people/${id}/relationships`).catch(() => missing('relationships')),
    axios.get(`/people/${id}/ministries`).catch(() => {
      missing('ministries')
      return { data: { ministries: [] } }
    }),
  ])
      .then(([personResponse, groupsResponse, relationshipsResponse, ministriesResponse]) => {
        if (request !== personRequest) return
        ministryLinks.value = ministriesResponse.data?.ministries || []

        useRepo(Person).save({
          ...personResponse.data,
          groups: groupsResponse.data || [],
          relationships: relationshipsResponse.data || [],
        })
        person.value = useRepo(Person).find(+id)
        isLoadingPerson.value = false
      })
      .catch(() => {
        if (request !== personRequest) return
        person.value = null
        isLoadingPerson.value = false
      })
}

loadPerson(route.params.id)

onBeforeRouteUpdate((to, from) => {
  loadPerson(to.params.id)
})

const viewProfileImage = () => {
  dropdownVisible.value = false
  profileImageViewVisible.value=true;
  // Prevent scrolling
  document.body.style.overflow = 'hidden';
};

const closeProfileImageView = () => {
  profileImageViewVisible.value = false;

  // Allow scrolling again
  document.body.style.overflow = 'auto';
}

const canCropFromHousehold = computed(() => {
  const household = person.value?.households?.[0]
  return Boolean(household?.householdImage)
})

const viewUploadProfileImage = () => {
  householdCropUrl.value = ''
  dropdownVisible.value = false
  uploadProfileImage.value=true;
  // Prevent scrolling
  document.body.style.overflow = 'hidden';
};

const cropFromHousehold = () => {
  const household = person.value?.households?.[0]
  if (!household?.householdImage) return
  householdCropUrl.value = getHouseholdImageUrl(household)
  uploadProfileImage.value = true
  dropdownVisible.value = false
  document.body.style.overflow = 'hidden'
}

const closeUploadProfileImageView = () => {
  uploadProfileImage.value = false;
  householdCropUrl.value = ''

  // Allow scrolling again
  document.body.style.overflow = 'auto';
}

const handleImageUploadedSuccess = () => {
  uploadProfileImage.value = false;
  uploadProfileImageSuccess.value = true;
  setTimeout(() => {
    uploadProfileImageSuccess.value = false;
  }, 3000);

  if(person.value && person.value)
    loadPerson(person.value.id)

  document.body.style.overflow = 'auto';

}

const onSaved = () => {
  editSection.value = null
  savedNotice.value = true
  setTimeout(() => {
    savedNotice.value = false
  }, 3000)
  if (person.value) loadPerson(person.value.id)
}

const archivePerson = async () => {
  if (!person.value) return
  menuOpen.value = false
  try {
    await axios.post(`/people/${person.value.id}/archive`)
    loadPerson(person.value.id)
  } catch {
    actionError.value = tr('Couldn\'t archive this person.')
  }
}

const restorePerson = async () => {
  if (!person.value) return
  menuOpen.value = false
  try {
    await axios.post(`/people/${person.value.id}/restore`)
    loadPerson(person.value.id)
  } catch {
    actionError.value = tr('Couldn\'t restore this person.')
  }
}

const householdOf = () => person.value?.households?.[0] ?? null
const ownPersonId = computed(() => accessIdentity.value?.person?.id ?? accessIdentity.value?.user.personId ?? null)
const viewingOwnProfile = computed(() => Boolean(person.value?.id && ownPersonId.value && Number(ownPersonId.value) === Number(person.value.id)))
const canManageTelegram = computed(() => hasPermission('people.edit') || hasPermission('integrations.manage'))
const canViewSlack = computed(() => viewingOwnProfile.value || hasPermission('integrations.manage'))

const openAddMember = () => {
  pickedMember.value = null
  memberError.value = ''
  householdAddress.value = emptyAddress()
  addingMember.value = true
}

const messageOf = (err: unknown, fallback: string) => {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) return detail.map((item) => item?.msg || item).filter(Boolean).join(' ')
  return fallback
}

const addHouseholdMember = async () => {
  if (!person.value || !pickedMember.value) {
    memberError.value = tr('Choose a person.')
    return
  }
  savingMember.value = true
  memberError.value = ''
  try {
    const household = householdOf()
    const existing = await axios.get(`/people/${pickedMember.value.id}`)
    const otherHousehold = (existing.data.households || [])[0]
    if (otherHousehold && otherHousehold.id !== household?.id) {
      memberError.value = `${pickedMember.value.firstName} already belongs to ${otherHousehold.name || 'another household'}.`
      return
    }
    if (household) {
      await axios.post(`/households/${household.id}/members`, {}, { params: { person_id: pickedMember.value.id } })
    } else {
      let addressId = person.value.addresses?.[0]?.id
      if (!addressId) {
        const draft = householdAddress.value
        const problem = addressProblem(draft)
        if (problem) {
          memberError.value = problem
          return
        }
        const created = await axios.post('/addresses', { ...draft, type: 'home' })
        addressId = created.data.id
      }
      await axios.post('/households', {
        name: `${person.value.lastName} household`,
        leaderId: person.value.id,
        peopleIds: [person.value.id, pickedMember.value.id],
        addressId,
      })
    }
    addingMember.value = false
    savedNotice.value = true
    setTimeout(() => {
      savedNotice.value = false
    }, 3000)
    loadPerson(person.value.id)
  } catch (err) {
    memberError.value = messageOf(err, "Couldn't add that person to the household.")
  } finally {
    savingMember.value = false
  }
}

const removeHouseholdMember = async (memberId: number, name: string) => {
  const household = householdOf()
  if (!person.value || !household) return
  if (household.leader?.id === memberId) {
    actionError.value = tr('Choose another household leader before removing this person.')
    return
  }
  if (!confirm(`Remove ${name} from this household?`)) return
  try {
    await axios.delete(`/households/${household.id}/members/${memberId}`)
    loadPerson(person.value.id)
  } catch (err) {
    actionError.value = messageOf(err, "Couldn't remove that person from the household.")
  }
}

const handleImageUploadFailed = (stage?: string) => {
  profileImageError.value = stage === 'load' ? tr('Couldn\'t open the household photo. Please try again.') : tr('Uploading of image failed');
  uploadProfileImage.value = false;
  setTimeout(() => {
    uploadProfileImageFailed.value = false;
  }, 8000);
  uploadProfileImageFailed.value = true;

  document.body.style.overflow = 'auto';

}
</script>

<template>
  <Toaster :message="tr('Saved.')" type="success" :show="savedNotice" @close="savedNotice = false"></Toaster>
  <Toaster :message="actionError" type="error" :show="Boolean(actionError)" @close="actionError = ''"></Toaster>
  <Toaster :message="profileImageError" type="error" :show="uploadProfileImageFailed" @close="uploadProfileImageFailed = false"></Toaster>
  <Toaster :message="tr('New Profile Image Uploaded')" type="success" :show="uploadProfileImageSuccess" @close="uploadProfileImageSuccess = false" ></Toaster>

  <LoadingIndicator v-if="isLoadingPerson" :label="tr('Loading person…')" />
  <div v-else-if="!person" class="app-page">
    <div class="app-page-section">
      <router-link :to="{ name: 'people' }">{{ tr('Back to people') }}</router-link>
      <p class="my-4" role="alert">{{ tr('Couldn’t load this profile.') }}</p>
      <button type="button" class="app-action-secondary" @click="loadPerson(route.params.id)">{{ tr('Retry') }}</button>
    </div>
  </div>
  <div v-else class="app-page profile-page" id="person">
    <p v-if="unavailable.length" class="rounded-lg bg-amber-50 p-3 text-sm" role="alert">
      {{ tr('Couldn\'t load') }} {{ unavailable.join(', ') }}{{ tr('. This profile is incomplete.') }}
      <button type="button" class="app-link-btn" @click="loadPerson(route.params.id)">{{ tr('Retry') }}</button>
    </p>
    <div class="app-page-header" @focusout="closeHeaderMenus" @keydown.esc="menuOpen = dropdownVisible = false">
      <router-link class="grid size-9 shrink-0 place-items-center rounded-lg border border-gray-200 bg-white text-gray-600 hover:text-sky-700" :to="{ name: 'people' }" :aria-label="tr('Back to people')">
        <svg style="width:24px;height:24px" viewBox="0 0 24 24">
          <path fill="currentColor" d="M21,11H6.83L10.41,7.41L9,6L3,12L9,18L10.41,16.58L6.83,13H21V11Z"></path>
        </svg>
      </router-link>
      <div v-if="person" class="relative shrink-0" @keydown.esc="dropdownVisible = false">
        <button type="button" class="rounded-full" :aria-label="tr('Profile photo')" :aria-expanded="dropdownVisible" @click="menuOpen = false; toggleDropdown()">
          <PersonAvatar :person="person" size="xl" @error="onProfileImageError" />
        </button>
        <ul v-if="dropdownVisible" class="absolute left-0 top-full z-20 mt-2 w-max text-sm rounded-md border bg-white shadow-lg">
          <li v-if="personImageSrc && !profileImageFailed">
            <a href="#" class="block px-4 py-2 hover:bg-gray-200" @click.prevent="viewProfileImage">{{ tr('View Profile Image') }}</a>
          </li>
          <li>
            <a href="#" class="block px-4 py-2 hover:bg-gray-200" @click.prevent="viewUploadProfileImage">{{ tr('Choose Profile Image') }}</a>
          </li>
          <li v-if="canCropFromHousehold">
            <a href="#" class="block whitespace-nowrap px-4 py-2 hover:bg-gray-200" @click.prevent="cropFromHousehold">{{ tr('From household photo') }}</a>
          </li>
        </ul>
      </div>
      <span v-else class="h-16 w-16 shrink-0 rounded-full bg-gray-200"></span>
      <h1 class="grow min-w-0 text-gray-600 break-words">
        <span class="inline-flex flex-wrap items-center gap-2">
          {{ person.displayName }}
          <span v-if="person.lifecycleStatus" class="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-800">{{ labelize(person.lifecycleStatus) }}</span>
        </span>
      </h1>
      <div class="relative shrink-0">
        <button type="button" class="w-10 h-8 inline-flex justify-center items-center rounded-md border border-sky-400 hover:border-sky-300 text-sky-400 bg-transparent hover:bg-sky-50 transition-all" :aria-label="tr('Person actions')" :aria-expanded="menuOpen" @click="dropdownVisible = false; menuOpen = !menuOpen">
          <svg style="width:16px;height:16px" viewBox="0 0 24 24">
            <path fill="currentColor" d="M16,12A2,2 0 0,1 18,10A2,2 0 0,1 20,12A2,2 0 0,1 18,14A2,2 0 0,1 16,12M10,12A2,2 0 0,1 12,10A2,2 0 0,1 14,12A2,2 0 0,1 12,14A2,2 0 0,1 10,12M4,12A2,2 0 0,1 6,10A2,2 0 0,1 8,12A2,2 0 0,1 6,14A2,2 0 0,1 4,12Z"></path>
          </svg>
        </button>
        <ul v-if="menuOpen" class="absolute right-0 z-10 mt-1 w-44 rounded-md border border-gray-100 bg-white py-1 text-sm shadow-lg">
          <li v-if="person?.id && hasPermission('roles.view', 'global')">
            <RouterLink :to="{ name: 'users-and-access', query: { person: String(person.id) } }"
              class="block w-full px-3 py-2 text-left hover:bg-gray-50" @click="menuOpen = false">{{ tr('View effective access') }}</RouterLink>
          </li>
          <li><button type="button" class="block w-full px-3 py-2 text-left hover:bg-gray-50" @click="menuOpen = false; editSection = 'basic'">{{ tr('Edit details') }}</button></li>
          <li v-if="person?.lifecycleStatus === 'archived'"><button type="button" class="block w-full px-3 py-2 text-left hover:bg-gray-50" @click="restorePerson">{{ tr('Restore person') }}</button></li>
          <li v-else><button type="button" class="block w-full px-3 py-2 text-left text-red-600 hover:bg-gray-50" @click="archivePerson">{{ tr('Archive person') }}</button></li>
        </ul>
      </div>
    </div>
    <CustomFieldProfile page-tabs :communications="Boolean(person?.id && person.lifecycleStatus !== 'archived')" :person-id="person?.id" :enabled="Boolean(person?.id && (accessIdentity?.superadmin || hasPermission('custom_fields.view')))" :key="person?.id">
    <div class="app-detail-grid">
      <div class="app-detail-primary">
        <div class="profile-card">
          <div class="profile-heading">
            <h2 class="grow text-gray-700">{{ tr('Basic Information') }}</h2>
            <button type="button" class="w-8 h-8 inline-flex justify-center items-center rounded-md border border-gray-300 hover:border-gray-200 text-gray-400 bg-transparent hover:bg-gray-50 transition-all" :aria-label="tr('Edit basic information')" @click="editSection = 'basic'">
              <svg style="width:16px;height:16px" viewBox="0 0 24 24">
                <path fill="currentColor" d="M20.71,7.04C21.1,6.65 21.1,6 20.71,5.63L18.37,3.29C18,2.9 17.35,2.9 16.96,3.29L15.12,5.12L18.87,8.87M3,17.25V21H6.75L17.81,9.93L14.06,6.18L3,17.25Z"></path>
              </svg>
            </button>
          </div>
          <table class="table-auto w-full text-left text-sm">
            <tbody>
              <tr v-if="!isLoadingPerson && (person?.preferredName || person?.title || person?.middleName)">
                <td>{{ tr('Name') }}</td>
                <td>
                  <span v-if="person.title">{{ person.title }}&nbsp;</span>{{ person.firstName }}
                  <span v-if="person.middleName"> {{ person.middleName }}</span>
                  {{ person.lastName }}
                  <span v-if="person.preferredName && person.preferredName !== person.firstName" class="text-gray-400"> {{ tr('· goes by') }} {{ person.preferredName }}</span>
                </td>
              </tr>
              <tr>
                <td>{{ tr('Date of birth') }}</td>
                <td>
                  <template v-if="!!person.dateOfBirth">{{ $filters.humanDate(person.dateOfBirth) }} ({{ $filters.durationInYearsOrMonths(person.dateOfBirth) }} {{ tr('old)') }}</template><template v-else>—</template>
                </td>
              </tr>
              <tr>
                <td>{{ tr('Gender') }}</td>
                <td>
                  {{ person?.gender || '—' }}
                </td>
              </tr>
              <tr>
                <td>{{ tr('Marital status') }}</td>
                <td>
                  {{ person?.maritalStatus || (person?.marriageDate ? '' : '—') }}
                  <template v-if="!!person.marriageDate">
                    ({{ $filters.humanDate(person.marriageDate) }} - {{ $filters.durationInYearsOrMonths(person.marriageDate) }})
                  </template>
                </td>
              </tr>
              <tr>
                <td>{{ tr('Email address') }}</td>
                <td>

                  <ul v-if="person?.emails?.length" class="space-y-1">
                    <li v-for="item in person.emails" :key="item.id || item.email" class="break-all">
                      <a v-if="item.email" class="profile-contact" :href="'mailto:' + item.email">{{ item.email }}</a><span v-else>—</span>
                      <span v-if="item.isPrimary" class="ml-1 text-xs font-medium text-sky-700">{{ tr('Primary') }}</span>
                    </li>
                  </ul>
                  <span v-else class="break-all"><a v-if="person?.email" class="profile-contact" :href="'mailto:' + person?.email">{{ person?.email }}</a><span v-else>—</span></span>
                </td>
              </tr>
              <tr>
                <td>{{ tr('Phone number') }}</td>
                <td>

                  <ul v-if="person?.phones?.length" class="space-y-1">
                    <li v-for="item in person.phones" :key="item.id || item.number" class="break-all">
                      <a v-if="item.number" class="profile-contact" :href="'tel:' + item.number">{{ item.number }}</a><span v-else>—</span>
                      <span class="text-gray-400">{{ labelize(item.phoneType) }}</span>
                      <span v-if="item.isPrimary" class="ml-1 text-xs font-medium text-sky-700">{{ tr('Primary') }}</span>
                    </li>
                  </ul>
                  <span v-else class="break-all"><a v-if="person?.mobileNumber" class="profile-contact" :href="'tel:' + person?.mobileNumber">{{ person?.mobileNumber }}</a><span v-else>—</span></span>
                </td>
              </tr>
              <tr>
                <td>{{ tr('Social profiles') }}</td>
                <td>
                  <template v-if="person?.socialMediaLinks?.length">
                    <a v-for="link in person.socialMediaLinks" :key="link.url" class="mr-3 break-all" :href="link.url" target="_blank" rel="noreferrer">{{ link.type || link.url }}</a>
                  </template>
                  <span v-else class="text-gray-400">—</span>
                </td>
              </tr>
              <tr>
                <td>{{ tr('Registered') }}</td>
                <td>
                  <template v-if="!!person.registeredDate">{{ $filters.humanDate(person.registeredDate) }} ({{ $filters.humanize(person.registeredDate) }} {{ tr('ago)') }}</template><template v-else>—</template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="profile-card">
          <div class="profile-heading">
            <h2 class="grow text-gray-700">{{ tr('Church Life') }}</h2>
            <button type="button" class="w-8 h-8 inline-flex justify-center items-center rounded-md border border-gray-300 hover:border-gray-200 text-gray-400 bg-transparent hover:bg-gray-50 transition-all" :aria-label="tr('Edit church life')" @click="editSection = 'church'">
              <svg style="width:16px;height:16px" viewBox="0 0 24 24">
                <path fill="currentColor" d="M20.71,7.04C21.1,6.65 21.1,6 20.71,5.63L18.37,3.29C18,2.9 17.35,2.9 16.96,3.29L15.12,5.12L18.87,8.87M3,17.25V21H6.75L17.81,9.93L14.06,6.18L3,17.25Z"></path>
              </svg>
            </button>
          </div>
          <table class="table-auto w-full text-left text-sm">
            <tbody>
              <tr>
                <td>{{ tr('Status') }}</td>
                <td>{{ labelize(person?.lifecycleStatus) || '—' }}<span v-if="person?.membershipStatus && person.membershipStatus !== person.lifecycleStatus"> · {{ labelize(person.membershipStatus) }}</span></td>
              </tr>
              <tr>
                <td>{{ tr('Member since') }}</td>
                <td>{{ person?.memberSince ? $filters.humanDate(person.memberSince) : '—' }}</td>
              </tr>
              <tr>
                <td>{{ tr('Baptism') }}</td>
                <td>
                  <template v-if="person?.baptismStatus || person?.baptismDate || person?.baptismLocation">
                    {{ labelize(person.baptismStatus) }}
                    <span v-if="person.baptismDate"> · {{ $filters.humanDate(person.baptismDate) }}</span>
                    <span v-if="person.baptismLocation"> · {{ person.baptismLocation }}</span>
                  </template>
                  <template v-else>—</template>
                </td>
              </tr>
              <tr>
                <td>{{ tr('Categories') }}</td>
                <td>
                  <div v-if="person?.categories?.length" class="flex flex-wrap gap-1.5">
                    <span v-for="category in person.categories" :key="category.id" class="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700">{{ category.name }}</span>
                  </div>
                  <template v-else>—</template>
                </td>
              </tr>
              <tr>
                <td>{{ tr('Ministry') }}</td>
                <td>
                  <span v-if="unavailable.includes('ministries')">{{ tr('Unavailable') }}</span>
                  <ul v-else-if="ministryLinks.length" class="space-y-1">
                    <li v-for="ministry in ministryLinks" :key="ministry.departmentId">
                      <router-link :to="{ name: 'ministry', params: { id: ministry.departmentId } }">{{ ministry.name }}</router-link>
                      <span class="text-gray-400"> · {{ ministry.responsibilities.join(' · ') }}</span>
                    </li>
                  </ul>
                  <p v-if="person?.ministryInvolvement" :class="{ 'mt-1': ministryLinks.length }">{{ person.ministryInvolvement }}</p>
                  <template v-if="!unavailable.includes('ministries') && !ministryLinks.length && !person?.ministryInvolvement">—</template>
                </td>
              </tr>
              <tr>
                <td>{{ tr('Groups') }}</td>
                <td>
                  <span v-if="unavailable.includes('groups')">{{ tr('Unavailable') }}</span>
                  <ul v-else-if="person?.groups?.length" class="space-y-1">
                    <li v-for="group in person.groups" :key="group.groupId">
                      <router-link :to="{ name: 'group', params: { id: group.groupId } }">{{ group.groupName }}</router-link>
                      <span v-if="group.role" class="text-gray-400"> · {{ group.role }}</span>
                    </li>
                  </ul>
                  <template v-else>—</template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="hasPermission('addresses.view') || person?.canEditHomeAddress" class="profile-card">
          <div class="profile-heading">
            <h2 class="grow text-gray-700">{{ tr('Address') }}</h2>
            <button type="button" class="w-8 h-8 inline-flex justify-center items-center rounded-md border border-gray-300 hover:border-gray-200 text-gray-400 bg-transparent hover:bg-gray-50 transition-all" v-if="hasPermission('addresses.edit') || person?.canEditHomeAddress" :aria-label="tr('Edit address')" @click="editSection = 'address'">
              <svg style="width:16px;height:16px" viewBox="0 0 24 24">
                <path fill="currentColor" d="M20.71,7.04C21.1,6.65 21.1,6 20.71,5.63L18.37,3.29C18,2.9 17.35,2.9 16.96,3.29L15.12,5.12L18.87,8.87M3,17.25V21H6.75L17.81,9.93L14.06,6.18L3,17.25Z"></path>
              </svg>
            </button>
          </div>
          <div class="address app-panel-pad mb-6 text-sm text-gray-600" v-if="person && person.addresses && person.addresses[0]">
            <AddressDisplay :address="person.addresses[0]" addressFormat="[[streetNumber]] [[street]] [[newline]] [[suburb]], [[city]], [[postalCode]]" />
          </div>
          <div class="address app-panel-pad mb-6 text-sm text-gray-600" v-else-if="person && person.households && person.households[0] && person.households[0].address">
            <AddressDisplay :address="person.households[0].address" addressFormat="[[streetNumber]] [[street]] [[newline]] [[suburb]], [[city]], [[postalCode]]" />
          </div>
          <p v-else class="app-panel-pad pb-4 text-sm text-gray-500">{{ tr('No address yet.') }}</p>
          <MapPreference v-if="accessIdentity?.superadmin && person?.id" :key="person.id" :person-id="person.id" />

        </div>
        <div v-if="person" class="profile-card">
          <div class="profile-heading">
            <h2 class="grow text-gray-700">{{ tr('Emergency contacts') }}</h2>
            <button type="button" class="w-8 h-8 inline-flex justify-center items-center rounded-md border border-gray-300 hover:border-gray-200 text-gray-400 bg-transparent hover:bg-gray-50 transition-all" :aria-label="tr('Edit emergency contacts')" @click="editSection = 'emergency'">
              <svg style="width:16px;height:16px" viewBox="0 0 24 24">
                <path fill="currentColor" d="M20.71,7.04C21.1,6.65 21.1,6 20.71,5.63L18.37,3.29C18,2.9 17.35,2.9 16.96,3.29L15.12,5.12L18.87,8.87M3,17.25V21H6.75L17.81,9.93L14.06,6.18L3,17.25Z"></path>
              </svg>
            </button>
          </div>
          <p v-if="!person.emergencyContacts?.length" class="app-panel-pad pb-6 text-sm text-gray-400">{{ tr('No emergency contacts yet.') }}</p>
          <ul class="divide-y divide-gray-100">
            <li v-for="contact in person.emergencyContacts" :key="contact.id || contact.name" class="px-4 py-3 sm:px-6 lg:px-10">
              <p class="text-sm font-medium text-gray-800">{{ contact.name }}</p>
              <p class="text-xs text-gray-500">{{ labelize(contact.relationshipLabel) }}</p>
              <p v-if="contact.phone" class="mt-1 break-all text-sm text-gray-600"><a class="profile-contact" :href="'tel:' + contact.phone">{{ contact.phone }}</a></p>
              <p v-if="contact.email" class="break-all text-sm text-gray-600"><a class="profile-contact" :href="'mailto:' + contact.email">{{ contact.email }}</a></p>
            </li>
          </ul>
        </div>
      </div>
      <div class="app-detail-aside">
        <PeopleFlows
          v-if="person?.id && Number(route.params.id) === Number(person.id) && person.lifecycleStatus !== 'archived' && hasPermission('people_flows.view') && hasPermission('people.view')"
          :key="person.id"
          :person-id="Number(person.id)"
        />
        <div v-if="person" class="profile-card">
          <div class="profile-heading">
            <router-link v-if="person.households?.[0]" class="grow no-underline" :to="{name: 'household', params: {id: person.households[0].id} }">
              <h2 class="text-gray-700">{{ person.households[0].name || (person.lastName + tr(' household')) }}</h2>
            </router-link>
            <h2 v-else class="grow text-gray-700">{{ tr('Household') }}</h2>
            <router-link v-if="person.households?.[0]" class="app-link-btn" :to="{ name: 'household', params: { id: person.households[0].id } }">{{ tr('View') }}</router-link>
          </div>
          <p v-if="!person.households?.[0]" class="app-panel-pad pb-6 text-sm text-gray-500">{{ tr('This person is not in a household yet. Adding a family member starts one, with this person as the leader.') }}</p>
          <div v-if="householdImageSrc" class="px-4 py-3">
            <CachedImage class="mx-auto max-h-72 w-full rounded-lg object-contain" :src="householdImageSrc" :alt="tr('Household photo')" />
          </div>
          <div>
            <template v-if="!isLoadingPerson && person">
              <template v-if="person && person.households && person.households[0]">
                <template v-if="person.households[0].people">

                  <div>
                    <div v-for="householdPerson in person.households[0].people" :key="householdPerson.id">
                      <div class="flex items-start gap-3 border-t border-gray-100 px-4 py-3">
                        <div class="flex min-w-0 grow flex-col">
                          <div class="flex min-w-0 items-center gap-2">
                            <UserProfilePopup class="min-w-0" :person="householdPerson">
                              <span class="inline-flex min-w-0 items-center gap-2">
                                <PersonAvatar :person="householdPerson" size="md" />
                                <span class="truncate font-medium text-gray-800">{{ householdPerson.firstName + " " + householdPerson.lastName }}</span>
                              </span>
                            </UserProfilePopup>
                            <span v-if="householdPerson.id === person.households[0].leader?.id" class="shrink-0 whitespace-nowrap rounded-full bg-teal-50 px-2 py-1 text-xs text-teal-800">{{ tr('Leader') }}</span>
                            <MemberActions v-else :name="householdPerson.firstName + ' ' + householdPerson.lastName">
                              <router-link class="rounded px-3 py-2 text-left hover:bg-gray-50" :to="{name:'person', params:{id:householdPerson.id}}">{{ tr('View profile') }}</router-link>
                              <button type="button" class="rounded px-3 py-2 text-left text-red-700 hover:bg-red-50" @click="removeHouseholdMember(householdPerson.id, householdPerson.firstName + ' ' + householdPerson.lastName)">{{ tr('Remove') }}</button>
                            </MemberActions>
                          </div>
                          <div class="pl-11 text-sm text-gray-400"><p v-if="householdPerson.gender" style="display:inline">{{ householdPerson.gender }} </p><p v-if="householdPerson.dateOfBirth" style="display:inline"> ({{ $filters.durationInYearsOrMonths(householdPerson.dateOfBirth) }} {{ tr('old)') }}</p></div>
                          <div v-if="householdPerson.mobileNumber" class="inline-flex items-center pl-11">
                            <svg class="mr-1 text-gray-400" style="width:14px;height:14px" viewBox="0 0 24 24">
                              <path fill="currentColor" d="M6.62,10.79C8.06,13.62 10.38,15.94 13.21,17.38L15.41,15.18C15.69,14.9 16.08,14.82 16.43,14.93C17.55,15.3 18.75,15.5 20,15.5A1,1 0 0,1 21,16.5V20A1,1 0 0,1 20,21A17,17 0 0,1 3,4A1,1 0 0,1 4,3H7.5A1,1 0 0,1 8.5,4C8.5,5.25 8.7,6.45 9.07,7.57C9.18,7.92 9.1,8.31 8.82,8.59L6.62,10.79Z"></path>
                            </svg>
                            <div class="text-sm text-gray-400"><a class="profile-contact" :href="'tel:' + householdPerson.mobileNumber">{{ householdPerson.mobileNumber }}</a></div>
                          </div>
                          <div v-if="householdPerson.email" class="inline-flex items-center pl-11">
                            <svg class="mr-1 text-gray-400" style="width:14px;height:14px" viewBox="0 0 24 24">
                              <path fill="currentColor" d="M20,8L12,13L4,8V6L12,11L20,6M20,4H4C2.89,4 2,4.89 2,6V18A2,2 0 0,0 4,20H20A2,2 0 0,0 22,18V6C22,4.89 21.1,4 20,4Z"></path>
                            </svg>
                            <div class="min-w-0 break-all text-sm text-gray-400"><a class="profile-contact" :href="'mailto:' + householdPerson.email">{{ householdPerson.email }}</a></div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </template>
              </template>
            </template>
          </div>
          <div class="border-t border-gray-100 px-4 py-3"><button type="button" class="app-link-btn" @click="openAddMember">{{ tr('+ Add family member') }}</button></div>
        </div>
        <div class="profile-card">
          <div class="profile-heading">
            <h2 class="grow text-gray-700">{{ tr('Notes') }}</h2>
          </div>
          <div v-if="person?.pastoralNotes" class="app-panel-pad mb-4">
            <div class="text-xs font-medium uppercase tracking-wide text-gray-400">{{ tr('Pastoral') }}</div>
            <p class="mt-1 whitespace-pre-wrap text-sm text-gray-600">{{ person.pastoralNotes }}</p>
          </div>
          <div v-if="person?.biography" class="app-panel-pad mb-6">
            <div class="text-xs font-medium uppercase tracking-wide text-gray-400">{{ tr('Biography') }}</div>
            <p class="mt-1 whitespace-pre-wrap text-sm text-gray-600">{{ person.biography }}</p>
          </div>
          <p v-if="!person?.pastoralNotes && !person?.biography" class="app-panel-pad mb-6 text-sm text-gray-400">{{ tr('No notes yet.') }}</p>
        </div>
      </div>
    </div>
    <template #communications>
      <div class="grid gap-5 lg:grid-cols-2">
        <SlackPersonLink v-if="person?.id && canViewSlack" :person-id="Number(person.id)" :key="'slack-' + person.id" />
        <TelegramPersonLink
          v-if="person?.id && person.lifecycleStatus !== 'archived'"
          :key="'telegram-' + person.id"
          :person-id="Number(person.id)"
          :self-service="viewingOwnProfile"
          :can-manage="canManageTelegram"
        />
      </div>
    </template>
    </CustomFieldProfile>
  </div>
  <!-- Profile Image View -->
  <div v-if="profileImageViewVisible" class="fixed inset-0 flex items-center justify-center bg-gray-800/75 p-4">
    <div class="bg-white p-4 rounded-lg shadow-lg relative w-full max-w-3xl overflow-hidden">
      <button @click="closeProfileImageView" class="absolute top-2 right-2 text-gray-600 hover:text-gray-800 text-2xl">×</button>
      <div class="flex items-center justify-center">
        <CachedImage :src="personImageSrc" class="w-auto reduce-height" :alt="tr('Profile Image')" />
      </div>
    </div>
  </div>
  <div v-if="uploadProfileImage" class="fixed inset-0 flex items-center justify-center justify-around bg-gray-800/75 p-4">
    <ImageCropperUploader :key="householdCropUrl || 'upload'" @cropped="handleCroppedImage" :uploadEndpoint="'/people/profile_image?id=' + person.id"
                          :initial-image-url="householdCropUrl"
                          @imageCropperCancelled="closeUploadProfileImageView"
                          @imageCropperUploadedSuccess="handleImageUploadedSuccess"
                          @imageCropperUploadFailed="handleImageUploadFailed" />

    <div v-if="croppedImage">
      <h2>{{ tr('Cropped Image Preview') }}</h2>
      <img :src="croppedImage" :alt="tr('Cropped Image')" />
    </div>
  </div>
  <PersonEditor :show="editSection !== null" :section="editSection || 'basic'" :person="person" @close="editSection = null" @saved="onSaved" />
  <Dialog :show="addingMember" :title="tr('Add a family member')" :is-form="true" @close="addingMember = false" @submit="addHouseholdMember">
    <p v-if="memberError" class="mb-3 text-sm text-red-600">{{ memberError }}</p>
    <p class="mb-3 text-sm text-gray-500">{{ tr('They join this person\'s household. The household keeps one address and one leader.') }}</p>
    <PersonSearch :exclude-ids="[person?.id, ...(person?.households?.[0]?.people || []).map((member) => member.id)].filter(Boolean)" @select="pickedMember = $event" />
    <p v-if="pickedMember" class="mt-3 text-sm text-gray-800">{{ pickedMember.firstName }} {{ pickedMember.lastName }}</p>
    <div v-if="!person?.households?.[0] && !person?.addresses?.[0]?.id" class="mt-4">
      <p class="mb-3 text-sm text-gray-500">{{ tr('A new household needs an address.') }}</p>
      <AddressEntry v-model="householdAddress" />
    </div>
    <template #controls>
      <div class="flex items-center">
        <div class="grow"><Button stealth @click="addingMember = false">{{ tr('Cancel') }}</Button></div>
        <Button type="submit" :show-loader="savingMember">{{ tr('Add to household') }}</Button>
      </div>
    </template>
  </Dialog>
</template>


<style>
.hover-brightness:hover {
  filter: brightness(1.1); /* Adjust the value to control brightness on hover */
}

/* Style the list items within the dropdown */
ul.custom-hover li:hover {
  background-color: lightgrey; /* Change to the desired hover background color */
  cursor: pointer;
}

div.reduce-height {
  max-height: min(70vh, 720px);
}

img.reduce-height {
  max-height: min(70vh, 720px);
  max-width: 100%;
  height: auto;
}


</style>
