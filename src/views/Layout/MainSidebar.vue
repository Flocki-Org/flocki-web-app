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
    ul.flex.flex-col.mt-4.pb-8(v-if="menuReady" aria-label="Main navigation")
      li(v-for="item in visibleMenu" :key="menuKey(item)")
        component(
          :is="item.subMenu || !item.to ? 'button' : 'router-link'"
          :type="item.subMenu || !item.to ? 'button' : undefined"
          :class="menuItemClass"
          :to="item.subMenu ? undefined : item.to"
          :exact-active-class="item.subMenu ? '' : '!text-sky-700 bg-sky-50'"
          :aria-expanded="item.subMenu ? isSubmenuOpen(item) : undefined"
          @click="onPrimaryItemClick(item)"
        )
          MinistryIcon.h-6.w-6.shrink-0(v-if="item.ministryIcon" :icon="item.ministryIcon")
          svg.h-6.w-6.shrink-0(
            v-else
            aria-hidden="true"
            viewBox="0 0 24 24"
          )
            path(
              fill="currentColor"
              :d="item.svgIcon"
            )
          span.ml-2.flex-1.text-left {{ item.name }}
          span.rounded-full.bg-sky-100.px-2.py-1.text-xs.font-semibold.text-sky-800(v-if="badgeCount(item.to?.name)" :aria-label="badgeLabel(item.to?.name)") {{ badgeCount(item.to?.name) }}
          svg.h-6.w-6(
            v-if="item.subMenu"
            aria-hidden="true"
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
import { ref, watch, watchEffect, onMounted, onUnmounted } from 'vue'
import MinistryIcon from '@/components/ministries/MinistryIcon.vue'
import { sectionKey as menuKey } from '@/utils/sidebarMenu'
import { useNavigationMenu } from '@/composables/useNavigationMenu'
import { accessIdentity, canOpenRoute } from '@/accessSession'
import { useRoute } from 'vue-router'
import { churchLogo } from '@/churchLogo'
import { taskCount } from '@/views/taskSummary'
import { axios } from '@/axios'
import { useSidebar } from '@/composables/useSidebar'
import flockiLogo from '@/assets/flocki_logo.jpg'

const route = useRoute()
watch([() => accessIdentity.value?.user.id, () => route.name], async ([id, name], old, onCleanup) => {
  if (old[0] !== id) taskCount.value = undefined
  if (!id || name === 'my-tasks') return
  let current = true
  onCleanup(() => { current = false })
  try {
    const { data } = await axios.get('/my-tasks', { params: { count_only: true } })
    if (current) taskCount.value = data.count
  } catch {
    if (current) taskCount.value = undefined
  }
}, { immediate: true })
// Counts are scoped to the signed-in account and fetched on navigation at
// most once every five minutes. No background timer keeps the API awake.
const badgeCounts = ref({ 'my-assignments': undefined, attendance: undefined })
const endpoints = { 'my-assignments': '/ministry-rosters/mine', attendance: '/attendance/outstanding' }
const revisions = { 'my-assignments': 0, attendance: 0 }
const checkedAt = { 'my-assignments': 0, attendance: 0 }
const badgeNames = Object.keys(endpoints)
function clearBadge(name) {
  ++revisions[name]
  checkedAt[name] = 0
  badgeCounts.value[name] = undefined
}
async function refreshBadge(name, force = false) {
  if (!accessIdentity.value?.user.id || !canOpenRoute(name)) {
    clearBadge(name)
    return
  }
  if (!force && checkedAt[name] && Date.now() - checkedAt[name] < 300_000) return
  checkedAt[name] = Date.now()
  const request = ++revisions[name]
  try {
    const { data } = await axios.get(endpoints[name], { params: { count_only: true }, timeout: 15000 })
    if (request === revisions[name]) badgeCounts.value[name] =
      Number.isInteger(data?.count) && data.count >= 0 ? data.count : undefined
  } catch {
    if (request === revisions[name]) badgeCounts.value[name] = undefined
  }
}
watch([() => accessIdentity.value?.user.id, () => route.name, () => canOpenRoute('attendance')], (next, old) => {
  if (next[0] !== old[0]) badgeNames.forEach(clearBadge)
  if (next[2] !== old[2]) clearBadge('attendance')
  badgeNames.forEach(name => void refreshBadge(name))
}, { immediate: true, flush: 'sync' })
function onBadgeChanged(event) {
  if (badgeNames.includes(event.detail)) void refreshBadge(event.detail, true)
}
onMounted(() => window.addEventListener('flocki-navigation-count-changed', onBadgeChanged))
onUnmounted(() => {
  window.removeEventListener('flocki-navigation-count-changed', onBadgeChanged)
  badgeNames.forEach(clearBadge)
})
function badgeCount(name) {
  return name === 'my-tasks' ? taskCount.value : badgeCounts.value[name]
}
function badgeLabel(name) {
  const label = name === 'my-assignments' ? 'assignments awaiting reply' :
    name === 'attendance' ? 'attendance registers outstanding' : 'tasks outstanding'
  return `${badgeCount(name)} ${label}`
}
const { isOpen, close } = useSidebar()
const openSubmenus = ref(new Map())
const logoSrc = ref(churchLogo.value)
watch(churchLogo, url => { logoSrc.value = url })
const useFallbackLogo = () => {
  logoSrc.value = flockiLogo
}

const menuItemClass = "flex items-center gap-0 px-5 sm:px-6 py-2.5 w-full text-sm font-medium text-gray-700 no-underline transition-colors hover:bg-gray-50 hover:text-gray-900"

const { visibleMenu, menuReady, pinsError, refreshPins, pins } = useNavigationMenu()

watch(() => accessIdentity.value?.user.id, () => openSubmenus.value.clear(), { flush: 'sync' })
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
