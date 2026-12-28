import { afterEach, describe, expect, it } from 'vitest'
import { computed } from 'vue'
import { baseLanguage, churchLanguage, formatLocale, language, loginLanguage, setLanguage, tr } from './index'
import { defaultMenu, groupSidebarItems, sectionKey } from '@/utils/sidebarMenu'
import { confirmationSummary, options } from '@/views/Ministries/rosterAnswers'
import { durationInYearsOrMonths } from '@/utils/dates'
import { describeRecurrence, formatTime } from '@/utils/events'
import dayjs from 'dayjs'
import es from './es.json'
import de from './de.json'

afterEach(async () => {
  await setLanguage('en')
  churchLanguage.value = 'en'
  localStorage.clear()
})

describe('Flocki localisation', () => {
  it('keeps keys, named placeholders and valid messages aligned', () => {
    expect(Object.keys(es).sort()).toEqual(Object.keys(de).sort())
    const placeholders = (value: string) => (value.match(/\{\w+\}/g) || []).sort().join()
    for (const catalogue of [es, de]) {
      expect(Object.entries(catalogue).filter(([key, value]) =>
        !value.trim() || placeholders(key) !== placeholders(value))).toEqual([])
    }
  })
  it('reacts without changing menu identities or roster actions', async () => {
    const first = computed(() => defaultMenu[0].name)
    const ids = groupSidebarItems(defaultMenu).map(group => group.id)
    const keys = defaultMenu.map(sectionKey)
    await setLanguage('de')
    expect(first.value).toBe('Übersicht')
    expect(options[0].action).toBe('Zusagen')
    expect(confirmationSummary(1, 2)).toBe('1 von 2 bestätigt')
    await setLanguage('es-MX')
    expect(first.value).toBe('Panel de control')
    expect(document.documentElement.lang).toBe('es')
    expect(formatLocale.value).toBe('es-MX')
    expect(groupSidebarItems(defaultMenu).map(group => group.id)).toEqual(ids)
    expect(defaultMenu.map(sectionKey)).toEqual(keys)
    expect(options[0].action).toBe('Aceptar')
    expect(options[0].value).toBe('accepted')
    expect(tr('No catalogue entry')).toBe('No catalogue entry')
    expect(tr('Return to {site}', { site: 'Blue & Green' })).toBe('Volver a Blue & Green')
  })
  it('keeps sign-in choices local and handles unsupported languages and racing requests', async () => {
    churchLanguage.value = 'es'
    expect(loginLanguage()).toBe('es')
    localStorage.setItem('flocki.login.language', 'de')
    expect(loginLanguage()).toBe('de')
    expect(baseLanguage('unknown')).toBeUndefined()
    await Promise.all([setLanguage('es'), setLanguage('de'), setLanguage('unknown')])
    expect(language.value).toBe('en')
    expect(tr('Save')).toBe('Save')
  })
  it('preserves wall-clock times and translates durations and weekly intervals', async () => {
    await setLanguage('de')
    expect(formatTime('09:00')).toBe('09:00')
    expect(durationInYearsOrMonths(dayjs().subtract(2, 'year').toDate())).toBe('2 Jahre')
    expect(describeRecurrence('2030-01-06', { frequency: 'weekly', interval: 1, weekdays: ['SU'], positions: [], until: null })).toContain('Sonntag')
  })
})
