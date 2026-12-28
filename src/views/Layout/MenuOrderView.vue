<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, ref, watch } from 'vue'
import { VueDraggable } from 'vue-draggable-plus'
import { accessIdentity } from '@/accessSession'
import { useNavigationMenu } from '@/composables/useNavigationMenu'
import { arrangeMenu, groupSidebarItems, sectionKey, linkKey, mergeMenuOrder, moveMenuItem, type MenuLink, type MenuSection } from '@/utils/sidebarMenu'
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
const sections = computed(() => arrangeMenu(availableMenu.value.filter(item => !resetRequested.value || !item.shortcut), resetRequested.value ? [] : draft.value ?? order.value))
const groupedSections = computed(() => groupSidebarItems(sections.value))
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
function groupedDraft(label: string, items: MenuSection[]) {
  return groupedSections.value.flatMap(group => group.label === label ? items : group.items)
}
function setGroup(label: string, items: MenuSection[], announcement: string) {
  setDraft(groupedDraft(label, items), announcement)
}
function moveSection(label: string, index: number, step: -1 | 1) {
  const group = groupedSections.value.find(row => row.label === label)
  const item = group?.items[index]
  if (!group || !item) return
  const next = moveMenuItem(group.items, index, step)
  if (next !== group.items) setGroup(label, next, `${item.name} moved to position ${index + step + 1} in ${label}.`)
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
function setNestedLinks(section: MenuSection, parent: MenuLink, links: MenuLink[]) {
  setLinks(section, (section.subMenu ?? []).map(row => row === parent ? { ...row, subMenu: links } : row), parent.name + ' links reordered.')
}
function moveNestedLink(section: MenuSection, parent: MenuLink, index: number, step: -1 | 1) {
  const links = parent.subMenu ?? []
  const next = moveMenuItem(links, index, step)
  if (next !== links) setNestedLinks(section, parent, next)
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
  message.value = resetRequested.value ? tr('Showing the default order without personal pins. Save to apply it.') : tr('Showing the default order.')
}
async function save() {
  if (!editable.value || !dirty.value || saving.value) return
  const userId = accessIdentity.value?.user.id
  const reset = resetRequested.value
  error.value = ''
  try {
    if (await menu.saveOrder(mergeMenuOrder(order.value, sections.value), reset)) {
      discard()
      message.value = reset ? tr('Default menu order restored.') : tr('Your menu order was saved.')
    }
  } catch {
    if (userId === accessIdentity.value?.user.id) error.value = tr('Couldn’t save your menu order. Your changes are still here. Try again.')
  }
}
</script>

<template>
  <main class="app-page flex h-[calc(100dvh-4rem)] flex-col overflow-hidden">
    <div class="app-page-section flex min-h-0 flex-1 flex-col">
      <div class="flex min-h-0 w-full max-w-3xl flex-1 flex-col">
        <header class="mb-5 shrink-0">
          <p class="app-settings-label">{{ tr('Settings') }}</p>
          <h1>{{ tr('Menu order') }}</h1>
          <p class="mt-2 max-w-xl text-sm leading-relaxed text-slate-600">{{ tr('The order of the side menu can be adjusted.') }}</p>
        </header>

        <p v-if="!menuReady" class="text-sm text-slate-600" role="status">{{ tr('Loading your menu…') }}</p>
        <div v-else-if="orderState === 'error'" class="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700" role="alert">
          {{ tr('Your saved menu order couldn’t load.') }}
          <button type="button" class="app-link-btn ml-2" @click="menu.loadOrder()">{{ tr('Retry') }}</button>
        </div>
        <template v-else>
          <div class="min-h-0 flex-1 overflow-y-auto pb-4">
          <p v-if="pinsError" class="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {{ tr('Some ministries couldn’t load. Their saved positions are kept.') }}
            <button type="button" class="ml-1 font-semibold underline" @click="menu.refreshPins()">{{ tr('Retry') }}</button>
          </p>
          <section v-for="group in groupedSections" :key="group.id" class="mb-5 last:mb-0">
            <h2 class="mb-2 text-xs font-semibold uppercase tracking-widest text-slate-500">{{ tr(group.label) }}</h2>
            <VueDraggable tag="ol" :aria-label="tr(group.label) + tr(' menu sections')" class="space-y-2"
              v-bind="dragOptions" handle=".section-handle" :disabled="saving || group.items.length < 2"
              :model-value="group.items" @update:model-value="setGroup(group.label, $event, group.label + ' menu sections reordered.')">
            <li v-for="(section, index) in group.items" :key="sectionKey(section)"
              class="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div class="flex items-center gap-1 px-1 py-1 sm:gap-2 sm:px-3">
                <MenuDragHandle class="section-handle" :item="section.name" :disabled="saving || group.items.length < 2" />
                <component :is="section.subMenu && !section.shortcut ? 'button' : 'span'"
                  :type="section.subMenu && !section.shortcut ? 'button' : undefined"
                  :aria-expanded="section.subMenu && !section.shortcut ? expanded.has(sectionKey(section)) : undefined"
                  :aria-controls="section.subMenu && !section.shortcut ? `menu-links-${sectionKey(section)}` : undefined"
                  class="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-1 sm:gap-3 text-left focus-visible:outline-2 focus-visible:outline-sky-500"
                  :class="{ 'hover:bg-slate-50': section.subMenu && !section.shortcut }" @click="section.subMenu && !section.shortcut && toggle(sectionKey(section))">
                  <span class="grid size-8 shrink-0 place-items-center rounded-lg bg-sky-50 text-sky-800">
                    <MinistryIcon v-if="section.ministryIcon" class="size-4" :icon="section.ministryIcon" />
                    <svg v-else class="size-4" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" :d="section.svgIcon" /></svg>
                  </span>
                  <span class="min-w-0 flex-1 break-words text-sm font-semibold text-slate-800">{{ section.name }}</span>
                  <span v-if="section.shortcut" class="text-xs font-medium text-sky-700">{{ tr('Pinned') }}</span>
                  <span v-else-if="section.subMenu" class="hidden shrink-0 text-xs text-slate-500 sm:inline">{{ section.subMenu.length }} {{ section.subMenu.length === 1 ? 'link' : 'links' }}</span>
                  <svg v-if="section.subMenu && !section.shortcut" :class="{ 'rotate-180': expanded.has(sectionKey(section)) }" class="size-4 shrink-0 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                </component>
                <MenuMoveButtons :item="section.name" :first="index === 0" :last="index === group.items.length - 1" :busy="saving" @move="moveSection(group.label, index, $event)" />
              </div>
              <VueDraggable v-if="section.subMenu && !section.shortcut" v-show="expanded.has(sectionKey(section))" tag="ol"
                :id="`menu-links-${sectionKey(section)}`" v-bind="dragOptions" handle=".link-handle"
                :disabled="saving || section.subMenu.length < 2" :model-value="section.subMenu"
                @update:model-value="setLinks(section, $event, `${section.name} links reordered.`)"
                :aria-label="`${section.name} links`" class="border-t border-slate-100 bg-slate-50/70 py-1 pl-5 pr-1 sm:pl-12 sm:pr-3">
                <li v-for="(link, subIndex) in section.subMenu" :key="linkKey(link)" class="border-l-2 border-sky-100 pl-1">
                  <div class="flex items-center gap-1 sm:gap-2">
                    <MenuDragHandle class="link-handle" :item="link.name" :disabled="saving || section.subMenu.length < 2" />
                    <button v-if="link.subMenu" type="button" class="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left text-sm font-medium text-slate-700 hover:text-sky-800"
                      :aria-expanded="expanded.has(linkKey(link))" @click="toggle(linkKey(link))">
                      <MinistryIcon v-if="link.ministryIcon" class="size-4 shrink-0" :icon="link.ministryIcon" />
                      <span class="min-w-0 flex-1 break-words">{{ link.name }}</span>
                      <svg :class="{ 'rotate-180': expanded.has(linkKey(link)) }" class="size-4 shrink-0 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                    </button>
                    <span v-else class="min-w-0 flex-1 break-words text-sm text-slate-700">{{ link.name }}</span>
                    <button v-if="link.ministryId" type="button" class="grid size-9 shrink-0 place-items-center rounded-md hover:bg-sky-50 disabled:opacity-40"
                      :class="menu.isPinned(linkKey(link)) ? 'text-sky-700' : 'text-slate-400'"
                      :aria-label="(menu.isPinned(linkKey(link)) ? tr('Unpin ') : tr('Pin ')) + link.name"
                      :aria-pressed="menu.isPinned(linkKey(link))" :disabled="saving || dirty"
                      :title="dirty ? tr('Save or discard your order changes first') : (menu.isPinned(linkKey(link)) ? tr('Unpin ') : tr('Pin ')) + link.name"
                      @click="menu.togglePin(linkKey(link))">
                      <svg class="size-4" viewBox="0 0 24 24" :fill="menu.isPinned(linkKey(link)) ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M16 3v2h-1v6l3 3v2h-5v5h-2v-5H6v-2l3-3V5H8V3z" /></svg>
                    </button>
                    <MenuMoveButtons :item="`${link.name} in ${section.name}`" :first="subIndex === 0"
                      :last="subIndex === section.subMenu.length - 1" :busy="saving" @move="moveLink(section, subIndex, $event)" />
                  </div>
                  <VueDraggable v-if="link.subMenu" v-show="expanded.has(linkKey(link))" tag="ol"
                    :id="`menu-links-${linkKey(link)}`" v-bind="dragOptions" handle=".leaf-handle"
                    :disabled="saving || link.subMenu.length < 2" :model-value="link.subMenu"
                    @update:model-value="setNestedLinks(section, link, $event)"
                    :aria-label="`${link.name} links`" class="ml-3 border-l border-slate-200 pl-1 sm:ml-9">
                    <li v-for="(leaf, leafIndex) in link.subMenu" :key="linkKey(leaf)" class="flex items-center gap-1">
                      <MenuDragHandle class="leaf-handle" :item="leaf.name" :disabled="saving || link.subMenu.length < 2" />
                      <span class="min-w-0 flex-1 break-words text-sm text-slate-700">{{ leaf.name }}</span>
                      <MenuMoveButtons :item="`${leaf.name} in ${link.name}`" :first="leafIndex === 0"
                        :last="leafIndex === link.subMenu.length - 1" :busy="saving" @move="moveNestedLink(section, link, leafIndex, $event)" />
                    </li>
                  </VueDraggable>
                </li>
              </VueDraggable>
            </li>
            </VueDraggable>
          </section>
          </div>
          <div class="mt-4 shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm sm:px-4">
            <p v-if="menu.pinError.value" role="alert" class="mb-2 text-sm text-red-700">{{ menu.pinError.value }}</p>
            <p v-if="error" role="alert" class="mb-2 text-sm text-red-700">{{ error }}</p>
            <p :class="message.startsWith('Your menu order') || message.startsWith('Default menu order') || resetRequested ? 'mb-2 text-sm text-sky-800' : 'sr-only'" role="status">{{ message }}</p>
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" class="min-h-11 text-sm font-medium text-slate-600 hover:text-sky-800 disabled:opacity-45" :disabled="saving || (!dirty && !order.length)" @click="previewDefault">{{ tr('Restore default') }}</button>
              <div class="ml-auto flex items-center gap-2">
                <button v-if="dirty" type="button" class="app-link-btn min-h-11" :disabled="saving" @click="discard">{{ tr('Discard') }}</button>
                <button type="button" class="min-h-11 rounded-lg bg-sky-800 px-4 text-sm font-semibold text-white hover:bg-sky-900 disabled:bg-slate-100 disabled:text-slate-500"
                  :disabled="!dirty || saving" @click="save">{{ saving ? tr('Saving…') : tr('Save order') }}</button>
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
