<script setup lang="ts">
import { formatLocale, tr } from '@/i18n'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/manrope'
import '@fontsource-variable/newsreader'
import '@fontsource-variable/plus-jakarta-sans'
import { computed, ref } from 'vue'
import { href, ink, singlePage, visiblePages, youtube, type Data } from './site'
const props = defineProps<{
  data: Data
  slug: string
  image: (id: number) => string
  previewing?: boolean
}>()
const emit = defineEmits<{ navigate: [slug: string] }>()
const site = computed(() => props.data.site)
const single = computed(() => singlePage(site.value))
const pages = computed(() => visiblePages(props.data))
const menuPages = computed(() => pages.value.filter((p) => p.showInMenu !== false))
const sections = computed(() => {
  if (single.value) return pages.value
  return [pages.value.find((p) => p.slug === props.slug) || pages.value[0]]
})
const url = (slug: string) => (single.value ? '#' + slug : '/web' + (slug === 'home' ? '' : '/' + slug))
const menu = ref(false)
function go(event: MouseEvent, slug: string) {
  menu.value = false
  if (props.previewing) {
    event.preventDefault()
    emit('navigate', slug)
  }
}
const date = (day: string) =>
  new Date(day + 'T12:00:00').toLocaleDateString(formatLocale.value, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
const query = ref('')
const limit = ref(9)
const sermons = computed(() =>
  props.data.sermons.filter((s) =>
    [s.title, s.speaker, s.series, s.passage, s.day]
      .join(' ')
      .toLowerCase()
      .includes(query.value.trim().toLowerCase()),
  ),
)
const playing = ref('')
const visit = computed(() => pages.value.find((p) => p.slug === 'visit'))
const nextService = computed(() => props.data.services[0])
const earlierEvent = computed(() => props.data.events.find(event =>
  nextService.value && event.day && event.day < nextService.value.day))
const regularServices = computed(() => props.data.regularServices ?? [])
function regularTime(start: string | null, end: string | null) {
  return start && end ? `${start}–${end}` : start
}
const dayLabel = (day: string) =>
  new Date(day + 'T12:00:00').toLocaleDateString(formatLocale.value, {
    day: 'numeric',
    month: 'short',
  })
const contact = computed(() => pages.value.some((p) => p.slug === 'contact'))
</script>
<template>
  <div
    class="church"
    :class="[site.theme, { standalone: !previewing }]"
    :style="{
      '--primary': site.primary,
      '--accent': site.accent,
      '--ink': ink(site.primary),
      '--button': ink(site.accent),
      '--type':
        site.font === 'Theme'
          ? null
          : ['Georgia', 'Arial', 'Verdana'].includes(site.font)
            ? site.font
            : site.font + ' Variable',
    }"
  >
    <header>
      <a
        class="brand"
        :class="{ lockup: site.lockup && site.logo }"
        :href="url('home')"
        @click="go($event, 'home')"
        :aria-label="site.name"
      >
        <img
          v-if="site.logo && image(site.logo)"
          :src="image(site.logo)"
          :alt="site.lockup ? site.name : ''"
        />
        <span v-if="!site.lockup || !site.logo || !image(site.logo)" class="wordmark">{{ site.name }}</span>
      </a>
      <button
        v-if="menuPages.length"
        class="toggle"
        type="button"
        :aria-expanded="menu"
        @click="menu = !menu"
      >
        {{ menu ? tr('Close') : tr('Menu') }}
      </button>
      <nav :class="{ open: menu }" :aria-label="tr('Church pages')">
        <a
          v-for="p in menuPages"
          :key="p.slug"
          :href="url(p.slug)"
          :aria-current="p.slug === slug ? (single ? 'location' : 'page') : undefined"
          @click="go($event, p.slug)"
          >{{ p.label }}</a
        >
      </nav>
    </header>
    <main>
      <section v-for="p in sections" :id="p.slug" :key="p.slug" :class="{ hero: p.slug === 'home' }">
        <div
          class="intro"
          :class="{
            photo: p.image && image(p.image),
            panorama: p.slug === 'home' && site.heroStyle === 'panoramic' && p.image && image(p.image),
          }"
        >
          <img
            v-if="p.image && image(p.image)"
            :src="image(p.image)"
            :alt="p.alt"
            :loading="p.slug === 'home' ? 'eager' : 'lazy'"
          />
          <div class="copy">
            <span v-if="p.slug === 'home' && site.address" class="eyebrow">{{ site.address }}</span>
            <h1 v-if="p.slug === 'home' || !single">
              {{ p.heading || (p.slug === 'home' ? tr('Welcome to ') + site.name : p.label) }}
            </h1>
            <h2 v-else>{{ p.heading || p.label }}</h2>
            <p v-if="p.body">{{ p.body }}</p>
            <a
              v-if="p.button && href(p.link)"
              class="cta"
              :href="href(p.link)"
              target="_blank"
              rel="noopener noreferrer"
              >{{ p.button }}</a
            >
            <a
              v-else-if="p.slug === 'home' && visit"
              class="cta"
              :href="url('visit')"
              @click="go($event, 'visit')"
              >{{ tr('Plan your visit') }}
              <svg
                width="18"
                height="18"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                aria-hidden="true"
              >
                <path d="M3 10h14m-6-6 6 6-6 6" /></svg
            ></a>
          </div>
        </div>
        <div v-if="(p.slug === 'visit' || p.slug === 'contact') && site.address" class="address">
          <a
            :href="'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(site.address)"
            target="_blank"
            rel="noopener noreferrer"
            class="directions"
          >
            <svg
              aria-hidden="true"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
            >
              <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
              <circle cx="12" cy="10" r="2.5" />
            </svg>
            {{ site.address }}
          </a>
        </div>
        <div v-if="p.slug === 'contact'" class="links">
          <a v-if="site.phone" :href="'tel:' + site.phone">{{ site.phone }}</a>
          <a v-if="site.email" :href="'mailto:' + site.email">{{ site.email }}</a>
          <a
            v-for="link in site.social.filter(href)"
            :key="link"
            :href="href(link)"
            target="_blank"
            rel="noopener noreferrer"
            >{{ link.split('/')[2] }}</a
          >
        </div>
        <aside v-if="p.slug === 'home' && nextService" class="next">
          <div class="calendar">
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              aria-hidden="true"
            >
              <rect x="3" y="5" width="18" height="16" rx="3" />
              <path d="M7 2v6M17 2v6M3 11h18M7 15h3m2 0h3" />
            </svg>
          </div>
          <div>
            <small>{{ tr('Next regular service') }}</small><strong>{{ nextService.title }}</strong>
          </div>
          <div class="when">
            {{ date(nextService.day) }} <b>{{ nextService.time }}</b>
          </div>
          <a v-if="earlierEvent && pages.some(page => page.slug === 'events')" :href="url('events')" @click="go($event, 'events')">
            {{ tr('Coming up first ·') }} {{ earlierEvent.title }} · {{ date(earlierEvent.day) }}
          </a>
          <a v-if="visit" :href="url('visit')" @click="go($event, 'visit')">{{ tr('Visitor information') }}</a>
        </aside>
        <div v-if="p.slug === 'visit' && regularServices.length" class="service-hours">
          <h3>{{ tr('Regular service times') }}</h3>
          <div class="cards">
            <article v-for="(service, i) in regularServices" :key="i">
              <small>{{
                [service.dayLabel, regularTime(service.startTime, service.endTime)]
                  .filter(Boolean)
                  .join(' · ')
              }}</small>
              <h4>{{ service.title }}</h4>
              <p v-if="service.details">{{ service.details }}</p>
              <a v-if="href(service.link)" :href="href(service.link)">{{ tr('More information') }}</a>
            </article>
          </div>
        </div>
        <template v-if="p.slug === 'events' || (!single && p.slug === 'home' && data.events.length)">
          <div v-if="p.slug === 'home'" class="section-title">
            <h2>{{ tr('Coming up') }}</h2>
            <a :href="url('events')" @click="go($event, 'events')">{{ tr('All events →') }}</a>
          </div>
          <div class="cards">
            <article v-for="(e, i) in p.slug === 'home' ? data.events.slice(0, 3) : data.events" :key="i">
              <img v-if="e.image && image(e.image)" :src="image(e.image)" alt="" loading="lazy" />
              <div class="event-date">
                <b>{{ dayLabel(e.day) }}</b
                ><small>{{ e.time || tr('All day') }}</small>
              </div>
              <h3>{{ e.title }}</h3>
              <p>{{ e.details }}</p>
              <a v-if="href(e.link)" :href="href(e.link)">{{ tr('Event details') }}</a>
            </article>
          </div>
        </template>
        <template v-if="p.slug === 'sermons' || (!single && p.slug === 'home' && data.sermons.length)">
          <h2 v-if="p.slug === 'home'">{{ tr('Latest sermon') }}</h2>
          <input
            v-else-if="data.sermons.length"
            v-model="query"
            type="search"
            :placeholder="tr('Search by title, speaker, series, passage or date')"
            :aria-label="tr('Search sermons')"
          />
          <div class="cards">
            <article v-for="(m, i) in sermons.slice(0, p.slug === 'home' ? 1 : limit)" :key="i">
              <small>{{ [m.day ? date(m.day) : '', m.series].filter(Boolean).join(' · ') }}</small>
              <h3>{{ m.title }}</h3>
              <strong>{{ [m.speaker, m.passage].filter(Boolean).join(' · ') }}</strong>
              <p>{{ m.summary }}</p>
              <iframe
                v-if="m.video && playing === m.video && youtube(m.video)"
                :src="youtube(m.video)"
                allowfullscreen
                :title="m.title"
              ></iframe>
              <button v-else-if="youtube(m.video)" type="button" class="cta" @click="playing = m.video">
                {{ tr('▶ Watch sermon') }}
              </button>
              <a v-else-if="href(m.video)" :href="href(m.video)">{{ tr('Watch sermon') }}</a>
            </article>
          </div>
          <button
            v-if="p.slug === 'sermons' && sermons.length > limit"
            type="button"
            class="cta"
            @click="limit += 9"
          >
            {{ tr('More sermons') }}
          </button>
          <p v-if="query && !sermons.length">{{ tr('No matching sermons.') }}</p>
        </template>
      </section>
    </main>
    <footer>
      <strong>{{ site.name }}</strong
      ><a v-if="contact" :href="url('contact')" @click="go($event, 'contact')">{{ tr('Contact us') }}</a
      ><small>{{ tr('Powered by Flocki') }}</small>
    </footer>
  </div>
</template>
<style scoped>
.church {
  container-type: inline-size;
  --heading: 'Manrope Variable', sans-serif;
  --page: clamp(20px, 6cqw, 116px);
  --rule: #dee3e7;
  font:
    16px/1.6 'DM Sans Variable',
    sans-serif;
  text-align: left;
  overflow-wrap: anywhere;
  background: #fff;
  color: #182331;
}
.church * {
  box-sizing: border-box;
}
.standalone {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
}
.standalone main {
  flex: 1;
}
header,
nav,
.brand,
footer,
.next,
.links,
.section-title,
.event-date {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 1.2em;
}
header,
footer {
  padding: 1em var(--page);
  justify-content: space-between;
  background: white;
}
header {
  border-bottom: 1px solid var(--rule);
}
.brand {
  flex-wrap: nowrap;
  max-width: 100%;
  gap: 0.4em;
  font:
    800 1.5em/1.2 'Manrope Variable',
    sans-serif;
  letter-spacing: -0.055em;
}
.brand img {
  width: 54px;
  height: 54px;
  object-fit: contain;
}
.brand.lockup img {
  width: 78px;
  height: 78px;
}
header:has(.lockup) {
  padding-block: 6px;
}
.wordmark {
  min-width: 0;
}
nav {
  gap: clamp(16px, 2.4cqw, 44px);
  font-size: 0.95em;
  font-weight: 550;
}
a {
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 5px;
}
a:hover {
  text-decoration-thickness: 2px;
}
.brand,
nav a,
.cta {
  text-decoration: none;
}
nav a {
  padding: 0.4em 0;
  border-bottom: 2px solid transparent;
}
nav a:hover,
nav a[aria-current] {
  border-color: var(--primary);
}
button {
  font: inherit;
  cursor: pointer;
  color: inherit;
  background: transparent;
  border: none;
}
.toggle {
  display: none;
}
h1,
h2,
h3 {
  color: inherit;
  font: 700 clamp(34px, 4.1cqw, 74px)/1.08 var(--type, var(--heading));
  letter-spacing: -0.05em;
  margin: 0;
  text-wrap: balance;
}
h3 {
  font-size: clamp(22px, 2cqw, 34px);
  margin: 0.5em 0;
  line-height: 1.2;
}
p {
  white-space: pre-line;
  font-size: clamp(16px, 1.36cqw, 22px);
  line-height: 1.65;
  margin: 1em 0 0;
  max-width: 55ch;
}
section {
  padding: clamp(46px, 6cqw, 110px) var(--page);
}
section:nth-child(even) {
  background: color-mix(in srgb, var(--accent) 18%, white);
}
.hero {
  padding: 0 0 clamp(28px, 4cqw, 66px);
}
.intro {
  position: relative;
  isolation: isolate;
}
.intro img,
article img {
  width: 100%;
  object-fit: cover;
  aspect-ratio: 1.5;
  display: block;
}
section:not(.hero) .photo {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 5%;
  align-items: center;
}
.hero .intro {
  padding: clamp(70px, 9cqw, 160px) var(--page);
  background: var(--primary);
  color: var(--ink);
  display: grid;
  align-items: center;
}
.hero h1 {
  font-size: clamp(44px, 6.6cqw, 122px);
  max-width: 14ch;
  line-height: 1.03;
  letter-spacing: -0.06em;
}
.hero p {
  max-width: 42ch;
}
.eyebrow,
small {
  display: block;
  font:
    650 0.76em/1.4 'DM Sans Variable',
    sans-serif;
  letter-spacing: 0.115em;
  text-transform: uppercase;
}
.eyebrow {
  margin-bottom: 1.75em;
  display: flex;
  align-items: center;
  gap: 14px;
}
.eyebrow:before {
  content: '';
  height: 2px;
  width: 32px;
  background: currentColor;
}
.cta {
  display: inline-flex;
  align-items: center;
  gap: 1.75em;
  padding: 0.94em 1.55em;
  background: var(--accent);
  color: var(--button);
  border-radius: 6px;
  font-weight: 650;
  margin-top: 2em;
  font-size: 1em;
}
.cta:hover {
  filter: brightness(0.94);
}
.cta span {
  font-size: 1.22em;
  line-height: 1;
}
.Grace .hero .photo {
  background: #152335;
  color: #fff;
  min-height: clamp(430px, 43cqw, 740px);
}
.Grace .hero .photo img {
  position: absolute;
  inset: 0;
  height: 100%;
  z-index: -2;
}
.Grace .hero .photo:before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(
    92deg,
    rgba(9, 20, 34, 0.92),
    rgba(12, 21, 35, 0.56) 52%,
    rgba(12, 21, 35, 0.12)
  );
  z-index: -1;
}
.Grace .hero .cta {
  border-radius: 50px;
}
.next {
  margin: 0 var(--page);
  padding: 1.8em 0;
  border-bottom: 1px solid var(--rule);
  gap: 1em;
}
.next strong {
  display: block;
  font-size: 1.15em;
  letter-spacing: -0.025em;
}
.next small {
  color: #546477;
}
.calendar {
  padding: 14px;
  background: var(--accent);
  color: var(--button);
  border-radius: 50%;
}
.when {
  margin-left: 2em;
  border-left: 1px solid var(--rule);
  padding-left: 2em;
}
.when b {
  margin-left: 1em;
}
.next a {
  margin-left: auto;
  font-weight: 600;
}
.links,
.address,
.service-hours {
  margin-top: 1.5em;
}
.directions {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
}
.directions svg {
  flex: none;
}
.service-hours h4 {
  color: var(--primary);
  font: 650 1.25em/1.25 var(--heading);
  margin: 0.45em 0 0;
}
.hero > .cards,
.hero > .section-title,
.hero > h2 {
  margin-inline: var(--page);
}
.section-title,
.hero > h2 {
  margin-top: clamp(40px, 5cqw, 85px);
  justify-content: space-between;
}
.section-title a {
  font-weight: 600;
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
  gap: clamp(16px, 2cqw, 40px);
}
.cards:not(:empty) {
  margin-top: 2em;
}
article {
  border-top: 2px solid var(--primary);
  padding: 1.5em 0;
  min-width: 0;
}
article img {
  margin-bottom: 1.2em;
}
article p {
  font-size: 1em;
  color: #465464;
}
article a {
  display: inline-block;
  margin-top: 1em;
}
.event-date {
  justify-content: space-between;
}
.event-date b {
  font-size: 1.125em;
  letter-spacing: -0.03em;
}
iframe {
  width: 100%;
  aspect-ratio: 16/9;
  border: 0;
  margin-top: 1em;
}
input {
  font: inherit;
  width: min(100%, 520px);
  padding: 0.9em 1em;
  border: 1px solid #a6b1bb;
  border-radius: 6px;
  margin-top: 1.5em;
}
footer {
  padding-block: 2em;
  background: var(--primary);
  color: var(--ink);
}
footer strong {
  font-size: 1.25em;
  letter-spacing: -0.04em;
}
.Foundation {
  --heading: 'Newsreader Variable', serif;
}
.Foundation header {
  border-bottom: 0;
}
.Foundation :is(h1, h2, h3) {
  font-weight: 475;
  letter-spacing: -0.047em;
}
.Foundation .hero .intro {
  background: color-mix(in srgb, var(--accent) 44%, white);
  color: #17232d;
  padding-block: 5cqw;
  text-align: center;
}
.Foundation .hero .photo {
  grid-template-columns: 0.95fr 1fr;
  gap: 6%;
  text-align: left;
}
.Foundation .hero .photo img {
  aspect-ratio: 1.06;
  object-position: center;
}
.Foundation .hero .intro:not(.photo) :is(h1, p) {
  margin-inline: auto;
}
.Foundation .hero .intro:not(.photo) .eyebrow {
  justify-content: center;
}
.Foundation .hero h1 {
  font-size: clamp(44px, 6.05cqw, 108px);
  line-height: 1.01;
}
.Foundation .cta {
  background: var(--primary);
  color: var(--ink);
  border-radius: 0;
}
.Foundation .next {
  margin: 0;
  padding: 2em var(--page);
  color: var(--ink);
  background: var(--primary);
  border: 0;
}
.Foundation .next small {
  color: inherit;
}
.Foundation article {
  border-top: 1px solid #afb4b7;
}
.Foundation .event-date b {
  font: 500 2em var(--heading);
}
.Gather {
  --heading: 'Plus Jakarta Sans Variable', sans-serif;
}
.Gather header {
  border: none;
}
.Gather .hero .intro {
  margin: 0 3cqw;
  background: color-mix(in srgb, var(--accent) 55%, white);
  color: #102336;
  border-radius: 28px;
  padding: 5cqw;
}
.Gather .hero .photo {
  grid-template-columns: 1fr 0.92fr;
  gap: 5%;
  padding: 2cqw 2cqw 2cqw 5cqw;
}
.Gather .hero .photo img {
  order: 2;
  aspect-ratio: 1.04;
  border-radius: 18px;
}
.Gather .hero h1 {
  font-weight: 800;
  font-size: clamp(42px, 5.55cqw, 96px);
  line-height: 1.1;
}
.Gather .cta {
  background: var(--primary);
  color: var(--ink);
  border-radius: 50px;
}
.Gather article {
  background: #f4f7fa;
  border: 0;
  border-radius: 18px;
  padding: 1.6em;
}
.Gather .event-date b {
  padding: 0.4em 0.9em;
  border-radius: 2em;
  background: var(--accent);
  color: var(--button);
  font-size: 0.9em;
}
@container (max-width:880px) {
  .toggle {
    display: block;
    font-weight: 600;
    border: 1px solid #d7dce4;
    padding: 0.4em 1em;
    border-radius: 2em;
  }
  nav {
    display: none;
    width: 100%;
  }
  nav.open {
    display: flex;
    flex-direction: column;
    gap: 0.45em;
    align-items: flex-start;
  }
  .brand {
    font-size: 1.2em;
    max-width: 68%;
  }
  .brand.lockup img {
    width: 64px;
    height: 64px;
  }
  .brand img {
    width: 44px;
    height: 44px;
  }
  .next a {
    display: none;
  }
  .when {
    margin-left: auto;
    padding-left: 1em;
  }
}
@container (max-width:660px) {
  .hero .intro {
    padding: 56px var(--page);
  }
  .Grace .hero .photo:before {
    background: #0717269c;
  }
  .hero h1,
  .Foundation .hero h1,
  .Gather .hero h1 {
    font-size: clamp(36px, 10.9cqw, 60px);
  }
  section:not(.hero) .photo,
  .Foundation .hero .photo,
  .Gather .hero .photo {
    grid-template-columns: 1fr;
    gap: 26px;
  }
  .Foundation .hero .intro {
    padding-block: 32px;
  }
  .Foundation .hero .photo img {
    aspect-ratio: 1.72;
  }
  .Gather .hero .intro,
  .Gather .hero .photo {
    padding: 32px 6cqw 6cqw;
    border-radius: 18px;
  }
  .Gather .hero .photo img {
    aspect-ratio: 1.5;
    border-radius: 12px;
  }
  .next {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0 1em;
    padding: 1.5em 0;
  }
  .calendar {
    grid-row: span 2;
  }
  .when {
    margin: 0;
    border: 0;
    padding: 0;
    font-size: 0.92em;
  }
  .eyebrow {
    margin-bottom: 1.2em;
    font-size: 0.7em;
  }
  .cta {
    margin-top: 1.5em;
  }
  .Foundation .event-date b {
    font-size: 1.65em;
  }
}
/* The panoramic treatment is independent of the theme and page layout. */
.church .hero .intro.panorama {
  margin: 0;
  border-radius: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: end;
  min-height: clamp(340px, 39cqw, 620px);
  padding: clamp(48px, 7cqw, 100px) var(--page);
  background: #162b3d;
  color: #fff;
  text-align: start;
}
.church .hero .intro.panorama img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  aspect-ratio: auto;
  border-radius: 0;
  z-index: -2;
}
.church .hero .intro.panorama::before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, #081624ed, #081624c4 47%, #08162426 95%);
  z-index: -1;
}
@container (max-width: 660px) {
  .church .hero .intro.panorama::before {
    background: linear-gradient(0deg, #081624f5, #081624a8 72%, #08162435);
  }
}
</style>
