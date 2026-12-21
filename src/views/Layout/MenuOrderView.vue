<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { VueDraggable } from 'vue-draggable-plus'
import { accessIdentity } from '@/accessSession'
import { useNavigationMenu } from '@/composables/useNavigationMenu'
import { arrangeMenu, sectionKey, linkKey, mergeMenuOrder, moveMenuItem, type MenuLink, type MenuSection } from '@/utils/sidebarMenu'
import MinistryIcon from '@/components/ministries/MinistryIcon.vue'
import MenuDragHandle from '@/components/navigation/MenuDragHandle.vue'
import MenuMoveButtons from '@/components/navigation/MenuMoveButtons.vue'

const menu = useNavigationMenu()
const { order, orderState, saving, pinsError, menuReady, availableMenu } = menu
const draft = ref<typeof order.value | null>(null)
const resetRequested = ref(false)
const expanded = ref(new Set<string>())
const message = ref('')
const error = ref('')
const sections = computed(() => arrangeMenu(availableMenu.value, resetRequested.value ? [] : draft.value ?? order.value))
const dirty = computed(() => resetRequested.value || (draft.value !== null &&
  JSON.stringify(draft.value) !== JSON.stringify(mergeMenuOrder(order.value, menu.visibleMenu.value))))
const editable = computed(() => menuReady.value && orderState.value === 'ready')

const dragOptions = {
  animation: 150,
  ghostClass: 'menu-placeholder',
  forceFallback: true,
  fallbackOnBody: true,
  fallbackTolerance: 4,
}

watch(() => accessIdentity.value?.user.id, () => {
  discard()
  expanded.value.clear()
}, { flush: 'sync' })

function toggle(key: string) {
  if (expanded.value.has(key)) expanded.value.delete(key)
  else expanded.value.add(key)
}
function setDraft(next: MenuSection[], announcement: string) {
  if (!editable.value || saving.value) return
  resetRequested.value = false
  draft.value = mergeMenuOrder(order.value, next)
  error.value = ''
  message.value = announcement
}
function moveSection(index: number, step: -1 | 1) {
  const item = sections.value[index]
  const next = moveMenuItem(sections.value, index, step)
  if (item && next !== sections.value) setDraft(next, `${item.name} moved to position ${index + step + 1}.`)
}
function setLinks(section: MenuSection, links: MenuLink[], announcement: string) {
  setDraft(sections.value.map(row => row === section ? { ...row, subMenu: links } : row), announcement)
}
function moveLink(section: MenuSection, index: number, step: -1 | 1) {
  const links = section.subMenu ?? []
  const item = links[index]
  const next = moveMenuItem(links, index, step)
  if (item && links !== next) {
    setLinks(section, next, `${item.name} moved to position ${index + step + 1} in ${section.name}.`)
  }
}
function discard() {
  draft.value = null
  resetRequested.value = false
  error.value = ''
  message.value = ''
}
function previewDefault() {
  discard()
  resetRequested.value = order.value.length > 0
  message.value = resetRequested.value ? 'Showing the default order. Save to apply it.' : 'Showing the default order.'
}
async function save() {
  if (!editable.value || !dirty.value || saving.value) return
  const userId = accessIdentity.value?.user.id
  const reset = resetRequested.value
  error.value = ''
  try {
    if (await menu.saveOrder(mergeMenuOrder(order.value, sections.value), reset)) {
      discard()
      message.value = reset ? 'Default menu order restored.' : 'Your menu order was saved.'
    }
  } catch {
    if (userId === accessIdentity.value?.user.id) error.value = 'Couldn’t save your menu order. Your changes are still here. Try again.'
  }
}
</script>

<template>
  <main class="app-page">
    <div class="app-page-section">
      <div class="mx-auto max-w-3xl">
        <header class="mb-5 sm:mb-7">
          <p class="mb-1 text-xs font-semibold uppercase tracking-widest text-sky-800">Settings</p>
          <h1 class="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">Menu order</h1>
          <p class="mt-2 max-w-xl text-sm leading-relaxed text-slate-600">Drag the handles or use the arrows to reorder your sidebar. Open a section to move links within it. Only your menu changes.</p>
        </header>

        <p v-if="!menuReady" class="text-sm text-slate-600" role="status">Loading your menu…</p>
        <div v-else-if="orderState === 'error'" class="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700" role="alert">
          Your saved menu order couldn’t load.
          <button type="button" class="app-link-btn ml-2" @click="menu.loadOrder()">Retry</button>
        </div>
        <template v-else>
          <p v-if="pinsError" class="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Some pinned ministries couldn’t load. Their saved positions are kept.
            <button type="button" class="ml-1 font-semibold underline" @click="menu.refreshPins()">Retry</button>
          </p>
          <VueDraggable tag="ol" aria-label="Menu sections" class="space-y-2"
            v-bind="dragOptions" handle=".section-handle" :disabled="saving || sections.length < 2"
            :model-value="sections" @update:model-value="setDraft($event, 'Menu sections reordered.')">
            <li v-for="(section, index) in sections" :key="sectionKey(section)"
              class="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div class="flex items-center gap-1 px-1 py-1 sm:gap-2 sm:px-3">
                <MenuDragHandle class="section-handle" :item="section.name" :disabled="saving || sections.length < 2" />
                <component :is="section.subMenu ? 'button' : 'span'"
                  :type="section.subMenu ? 'button' : undefined"
                  :aria-expanded="section.subMenu ? expanded.has(sectionKey(section)) : undefined"
                  :aria-controls="section.subMenu ? `menu-links-${sectionKey(section)}` : undefined"
                  class="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-1 sm:gap-3 text-left focus-visible:outline-2 focus-visible:outline-sky-500"
                  :class="{ 'hover:bg-slate-50': section.subMenu }" @click="section.subMenu && toggle(sectionKey(section))">
                  <span class="grid size-8 shrink-0 place-items-center rounded-lg bg-sky-50 text-sky-800">
                    <MinistryIcon v-if="section.ministryIcon" class="size-4" :icon="section.ministryIcon" />
                    <svg v-else class="size-4" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" :d="section.svgIcon" /></svg>
                  </span>
                  <span class="min-w-0 flex-1 break-words text-sm font-semibold text-slate-800">{{ section.name }}</span>
                  <span v-if="section.subMenu" class="hidden shrink-0 text-xs text-slate-500 sm:inline">{{ section.subMenu.length }} {{ section.subMenu.length === 1 ? 'link' : 'links' }}</span>
                  <svg v-if="section.subMenu" :class="{ 'rotate-180': expanded.has(sectionKey(section)) }" class="size-4 shrink-0 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                </component>
                <MenuMoveButtons :item="section.name" :first="index === 0" :last="index === sections.length - 1" :busy="saving" @move="moveSection(index, $event)" />
              </div>
              <VueDraggable v-if="section.subMenu" v-show="expanded.has(sectionKey(section))" tag="ol"
                :id="`menu-links-${sectionKey(section)}`" v-bind="dragOptions" handle=".link-handle"
                :disabled="saving || section.subMenu.length < 2" :model-value="section.subMenu"
                @update:model-value="setLinks(section, $event, `${section.name} links reordered.`)"
                :aria-label="`${section.name} links`" class="border-t border-slate-100 bg-slate-50/70 py-1 pl-5 pr-1 sm:pl-12 sm:pr-3">
                <li v-for="(link, subIndex) in section.subMenu" :key="linkKey(link)" class="flex items-center gap-2 border-l-2 border-sky-100 pl-1">
                  <MenuDragHandle class="link-handle" :item="link.name" :disabled="saving || section.subMenu.length < 2" />
                  <span class="min-w-0 flex-1 break-words text-sm text-slate-700">{{ link.name }}</span>
                  <MenuMoveButtons :item="`${link.name} in ${section.name}`" :first="subIndex === 0"
                    :last="subIndex === section.subMenu.length - 1" :busy="saving" @move="moveLink(section, subIndex, $event)" />
                </li>
              </VueDraggable>
            </li>
          </VueDraggable>
          <div class="sticky bottom-0 mt-4 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm sm:px-4">
            <p v-if="error" role="alert" class="mb-2 text-sm text-red-700">{{ error }}</p>
            <p :class="message.startsWith('Your menu order') || message.startsWith('Default menu order') || resetRequested ? 'mb-2 text-sm text-sky-800' : 'sr-only'" role="status">{{ message }}</p>
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" class="min-h-11 text-sm font-medium text-slate-600 hover:text-sky-800 disabled:opacity-45" :disabled="saving || (!dirty && !order.length)" @click="previewDefault">Restore default</button>
              <div class="ml-auto flex items-center gap-2">
                <button v-if="dirty" type="button" class="app-link-btn min-h-11" :disabled="saving" @click="discard">Discard</button>
                <button type="button" class="min-h-11 rounded-lg bg-sky-800 px-4 text-sm font-semibold text-white hover:bg-sky-900 disabled:bg-slate-100 disabled:text-slate-500"
                  :disabled="!dirty || saving" @click="save">{{ saving ? 'Saving…' : 'Save order' }}</button>
              </div>
            </div>
          </div>
        </template>
      </div>
    </div>
  </main>
</template>

<style scoped>
.menu-placeholder {
  background-color: var(--color-sky-50);
  border-color: var(--color-sky-500);
}
.menu-placeholder > * {
  opacity: 0.4;
}
</style>
