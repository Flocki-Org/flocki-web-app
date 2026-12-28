import 'dayjs/locale/de'
import 'dayjs/locale/es'
import { computed, ref } from 'vue'
import { createI18n } from 'vue-i18n'

export const languages = { en: 'English', es: 'Español', de: 'Deutsch' } as const
type Language = keyof typeof languages
type Messages = Record<string, string>
const loaders = {
  es: () => import('./es.json'),
  de: () => import('./de.json'),
}
const defaults = { en: 'en-ZA', es: 'es-ES', de: 'de-DE' }
export const language = ref<Language>('en')
const region = ref('en-ZA')
export const churchLanguage = ref('en')
export const languageError = ref(false)
export const formatLocale = computed(() => region.value)
export const baseLanguage = (tag?: string | null): Language | undefined => {
  const base = tag?.toLowerCase().split('-')[0]
  return base === 'es' || base === 'de' || base === 'en' ? base : undefined
}

// Only compiled message functions are registered. Catalogue punctuation, links and
// email addresses stay literal, and Vue escapes rendered text as usual.
const i18n = createI18n({
  legacy: false, locale: 'en', fallbackLocale: 'en', messages: { en: {}, es: {}, de: {} },
  messageResolver: (obj, key) => Object.hasOwn(obj as object, key) ? (obj as Record<string, never>)[key] : null,
})
const loaded = new Set<Language>(['en'])
let revision = 0
export async function setLanguage(tag?: string | null) {
  const request = ++revision
  const lang = baseLanguage(tag) ?? 'en'
  languageError.value = false
  if (lang !== 'en' && !loaded.has(lang)) {
    try {
      const messages: Messages = (await loaders[lang]()).default
      i18n.global.setLocaleMessage(lang, Object.fromEntries(Object.entries(messages).map(([key, text]) =>
        [key, () => text])))
      loaded.add(lang)
    } catch {
      if (request === revision) languageError.value = true
      return
    }
  }
  if (request !== revision) return
  i18n.global.locale.value = lang
  language.value = lang
  const browser = navigator.languages?.find(value => value.startsWith(lang + '-'))
  region.value = tag && /^(en-ZA|es-(ES|MX)|de-(DE|AT|CH))$/.test(tag) ? tag : browser || defaults[lang]
  document.documentElement.lang = lang
  document.documentElement.dir = 'ltr'
}

// English source messages are also the fallback. Only call this for product
// copy, never for user content, route IDs or values sent back to the server.
export function tr(source: string, params?: Record<string, string | number>): string {
  if (!source) return source
  const translated = language.value !== 'en' && i18n.global.te(source)
    ? i18n.global.t(source) : source
  const formatted = translated === source ? source : source.match(/^\s*/)?.[0] + translated.trim() + source.match(/\s*$/)?.[0]
  return params ? formatted.replace(/\{(\w+)\}/g, (token, name) =>
    Object.hasOwn(params, name) ? String(params[name]) : token) : formatted
}

export function loginLanguage() {
  try { return baseLanguage(localStorage.getItem('flocki.login.language')) || churchLanguage.value }
  catch { return churchLanguage.value }
}
export function chooseLoginLanguage(tag: string) {
  try { localStorage.setItem('flocki.login.language', tag) } catch { /* storage disabled */ }
  return setLanguage(tag)
}
export function setChurchLanguage(tag?: string) {
  churchLanguage.value = baseLanguage(tag) ? tag! : 'en'
}
