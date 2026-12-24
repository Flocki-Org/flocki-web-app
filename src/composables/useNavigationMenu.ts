import { computed, inject, onMounted, onUnmounted, provide, ref, watch, type InjectionKey } from 'vue'
import { accessIdentity, canOpenRoute } from '@/accessSession'
import { axios } from '@/axios'
import { navigationRead, navigationDenied } from '@/utils/navigationRead'
import { defaultMinistryPath, effectiveMinistryIcon } from '@/utils/ministryIcons'
import { arrangeMenu, defaultMenu, type MenuSection, type SectionOrder } from '@/utils/sidebarMenu'

type Pin = {
  id: number; name: string; icon?: string | null; ministryType?: string | null; overview?: boolean; groups: { id: number }[]
  ministryMap?: boolean; hasStudyMaps?: boolean; roster?: boolean; events?: boolean; tasks?: boolean; worship?: boolean
}
const PATH = '/navigation/menu-order'

function pinnedItem(pin: Pin): MenuSection {
  const key = 'ministry-' + pin.id
  const subMenu = []
  const ministryId = pin.id
  if (pin.overview || pin.groups.length) {
    let to: NonNullable<MenuSection['to']> = { name: 'ministry-groups', params: { ministryId } }
    if (pin.overview) to = { name: 'ministry', params: { id: ministryId } }
    else if (pin.groups.length === 1) to = { name: 'group', params: { id: pin.groups[0]!.id } }
    subMenu.push({ name: 'Groups', key: key + '-groups', to })
  }
  if (pin.events) {
    subMenu.push({ name: 'Events', key: key + '-events', to: { name: 'ministry-events', params: { ministryId } } })
  }
  if (pin.tasks) {
    subMenu.push({ name: 'Ministry Tasks', key: key + '-tasks', to: { name: 'ministry-tasks', params: { ministryId } } })
  }
  if (pin.roster) {
    subMenu.push({ name: 'Roster', key: key + '-roster', to: { name: 'ministry-schedule', params: { id: ministryId } } })
  }
  if (pin.ministryMap || pin.hasStudyMaps) {
    subMenu.push({ name: 'Address map', key: key + '-map', to: { name: 'ministry-address-map', params: { ministryId } } })
  }
  return { name: pin.name, key, svgIcon: defaultMinistryPath, ministryIcon: effectiveMinistryIcon(pin.icon, pin.ministryType ?? (pin.worship ? 'worship' : undefined)),
    subMenu: subMenu.length ? subMenu : undefined }
}

export function provideNavigationMenu() {
  const pins = ref<Pin[]>([])
  const pinsReady = ref(false)
  const pinsError = ref(false)
  const order = ref<SectionOrder[]>([])
  const orderState = ref<'loading' | 'ready' | 'error'>('loading')
  const saving = ref(false)
  const showNotificationRules = ref(false)
  let accountRevision = 0
  let pinRevision = 0
  let pinLoading = false
  let orderLoading = false
  let rulesLoading = false
  const rulesError = ref(false)
  const hasAccount = () => Boolean(accessIdentity.value?.user.id)

  async function refreshPins(force = false) {
    if (!hasAccount() || (pinLoading && !force)) return
    pinLoading = true
    const request = ++pinRevision
    pinsError.value = false
    try {
      const { data } = await navigationRead(() => axios.get<Pin[]>('/navigation/pinned-ministries', { timeout: 30000 }),
        () => request === pinRevision)
      if (!Array.isArray(data)) throw new Error('Unexpected pinned ministries response')
      if (request === pinRevision) pins.value = data
    } catch (error) {
      if (request === pinRevision) {
        if (navigationDenied(error)) pins.value = []
        pinsError.value = true
      }
    } finally {
      if (request === pinRevision) {
        pinsReady.value = true
        pinLoading = false
      }
    }
  }

  function retryFailedNavigation() {
    if (pinsError.value) void refreshPins()
    if (orderState.value === 'error') void loadOrder()
    if (rulesError.value) void probeNotificationRules()
  }
  function pinsChanged() { void refreshPins(true) }

  async function probeNotificationRules() {
    if (!hasAccount() || rulesLoading) return
    rulesLoading = true
    rulesError.value = false
    const revision = accountRevision
    try {
      const { data } = await navigationRead(() => axios.get<{ canManage?: boolean }>('/notification-rules', {
        params: { capability_only: true }, timeout: 30000,
      }), () => revision === accountRevision)
      if (revision === accountRevision) showNotificationRules.value = data?.canManage === true
    } catch (error) {
      if (revision === accountRevision) {
        if (navigationDenied(error)) showNotificationRules.value = false
        else rulesError.value = true
      }
    } finally {
      if (revision === accountRevision) rulesLoading = false
    }
  }

  async function loadOrder() {
    if (!hasAccount() || saving.value || orderLoading) return
    orderLoading = true
    const revision = accountRevision
    orderState.value = 'loading'
    try {
      const { data } = await navigationRead(() => axios.get<{ sections: SectionOrder[] }>(PATH, { timeout: 30000 }),
        () => revision === accountRevision)
      if (!Array.isArray(data?.sections)) throw new Error('Unexpected menu order response')
      if (revision === accountRevision) {
        order.value = data.sections
        orderState.value = 'ready'
      }
    } catch {
      if (revision === accountRevision) orderState.value = 'error'
    } finally {
      if (revision === accountRevision) orderLoading = false
    }
  }

  async function saveOrder(sections: SectionOrder[], reset = false) {
    if (!hasAccount() || saving.value || orderState.value !== 'ready') return false
    const revision = accountRevision
    saving.value = true
    try {
      const config = { timeout: 10000 }
      const { data } = reset
        ? await axios.delete<{ sections: SectionOrder[] }>(PATH, config)
        : await axios.put<{ sections: SectionOrder[] }>(PATH, { sections }, config)
      if (!Array.isArray(data?.sections)) throw new Error('Unexpected menu order response')
      if (revision !== accountRevision) return false
      order.value = data.sections
      return true
    } finally {
      if (revision === accountRevision) saving.value = false
    }
  }

  watch(() => accessIdentity.value?.user.id, () => {
    ++accountRevision
    ++pinRevision
    pinLoading = orderLoading = rulesLoading = false
    rulesError.value = false
    pins.value = []
    pinsReady.value = false
    pinsError.value = false
    order.value = []
    orderState.value = 'loading'
    saving.value = false
    showNotificationRules.value = false
    void refreshPins()
    void loadOrder()
    void probeNotificationRules()
  }, { immediate: true, flush: 'sync' })
  onMounted(() => window.addEventListener('flocki-pinned-ministries-changed', pinsChanged))
  onMounted(() => window.addEventListener('focus', retryFailedNavigation))
  onUnmounted(() => {
    window.removeEventListener('focus', retryFailedNavigation)
    ++accountRevision
    ++pinRevision
    window.removeEventListener('flocki-pinned-ministries-changed', pinsChanged)
  })

  const availableMenu = computed(() => defaultMenu.flatMap(original => {
    let item = original
    if (item.to?.name === 'songs') {
      const pin = pins.value.find(pin => pin.worship)
      if (!pin) return []
      item = {
        ...item,
        name: pin.name,
        key: 'worship',
        ministryIcon: effectiveMinistryIcon(pin.icon, pin.ministryType ?? (pin.worship ? 'worship' : undefined)),
        subMenu: [...(item.subMenu ?? []).filter(link => canOpenRoute(link.to.name)), ...(pinnedItem(pin).subMenu ?? [])],
      }
    }
    const subMenu = item.to?.name === 'songs' ? item.subMenu : item.subMenu?.filter(link =>
      canOpenRoute(link.to.name) && (link.to.name !== 'notification-rules' || showNotificationRules.value))
    const primary = item.to && canOpenRoute(item.to.name) ? item.to : subMenu?.[0]?.to
    const links: MenuSection[] = primary
      ? [{ ...item, key: item.key ?? item.to!.name, to: primary, subMenu: subMenu?.length ? subMenu : undefined }] : []
    if (item.to?.name === 'ministries') links.push(...pins.value.filter(pin => !pin.worship).map(pinnedItem))
    return links
  }))
  const visibleMenu = computed(() => arrangeMenu(availableMenu.value, order.value))
  const menuReady = computed(() => pinsReady.value && orderState.value !== 'loading')
  const navigationError = computed(() => pinsError.value || orderState.value === 'error' || rulesError.value)
  const context = { pins, pinsError, pinsReady, refreshPins, order, orderState, loadOrder, saveOrder, saving,
    availableMenu, visibleMenu, menuReady, navigationError, retryFailedNavigation }
  provide(NAVIGATION_MENU, context)
  return context
}

const NAVIGATION_MENU: InjectionKey<ReturnType<typeof provideNavigationMenu>> = Symbol('navigation-menu')

export function useNavigationMenu() {
  const menu = inject(NAVIGATION_MENU)
  if (!menu) throw new Error('Navigation menu requires AuthenticatedLayout')
  return menu
}
