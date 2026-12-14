<template lang="pug">
button.fixed.inset-0.z-40.transition-opacity(
  v-if="isOpen"
  type="button"
  class="bg-black/40 lg:hidden"
  aria-label="Close navigation menu"
  @click="close()"
)

aside.fixed.top-0.bottom-0.left-0.z-50.flex.flex-col.transition-transform.duration-200.ease-out(
  class="w-[min(100%,260px)] border-r border-gray-200 bg-white shadow-none lg:translate-x-0 lg:shadow-none"
  :class="isOpen ? 'translate-x-0' : 'invisible -translate-x-full lg:visible lg:translate-x-0'"
)
  .h-full.overflow-y-auto.w-full
    .logo.flex.items-center.justify-between.border-b.border-gray-100(
      class="h-[64px] px-5 sm:px-6"
    )
      router-link.inline-flex.items-center.gap-2.no-underline(
        to="/"
        @click="close()"
      )
        img.h-9.w-9.rounded-md.object-cover.transition-opacity(
          class="hover:opacity-80"
          :src="logoSrc"
          alt="Flocki"
          @error="useFallbackLogo"
        )
        span.text-base.font-semibold.tracking-tight.text-gray-900 Flocki
      button.inline-flex.items-center.justify-center.w-10.h-10.rounded-md.text-gray-600(
        type="button"
        class="hover:bg-gray-100 lg:hidden"
        aria-label="Close navigation menu"
        @click="close()"
      )
        svg.h-6.w-6(
          viewBox="0 0 24 24"
          aria-hidden="true"
        )
          path(
            fill="currentColor"
            d="M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z"
          )

    .px-5.py-6.text-sm.text-slate-500(v-if="!menuReady" role="status") Loading navigation…
    .px-5.pt-4.text-xs.text-slate-600(v-if="pinsError" role="status")
      span Pinned ministries could not load.
      button.ml-1.font-semibold.text-sky-700(type="button" @click="refreshPins()") Retry
    ul.flex.flex-col.mt-4.pb-8(v-if="menuReady")
      li(v-for="item in visibleMenu" :key="item.key || item.name")
        component(
          :is="item.to ? 'router-link' : 'button'"
          :class="menuItemClass"
          :to="item.to ? item.to : ''"
          :exact-active-class="item.subMenu ? '' : '!text-sky-700 bg-sky-50'"
          :aria-expanded="item.subMenu ? isSubmenuOpen(item) : undefined"
          @click="onPrimaryItemClick(item)"
        )
          svg.h-6.w-6(
            viewBox="0 0 24 24"
          )
            path(
              fill="currentColor"
              :d="item.svgIcon"
            )
          span.ml-2.flex-1.text-left {{ item.name }}
          svg.h-6.w-6(
            v-if="item.subMenu"
            :class="isSubmenuOpen(item) ? 'rotate-180' : ''"
            viewBox="0 0 24 24"
          )
            path(
              fill="currentColor"
              d="M7.41,8.58L12,13.17L16.59,8.58L18,10L12,16L6,10L7.41,8.58Z"
            )

        ul(v-if="item.subMenu && isSubmenuOpen(item)")
          li(v-for="subItem in item.subMenu" :key="subItem.key || subItem.name")
            router-link.flex.items-center.text-gray-600.no-underline.py-2(
              class="px-5 sm:px-6 text-sm hover:bg-gray-50 hover:text-gray-900"
              :to="subItem.to"
              active-class="!text-sky-700 bg-sky-50"
              @click="close()"
            )
              span.ml-8.font-normal {{ subItem.name }}
</template>

<script setup>
import { computed, ref, watch, watchEffect, onMounted, onUnmounted } from 'vue'
import { axios } from '@/axios'
import { accessIdentity, canOpenRoute, hasPermission } from '@/accessSession'
import { useRoute } from 'vue-router'
import { getFullImageUrl } from '@/imageUtils'
import { useSidebar } from '@/composables/useSidebar'
import flockiLogo from '@/assets/flocki_logo.jpg'

const route = useRoute()
const { isOpen, close } = useSidebar()
const openSubmenus = ref(new Map())
const logoSrc = ref(getFullImageUrl('/church/logo'))
const useFallbackLogo = () => {
  logoSrc.value = flockiLogo
}

const menuItemClass = "flex items-center gap-0 px-5 sm:px-6 py-2.5 w-full text-sm font-medium text-gray-700 no-underline transition-colors hover:bg-gray-50 hover:text-gray-900"

const menu = [
  {
    name: "Dashboard",
    to: {
      name: 'dashboard'
    },
    svgIcon: "M9 17H7V10H9V17M13 17H11V7H13V17M17 17H15V13H17V17M19 19H5V5H19V19.1M19 3H5C3.9 3 3 3.9 3 5V19C3 20.1 3.9 21 5 21H19C20.1 21 21 20.1 21 19V5C21 3.9 20.1 3 19 3Z"
  },
  {
    name: "People",
    to: {
      name: 'people'
    },
    svgIcon: "M13.07 10.41A5 5 0 0 0 13.07 4.59A3.39 3.39 0 0 1 15 4A3.5 3.5 0 0 1 15 11A3.39 3.39 0 0 1 13.07 10.41M5.5 7.5A3.5 3.5 0 1 1 9 11A3.5 3.5 0 0 1 5.5 7.5M7.5 7.5A1.5 1.5 0 1 0 9 6A1.5 1.5 0 0 0 7.5 7.5M16 17V19H2V17S2 13 9 13 16 17 16 17M14 17C13.86 16.22 12.67 15 9 15S4.07 16.31 4 17M15.95 13A5.32 5.32 0 0 1 18 17V19H22V17S22 13.37 15.94 13Z",
    subMenu: [
      {
        name: "All people",
        to: {
          name: 'people'
        },
        openForPath: '/people',
      },
      { name: "Address map", to: { name: 'people-address-map' } },
      {
        name: "Households",
        to: {
          name: 'households'
        },
        openForPath: '/households',
      },
      {
        name: "Settings",
        to: {
          name: 'people-settings'
        }
      },
    ]
  },
  {
    name: "Worship",
    to: {
      name: 'songs'
    },
    svgIcon: "M12,3V12.26C11.5,12.09 11,12 10.5,12C8,12 6,14 6,16.5C6,19 8,21 10.5,21C13,21 15,19 15,16.5V6H19V3H12Z",
    subMenu: [
      {
        name: "Song library",
        to: { name: 'songs' },
        openForPath: '/worship',
      },
      {
        name: "Booklet builder",
        to: { name: 'song-booklet-builder' },
      },
      {
        name: "Worship roster",
        to: { name: 'worship-group' },
      },
      {
        name: "CCLI report",
        to: { name: 'ccli-report' },
      },
    ]
  },
  {
    name: "Ministries",
    to: {
      name: 'ministries'
    },
    svgIcon: "M12.1,18.55L12,18.65L11.89,18.55C7.14,14.24 4,11.39 4,8.5C4,6.5 5.5,5 7.5,5C9.04,5 10.54,6 11.07,7.36H12.93C13.46,6 14.96,5 16.5,5C18.5,5 20,6.5 20,8.5C20,11.39 16.86,14.24 12.1,18.55M16.5,3C14.76,3 13.09,3.81 12,5.08C10.91,3.81 9.24,3 7.5,3C4.42,3 2,5.41 2,8.5C2,12.27 5.4,15.36 10.55,20.03L12,21.35L13.45,20.03C18.6,15.36 22,12.27 22,8.5C22,5.41 19.58,3 16.5,3Z",
    subMenu: [
      {
        name: "Rosters",
        to: { name: 'ministry-rosters' },
        openForPath: '/ministry-rosters',
      },
      {
        name: "All ministries",
        to: { name: 'ministries' },
        openForPath: '/ministries',
      },
      {
        name: "Groups",
        to: { name: 'groups' },
        openForPath: '/groups',
      },
    ]
  },
  {
    name: "Events",
    to: {
      name: 'events'
    },
    svgIcon: "M19,19H5V8H19M16,1V3H8V1H6V3H5C3.89,3 3,3.89 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V5C21,3.89 20.1,3 19,3H18V1M17,12H12V17H17V12Z",
    subMenu: [
      {
        name: "Calendar",
        to: { name: 'events' },
        openForPath: '/events',
      },
      {
        name: "Event types",
        to: { name: 'event-types' },
      },
    ]
  },
  {
    name: "Services",
    to: { name: 'services' },
    svgIcon: "M4,3H20V5H4V3M4,8H20V10H4V8M4,13H20V15H4V13M4,18H15V20H4V18Z",
    subMenu: [
      { name: "All Services", to: { name: 'services' }, openForPath: '/services' },
      { name: "Sermons", to: { name: 'sermons' }, openForPath: '/sermons' },
      { name: "All Service Templates", to: { name: 'named-service-templates' }, openForPath: '/services/templates' },
      { name: "Service Leaders", to: { name: 'service-leaders' } },
      { name: "Bible Reading", to: { name: 'bible-reading' }, openForPath: '/services/bible-reading' },
    ],
  },
  {
    name: "Settings",
    to: { name: 'users-and-access' },
    svgIcon: "M12 3L3.5 7V12C3.5 16.7 7.1 20.4 12 22C16.9 20.4 20.5 16.7 20.5 12V7L12 3ZM8 12L10.8 14.8L16 9.6L17.1 10.7L10.8 17L6.9 13.1L8 12Z",
    subMenu: [{ name: "Users & Access", to: { name: 'users-and-access' }, openForPath: '/settings/access' }]
  },
  {
    name: "Giving",
    to: {
      name: 'giving'
    },
    svgIcon: "M20,8H4V6H20M20,18H4V12H20M20,4H4C2.89,4 2,4.89 2,6V18A2,2 0 0,0 4,20H20A2,2 0 0,0 22,18V6C22,4.89 21.1,4 20,4Z"
  },
  {
    name: "Website",
    to: {
      name: 'website'
    },
    svgIcon: "M22,17H18V10H22M23,8H17A1,1 0 0,0 16,9V19A1,1 0 0,0 17,20H23A1,1 0 0,0 24,19V9A1,1 0 0,0 23,8M4,6H22V4H4A2,2 0 0,0 2,6V17H0V20H14V17H4V6Z"
  }
]

const pins = ref([])
const menuReady = ref(false)
const pinsError = ref(false)
let generation = 0
async function refreshPins() {
  const request = ++generation
  if (!accessIdentity.value) return
  pinsError.value = false
  try {
    const { data } = await axios.get('/navigation/pinned-ministries', { timeout: 15000 })
    if (!Array.isArray(data)) throw new Error('Unexpected pinned ministries response')
    if (request === generation) pins.value = data
  } catch {
    if (request === generation) pinsError.value = true
  } finally {
    if (request === generation) menuReady.value = true
  }
}
watch(() => accessIdentity.value?.user.id, (id, previous) => {
  if (id !== previous || !id) {
    pins.value = []
    menuReady.value = false
    pinsError.value = false
    openSubmenus.value.clear()
  }
  void refreshPins()
}, { immediate: true })
onMounted(() => window.addEventListener('flocki-pinned-ministries-changed', refreshPins))
onUnmounted(() => window.removeEventListener('flocki-pinned-ministries-changed', refreshPins))

function pinnedItem(pin) {
  const key = 'ministry-' + pin.id
  const base = { name: pin.name, key, svgIcon: menu.find(item => item.name === 'Ministries').svgIcon }
  const subMenu = []
  const ministryId = pin.id
  if (pin.overview || pin.groups.length) {
    let to = { name: 'ministry-groups', params: { ministryId } }
    if (pin.overview) to = { name: 'ministry', params: { id: ministryId } }
    else if (pin.groups.length === 1) to = { name: 'group', params: { id: pin.groups[0].id } }
    subMenu.push({ name: 'Groups', key: key + '-groups', to })
  }
  if (pin.ministryMap || pin.hasStudyMaps) {
    subMenu.push({ name: 'Address map', key: key + '-map', to: { name: 'ministry-address-map', params: { ministryId } } })
  }
  if (!pin.worship && (hasPermission('departments.view') || hasPermission('departments.edit') ||
      accessIdentity.value?.ledMinistryIds?.some(id => String(id) === String(ministryId)))) {
    subMenu.push({ name: 'Roster', key: key + '-roster', to: { name: 'ministry-schedule', params: { id: ministryId } } })
  }
  return { ...base, subMenu }
}

const visibleMenu = computed(() => menu.flatMap(original => {
  let item = original
  if (item.name === 'Worship') {
    const teams = pins.value.filter(pin => pin.worship).flatMap(pin => {
      return pinnedItem(pin).subMenu
    })
    item = { ...item, subMenu: [...item.subMenu, ...teams] }
  }
  const subMenu = item.subMenu?.filter(link => canOpenRoute(link.to.name))
  const links = canOpenRoute(item.to.name) || subMenu?.length
    ? [{ ...item, to: canOpenRoute(item.to.name) ? item.to : subMenu[0].to, subMenu: subMenu?.length ? subMenu : undefined }] : []
  if (item.name === 'Ministries') links.push(...pins.value.filter(pin => !pin.worship).map(pinnedItem))
  return links
}))

const menuKey = (item) => item.key || item.name
const isSubmenuOpen = (item) => openSubmenus.value.get(menuKey(item)) === true

const matchesSubmenuRoute = (menuItem) => {
  if (menuItem.name === 'Ministries' && pins.value.some(pin => {
    const ministryId = route.params.ministryId || (['ministry', 'ministry-schedule'].includes(String(route.name)) && route.params.id)
    return String(pin.id) === ministryId
  })) return false
  return menuItem.subMenu.some(item =>
    (item.to.name === route.name && (!item.to.params ||
      Object.entries(item.to.params).every(([key, value]) => String(value) === route.params[key]))) ||
    (item.openForPath && (route.path === item.openForPath || route.path.startsWith(item.openForPath + '/')))
  )
}

// Deep links reveal their section, without closing others or undoing a manual collapse.
watchEffect(() => {
  for (const item of visibleMenu.value) {
    const key = menuKey(item)
    if (item.subMenu && !openSubmenus.value.has(key) && matchesSubmenuRoute(item)) {
      openSubmenus.value.set(key, true)
    }
  }
})

const onPrimaryItemClick = (item) => {
  if (item.subMenu) {
    openSubmenus.value.set(menuKey(item), !isSubmenuOpen(item))
    return
  }
  close()
}
</script>
