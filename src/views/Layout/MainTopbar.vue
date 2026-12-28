<script setup lang="ts">
import { tr } from '@/i18n'
import { accessIdentity, canOpenRoute } from '@/accessSession'
import { Menu, MenuButton, MenuItems, MenuItem } from '@headlessui/vue'
import { useRoute } from 'vue-router'
import { useNavigationMenu } from '@/composables/useNavigationMenu'
import { computed, ref } from 'vue'
import { useAuth } from '@websanova/vue-auth'
import { useSidebar } from '@/composables/useSidebar'
import { endBrowserSession } from '@/browserSession'
import ProfileAvatar from '@/components/ProfileAvatar.vue'
import GlobalSearch from './GlobalSearch.vue'
import NotificationBell from '@/components/notifications/NotificationBell.vue'

const route = useRoute()
const { visibleMenu } = useNavigationMenu()
const ministryTrail = computed(() => {
  const ministries = visibleMenu.value.find(item => item.key === 'ministries')
  for (const ministry of ministries?.subMenu ?? []) {
    const page = ministry.subMenu?.find(link => link.to.name === route.name &&
      Object.entries(link.to.params ?? {}).every(([key, value]) => String(value) === route.params[key]))
    if (page) return [ministry.name, page.name]
  }
  return null
})

const auth = useAuth()
const { toggle } = useSidebar()

const logoutError = ref(false)
const signingOut = ref(false)
const logout = async () => {
  if (signingOut.value) return
  signingOut.value = true
  logoutError.value = false
  try {
    await endBrowserSession()
    await auth.logout({ makeRequest: false, redirect: { name: 'login' } })
  } catch {
    logoutError.value = true
  } finally {
    signingOut.value = false
  }
}
</script>

<template lang="pug">
nav.relative.z-30.bg-white.border-b.border-gray-200.flex.items-center.gap-2(
  class="h-[64px] px-main-lr lg:ml-menu sm:gap-3"
)
  button.inline-flex.shrink-0.items-center.justify-center.w-9.h-9.rounded-md.text-gray-600(
    type="button"
    class="hover:bg-gray-100 lg:hidden"
    :aria-label="tr('Open navigation menu')"
    @click="toggle()"
  )
    svg.h-5.w-5(
      viewBox="0 0 24 24"
      aria-hidden="true"
    )
      path(
        fill="currentColor"
        d="M3,6H21V8H3V6M3,11H21V13H3V11M3,16H21V18H3V16Z"
      )

  .hidden.min-w-0.items-center.gap-2.text-sm.text-slate-600(v-if="ministryTrail" class="md:flex" :aria-label="tr('Current ministry')")
    span.truncate {{ ministryTrail[0] }}
    span(aria-hidden="true") /
    span.shrink-0.font-semibold.text-ink {{ ministryTrail[1] }}
  GlobalSearch

  p.absolute.right-3.top-full.z-20.mt-2.rounded-md.border.border-rose-200.bg-white.p-3.text-sm.text-rose-800.shadow-lg(
    v-if="logoutError"
    role="alert"
  ) {{ tr('Couldn’t sign out. Check your connection and try again.') }}

  .ml-auto.flex.shrink-0.items-center.gap-1
    NotificationBell

    Menu.relative.inline-block.z-10(
      as="div"
    )
      MenuButton.rounded-md(
        :aria-label="tr('Account menu')"
      )
        .flex.flex-row.items-center.rounded-md.border.border-transparent.py-1.transition-colors.cursor-pointer(
          class="px-1.5 hover:border-gray-200 hover:bg-gray-50"
        )
          ProfileAvatar.h-7.w-7(class="sm:mr-2")
          span.mr-1.text-sm.font-medium.text-gray-700(
            class="hidden md:inline"
          ) {{ accessIdentity?.user.firstName || "Account" }}
          svg.h-4.w-4.text-gray-500(
            viewBox="0 0 24 24"
            aria-hidden="true"
          )
            path(
              fill="currentColor"
              d="M7.41,8.58L12,13.17L16.59,8.58L18,10L12,16L6,10L7.41,8.58Z"
            )

      transition(
        enter-active-class="transition duration-100 ease-out"
        enter-from-class="transform scale-95 opacity-0"
        enter-to-class="transform scale-100 opacity-100"
        leave-active-class="transition duration-75 ease-in"
        leave-from-class="transform scale-100 opacity-100"
        leave-to-class="transform scale-95 opacity-0"
      )
        MenuItems.absolute.right-0.mt-2.w-44.origin-top-right.divide-y.divide-gray-100.rounded-md.bg-white.shadow-lg.ring-1(class="ring-black/5 focus:outline-hidden")
          .px-1.py-1
            MenuItem(v-slot="{ active }")
              router-link.group.flex.w-full.items-center.rounded-md.px-2.py-2.text-sm(
                :class="[active ? 'bg-sky-50 text-sky-800' : 'text-gray-700']"
                :to="{ name: 'my-profile' }"
              ) {{ tr('My Profile') }}
            MenuItem(v-if="canOpenRoute('users-and-access')" v-slot="{ active }")
              router-link.group.flex.w-full.items-center.rounded-md.px-2.py-2.text-sm(
                :class="[active ? 'bg-sky-50 text-sky-800' : 'text-gray-700']"
                :to="{ name: 'users-and-access' }"
              ) {{ tr('Users & Access') }}
          .px-1.py-1
            MenuItem(v-slot="{ active }")
              button.group.flex.w-full.items-center.rounded-md.px-2.py-2.text-sm(
                :class="[active ? 'bg-sky-50 text-sky-800' : 'text-gray-700']"
                :disabled="signingOut"
                @click="logout()"
              ) {{ tr('Log out') }}

</template>
